import { sql } from 'drizzle-orm'
import { withPlayerContext, type DbTx } from '@/shared/db/client'
import { ownPhotoUrl } from '@/lib/rival-result-image/player-photo'
import type { PlayerCard } from './card.types'
import { isClubColor, isClubPattern, isClubShield } from './club-visual'
import { PROFILE_POSITIONS, type ProfilePosition } from './matchday.schema'
import { assertNicknameAllowed } from './matchday.service'
import { mapRivalDbError } from './rival.errors'

/**
 * Tu Carta (migr. 144). `rival_card_me()` no recibe el jugador: lo saca de la sesión, así que nadie
 * puede pedir la Carta de otro. Nada se guarda: se calcula con los partidos de los últimos 12 meses.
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

/** Mi Carta. `null` = nunca eligió apodo ni aceptó las reglas de RIVAL. */
export async function getMyCard(playerId: string): Promise<PlayerCard | null> {
  return inPlayerContext(playerId, async (tx) => {
    const rows = (await tx.execute(sql`SELECT * FROM rival_card_me()`)) as unknown as Row[]
    const r = rows[0]
    if (!r) return null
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
    }
  })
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
