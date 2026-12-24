// RIVAL Fase 1 (partido del grupo, "La cancha"): validación de lo que llega del cliente. Los
// valores cerrados replican los CHECK de la migración 130: cambiar uno acá sin la migración deja
// valores válidos para Zod que la base rechaza.
import { z } from 'zod'
import { REFERRAL_CODE_ALPHABET } from '@/modules/referrals/referral.schema'
import { isUuid, uuid } from '@/shared/validation/primitives'
import { CARD_BADGES, CARD_FACES, MAX_PINNED } from './card-awards'
import type { ListPlayer } from './match-list'
import { artInstantOf } from './rival-display'

/** v1 usa 10 símbolos; el modelo nuevo, 12 del mismo alfabeto: el largo despacha la ruta. */
const MATCHDAY_CODE_RE = new RegExp(`^[${REFERRAL_CODE_ALPHABET}]{12}$`)

/** Código del link `/rival/p/<code>` del modelo nuevo. */
export const matchdayCodeSchema = z.string().regex(MATCHDAY_CODE_RE, 'Código de partido inválido')

/** ¿Es un link del modelo nuevo? (12 símbolos). Los de 10 siguen yendo a v1 sin tocarlo. */
export function isMatchdayCode(code: string): boolean {
  return MATCHDAY_CODE_RE.test(code)
}

/** Jugador o arquero (`rival_matchday_entries.role`). */
const MATCHDAY_ROLES = ['field', 'goalkeeper'] as const
export type MatchdayRole = (typeof MATCHDAY_ROLES)[number]
export const matchdayRoleSchema = z.enum(MATCHDAY_ROLES)

/** "Tu lugar" al armar: además de jugar, el organizador puede no jugar. */
const CREATOR_ROLES = ['field', 'goalkeeper', 'none'] as const
type CreatorRole = (typeof CREATOR_ROLES)[number]

/** Formatos que se ofrecen sin turno reservado (F4 a F9 y F11; la base admite 4..11). */
export const MATCHDAY_FORMATS = [4, 5, 6, 7, 8, 9, 11] as const

/** Lugares en cancha: de `formato × 2` a `formato × 2 + 4` (CHECK `rival_matchdays_max_check`). */
export function maxStartersRange(format: number): { min: number; max: number } {
  return { min: format * 2, max: format * 2 + 4 }
}

/** El apodo: mismo CHECK que `rival_player_cards_nickname_check` (1..18, sin control). */
export const nicknameSchema = z
  .string({ error: 'Escribí cómo te dicen.' })
  .trim()
  .min(1, { error: 'Escribí cómo te dicen.' })
  .max(18, { error: 'Hasta 18 letras.' })
  .refine((v) => !/\p{Cc}/u.test(v), { error: 'Usá solo letras, números y espacios.' })

/** Vínculo del invitado con quien lo anota (CHECK `rival_md_entries_guest_shape`). */
export const GUEST_RELATIONS = ['friend', 'family', 'teammate', 'guest'] as const
export type GuestRelation = (typeof GUEST_RELATIONS)[number]

/** Hasta cuántos invitados anota cada persona (lo corta `rival_md_add_guest`). */
export const MAX_GUESTS_PER_HOST = 3

/** El nombre de un invitado (mismo CHECK que `guest_name`). */
const guestNameSchema = z
  .string({ error: 'Escribí el nombre.' })
  .trim()
  .min(1, { error: 'Escribí el nombre.' })
  .max(18, { error: 'Hasta 18 letras.' })
  .refine((v) => !/\p{Cc}/u.test(v), { error: 'Usá solo letras, números y espacios.' })
  // Un nombre hecho solo de caracteres invisibles pasaría el CHECK y dejaría una ficha en blanco.
  .refine((v) => /[\p{L}\p{N}]/u.test(v), { error: 'Escribí el nombre.' })

/** El invitado: nombre, vínculo y puesto. */
export const addGuestSchema = z.object({
  name: guestNameSchema,
  relation: z.enum(GUEST_RELATIONS, { error: 'Elegí de dónde lo conocés.' }),
  role: matchdayRoleSchema,
})
export type AddGuestInput = z.infer<typeof addGuestSchema>

/**
 * La lista pegada de WhatsApp (`match-list.ts`): solo nombres de pila, con la inicial del apellido
 * si hay dos iguales. Un teléfono, un mail o una frase no pasan. El tope es F11 con 4 de más.
 */
const matchListSchema = z
  .array(
    z.object({
      name: guestNameSchema.refine((v) => /^[\p{L}\p{M}'’]+(?: \p{L})?$/u.test(v)),
      goalkeeper: z.boolean(),
    }),
  )
  .max(26)

/** Formatos que admite la base (`rival_matchdays_format_check`): un turno encontrado puede ser F10. */
const DB_FORMATS = [4, 5, 6, 7, 8, 9, 10, 11] as const

/**
 * "¿A nombre de quién lo anotó el encargado?": hasta 3 palabras y 40 caracteres (los mismos topes
 * que corta `rival_md_grid_search`), con al menos dos palabras de 3+ letras (nombre y apellido,
 * migr. 146; las más cortas no cuentan para comparar).
 */
export const gridNameSchema = z
  .string({ error: 'Escribí el nombre.' })
  .trim()
  .min(1, { error: 'Escribí el nombre.' })
  .max(40, { error: 'Hasta 40 letras.' })
  .refine((v) => v.split(/\s+/).length <= 3, { error: 'Hasta 3 palabras.' })
  .refine((v) => (v.match(/\p{L}{3,}/gu) ?? []).length >= 2, {
    error: 'Escribí nombre y apellido.',
  })

/**
 * El turno de la grilla que se vincula al armar: la cancha elegida (si hubo que elegir) y el nombre
 * escrito (`null` = nombre y apellido de la cuenta, o la cadena del Fijo).
 */
export type GridLinkInput = { courtId: string | null; name: string | null }

/** Lo que el service necesita para armar el partido. */
export type CreateMatchdayInput = {
  kind: 'casual' | 'fijo'
  /** Fijo existente; `null` con `kind = 'fijo'` arma un Fijo nuevo. */
  fijoId: string | null
  /** Reserva propia; con reserva, complejo, hora y formato salen de ella. */
  bookingId: string | null
  /** Sin reserva: complejo, inicio y formato elegidos. */
  tenantId: string | null
  startsAt: Date | null
  format: number | null
  maxStarters: number
  creatorRole: CreatorRole
  /** Sin reserva propia: vincular el turno de la grilla al armar. `null` = sin turno. */
  gridLink: GridLinkInput | null
  /** "Armar en otro horario": una fecha del Fijo fuera de su día y hora, que no cambian. */
  otherSlot: boolean
  /** La lista pegada de WhatsApp: entran como invitados, todos titulares. Vacía = sin lista. */
  list: ListPlayer[]
  /** Rotan el arco: nadie va de arquero. Sin el dato, queda como "nadie lo eligió". */
  rotatingGoal?: boolean | undefined
}

type ParseResult =
  | { ok: true; input: CreateMatchdayInput }
  | { ok: false; error: string; field?: string }

const optionalString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : null

const optionalInt = (v: unknown): number | null => {
  const s = optionalString(v)
  if (s === null || !/^\d{1,2}$/.test(s)) return null
  return Number(s)
}

/** El campo `list` del form (JSON). Sin campo, lista vacía; roto o con algo que no es un nombre, `null`. */
function parseListField(raw: unknown): ListPlayer[] | null {
  const text = optionalString(raw)
  if (text === null) return []
  try {
    const parsed = matchListSchema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/**
 * El form de Armar → el input del service. No confía en nada del cliente: con reserva, el
 * complejo, la hora y el formato los vuelve a leer el service; sin reserva, valida la forma acá y
 * la base valida el resto (cupo, ventana de 60 días, horario futuro).
 */
export function parseCreateMatchdayForm(raw: Record<string, unknown>): ParseResult {
  const kind = raw.kind === 'fijo' ? 'fijo' : raw.kind === 'casual' ? 'casual' : null
  if (!kind) return { ok: false, error: 'Elegí si es un partido suelto o un Fijo.', field: 'kind' }

  // Una pestaña vieja no lo manda: queda sin elegir y el Fijo no se lo acuerda.
  const rotatingGoal =
    raw.rotatingGoal === '1' ? true : raw.rotatingGoal === '0' ? false : undefined
  const pickedRole = (CREATOR_ROLES as readonly unknown[]).includes(raw.creatorRole)
    ? (raw.creatorRole as CreatorRole)
    : null
  if (!pickedRole)
    return { ok: false, error: 'Elegí tu lugar en el partido.', field: 'creatorRole' }
  const creatorRole = rotatingGoal && pickedRole === 'goalkeeper' ? 'field' : pickedRole

  const fijoRaw = optionalString(raw.fijoId)
  if (fijoRaw !== null && fijoRaw !== 'new' && !isUuid(fijoRaw)) {
    return { ok: false, error: 'Elegí uno de tus Fijos.', field: 'fijoId' }
  }
  const fijoId = kind === 'fijo' && fijoRaw !== null && fijoRaw !== 'new' ? fijoRaw : null

  const maxStarters = optionalInt(raw.maxStarters)
  if (maxStarters === null) {
    return { ok: false, error: 'Elegí cuántos juegan.', field: 'maxStarters' }
  }

  const list = parseListField(raw.list)
  const room = maxStarters - (creatorRole === 'none' ? 0 : 1)
  const gloves = rotatingGoal ? 0 : creatorRole === 'goalkeeper' ? 1 : 2
  if (list === null || list.length > room || list.filter((p) => p.goalkeeper).length > gloves) {
    return { ok: false, error: 'No pudimos leer la lista. Pegala de nuevo.', field: 'list' }
  }

  const bookingId = optionalString(raw.bookingId)
  if (bookingId !== null) {
    if (!isUuid(bookingId)) return { ok: false, error: 'Esa reserva no es válida.' }
    return {
      ok: true,
      input: {
        kind,
        fijoId,
        bookingId,
        tenantId: null,
        startsAt: null,
        format: null,
        maxStarters,
        creatorRole,
        gridLink: null,
        otherSlot: false,
        list,
        rotatingGoal,
      },
    }
  }

  // Vincular el turno de la grilla: `linkMode=grid`, con la cancha elegida y el nombre escrito.
  let gridLink: GridLinkInput | null = null
  if (raw.linkMode === 'grid') {
    const courtId = optionalString(raw.linkCourtId)
    if (courtId !== null && !isUuid(courtId)) return { ok: false, error: 'Elegí tu turno.' }
    const nameRaw = optionalString(raw.linkName)
    let name: string | null = null
    if (nameRaw !== null) {
      const n = gridNameSchema.safeParse(nameRaw)
      if (!n.success) {
        return {
          ok: false,
          error: n.error.issues[0]?.message ?? 'Revisá el nombre.',
          field: 'linkName',
        }
      }
      name = n.data
    }
    gridLink = { courtId, name }
  }

  const tenantId = optionalString(raw.tenantId)
  if (tenantId === null || !isUuid(tenantId)) {
    return { ok: false, error: 'Elegí el complejo.', field: 'tenantId' }
  }
  const date = optionalString(raw.date)
  if (date === null || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, error: 'Elegí el día.', field: 'date' }
  }
  const time = optionalString(raw.time)
  if (time === null || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return { ok: false, error: 'Elegí la hora.', field: 'time' }
  }
  const format = optionalInt(raw.format)
  // Con turno encontrado el formato sale de la cancha (puede ser F10); sin turno, los que se ofrecen.
  const formats: readonly number[] = gridLink ? DB_FORMATS : MATCHDAY_FORMATS
  if (format === null || !formats.includes(format)) {
    return { ok: false, error: 'Elegí el formato.', field: 'format' }
  }
  const { min, max } = maxStartersRange(format)
  if (maxStarters < min || maxStarters > max) {
    return { ok: false, error: 'Elegí cuántos juegan.', field: 'maxStarters' }
  }
  const startsAt = artInstantOf(date, time)
  if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= Date.now()) {
    return { ok: false, error: 'Elegí un horario a futuro.', field: 'time' }
  }
  return {
    ok: true,
    input: {
      kind,
      fijoId,
      bookingId: null,
      tenantId,
      startsAt,
      format,
      maxStarters,
      creatorRole,
      gridLink,
      otherSlot: raw.otherSlot === '1',
      list,
      rotatingGoal,
    },
  }
}

/** Puestos del cuestionario (CHECK `rival_player_cards_profile_check`, migr. 133). */
export const PROFILE_POSITIONS = ['goalkeeper', 'defender', 'midfielder', 'forward'] as const
export type ProfilePosition = (typeof PROFILE_POSITIONS)[number]

const answer = z.number().int().min(1).max(3)

/** Cuestionario de división (Blueprint 2B-2): puesto y tres respuestas de 1 a 3. */
export const profileSchema = z.object({
  position: z.enum(PROFILE_POSITIONS),
  q1: answer,
  q2: answer,
  q3: answer,
})
export type ProfileInput = z.infer<typeof profileSchema>

/** Editar Tu Carta. `position: null` = todavía no eligió puesto. */
export const editCardSchema = z.object({
  nickname: nicknameSchema,
  position: z.enum(PROFILE_POSITIONS).nullable(),
})

/** Los logros que lleva en la Carta, sin repetir. */
export const pinBadgesSchema = z
  .array(z.enum(CARD_BADGES))
  .max(MAX_PINNED)
  .refine((b) => new Set(b).size === b.length)

/** La cara dibujada. `null` = la foto o la inicial. */
export const cardFaceSchema = z.enum(CARD_FACES).nullable()

/** Mínimo de titulares para armar equipos (también lo exige `rival_md_save_teams`). */
export const MIN_TEAM_STARTERS = 4

/** Máximo de titulares de un partido (F11 + 4): tope de lo que puede mandar el editor. */
const MAX_TEAM_IDS = 26

/** Los dos equipos que manda el editor: ids de lugares, sin repetidos (lo revalida la base). */
export const teamsSchema = z.object({
  white: z.array(uuid).max(MAX_TEAM_IDS),
  bib: z.array(uuid).max(MAX_TEAM_IDS),
  manual: z.boolean(),
})

/** Tope de goles por persona y de marcador por lado (CHECK de la migr. 134). */
export const MAX_SCORE = 99

const score = z.number().int().min(0).max(MAX_SCORE)

/**
 * Lo que manda el editor del post-partido: marcador, equipos finales, quitados ("Ajustar quiénes
 * vinieron"), goles por lugar, en contra por lado y Figura. Ids de lugares; los topes y que cada
 * id sea titular los revalida la base (`rival_md_save_result`).
 */
export const resultSchema = z
  .object({
    whiteScore: score,
    bibScore: score,
    split: z.boolean(),
    white: z.array(uuid).max(MAX_TEAM_IDS),
    bib: z.array(uuid).max(MAX_TEAM_IDS),
    removed: z.array(uuid).max(MAX_TEAM_IDS),
    goals: z
      .array(z.object({ entryId: uuid, count: z.number().int().min(1).max(MAX_SCORE) }))
      .max(MAX_TEAM_IDS),
    ownGoalsWhite: score,
    ownGoalsBib: score,
    figuraEntryId: uuid.nullable(),
  })
  .refine((r) => r.split || (r.bib.length === 0 && r.goals.length === 0), {
    message: 'Sin equipos no hay goles.',
  })
  .refine((r) => r.split || (r.ownGoalsWhite === 0 && r.ownGoalsBib === 0), {
    message: 'Sin equipos no hay goles.',
  })
