import { sql } from 'drizzle-orm'
import { captureException } from '@/lib/sentry'
import { withPlayerContext, type DbTx } from '@/shared/db/client'
import { ownPhotoUrl } from '@/lib/rival-result-image/player-photo'
import {
  CARD_BADGES,
  CARD_FACES,
  CARD_FRAMES,
  type CardBadge,
  type CardFace,
  type CardFrame,
} from './card-awards'
import type { CardAlbum, PlayerCard } from './card.types'
import { isClubColor, isClubPattern, isClubShield } from './club-visual'
import { PROFILE_POSITIONS, type ProfilePosition } from './matchday.schema'
import { assertNicknameAllowed } from './matchday.service'
import { mapRivalDbError } from './rival.errors'

/**
 * Tu Carta (migr. 144). `rival_card_me()` no recibe el jugador: lo saca de la sesión, así que nadie
 * puede pedir la Carta de otro. Los números se calculan con los partidos de los últimos 12 meses; los
 * marcos y los logros se guardan al ganarlos y no se pierden (migr. 147).
 */

type Row = Record<string, unknown>

async function inPlayerContext<T>(playerId: string, fn: (tx: DbTx) => Promise<T>): Promise<T> {
  try {
    return await withPlayerContext(playerId, fn)
  } catch (err) {
    throw mapRivalDbError(err) ?? err
  }
}

const isPosition = (v: unknown): v is ProfilePosition =>
  PROFILE_POSITIONS.includes(v as ProfilePosition)

function clubOf(r: Row): PlayerCard['club'] {
  if (r.club_name == null) return null
  const { club_shield: shield, club_pattern: pattern, club_color_a: a, club_color_b: b } = r
  return {
    name: String(r.club_name),
    number: Number(r.club_number),
    look: {
      initials: String(r.club_initials ?? ''),
      shield: isClubShield(shield) ? shield : 'swiss',
      pattern: isClubPattern(pattern) ? pattern : 'solid',
      colorA: isClubColor(a) ? a : 'blue',
      colorB: isClubColor(b) ? b : 'yellow',
    },
  }
}

const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [])
const isBadge = (v: string): v is CardBadge => CARD_BADGES.includes(v as CardBadge)
const isFace = (v: unknown): v is CardFace => CARD_FACES.includes(v as CardFace)

/** El marco más alto de una lista de `frame_*`. */
function topFrame(kinds: string[]): CardFrame | null {
  return CARD_FRAMES.findLast((f) => kinds.includes(`frame_${f}`)) ?? null
}

function albumOf(r: Row): CardAlbum {
  const awards = list(r.awards)
  const frame = topFrame(awards)
  return {
    face: isFace(r.face) ? r.face : null,
    pinned: list(r.pinned).filter(isBadge),
    badges: awards.filter(isBadge),
    frame,
    newFrame: frame && list(r.unseen).includes(`frame_${frame}`) ? frame : null,
    progress: {
      played: Number(r.played ?? 0),
      goals: Number(r.goals_total ?? 0),
      organized: Number(r.organized ?? 0),
      venues: Number(r.venues ?? 0),
      winRun: Number(r.win_run ?? 0),
      clubGames: Number(r.club_games ?? 0),
    },
  }
}

/** Mi Carta. `null` = nunca eligió apodo ni aceptó las reglas de RIVAL. */
export async function getMyCard(playerId: string): Promise<PlayerCard | null> {
  const [r] = await inPlayerContext(
    playerId,
    async (tx) => (await tx.execute(sql`SELECT * FROM rival_card_me()`)) as unknown as Row[],
  )
  if (!r) return null
  // Aparte: el código puede salir unos minutos antes que la migr. 147. Sin álbum, la Carta se ve igual.
  const [a] = await inPlayerContext(
    playerId,
    async (tx) => (await tx.execute(sql`SELECT * FROM rival_card_album()`)) as unknown as Row[],
  ).catch((err: unknown): Row[] => {
    captureException(err, { tags: { module: 'rival-card', part: 'album' } })
    return []
  })
  return {
    nickname: String(r.nickname),
    termsVersion: String(r.terms_version),
    position: isPosition(r.field_position) ? r.field_position : null,
    photoUrl: ownPhotoUrl(r.avatar_url == null ? null : String(r.avatar_url)),
    questionnaireDone: r.questionnaire_done === true,
    played: Number(r.played),
    wins: Number(r.wins),
    figuras: Number(r.figuras),
    weeks: Number(r.weeks),
    club: clubOf(r),
    goals: Number(a?.goals ?? 0),
    album: albumOf(a ?? {}),
  }
}

/** Cambia apodo y puesto. `position: null` = no toca el puesto. */
export async function editCard(
  playerId: string,
  input: { nickname: string; position: ProfilePosition | null },
): Promise<void> {
  await inPlayerContext(playerId, async (tx) => {
    await assertNicknameAllowed(tx, input.nickname)
    await tx.execute(sql`SELECT rival_card_edit(${input.nickname}, ${input.position})`)
  })
}

/** Anota los marcos y logros que ganó desde la última vez. Se llama al abrir el Perfil. */
export async function syncCardAwards(playerId: string): Promise<void> {
  await inPlayerContext(playerId, (tx) => tx.execute(sql`SELECT rival_card_sync()`))
}

/** Ya vio el festejo del marco. */
export async function markCardSeen(playerId: string): Promise<void> {
  await inPlayerContext(playerId, (tx) => tx.execute(sql`SELECT rival_card_seen()`))
}

/** Los logros que lleva en la Carta. La base revisa que los haya ganado. */
export async function pinBadges(playerId: string, badges: CardBadge[]): Promise<void> {
  await inPlayerContext(playerId, (tx) =>
    tx.execute(
      sql`SELECT rival_card_pin(ARRAY[${sql.join(
        badges.map((b) => sql`${b}`),
        sql`, `,
      )}]::text[])`,
    ),
  )
}

/** La cara dibujada. `null` = vuelve a la foto o la inicial. */
export async function setCardFace(playerId: string, face: CardFace | null): Promise<void> {
  await inPlayerContext(playerId, (tx) => tx.execute(sql`SELECT rival_card_face(${face})`))
}
