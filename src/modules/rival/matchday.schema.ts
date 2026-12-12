// RIVAL Fase 1 (partido del grupo, "La cancha"): validación de lo que llega del cliente. Los
// valores cerrados replican los CHECK de la migración 130: cambiar uno acá sin la migración deja
// valores válidos para Zod que la base rechaza.
import { z } from 'zod'
import { REFERRAL_CODE_ALPHABET } from '@/modules/referrals/referral.schema'
import { isUuid } from '@/shared/validation/primitives'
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
export type CreatorRole = (typeof CREATOR_ROLES)[number]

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

/** El invitado: nombre (mismo CHECK que `guest_name`), vínculo y puesto. */
export const addGuestSchema = z.object({
  name: z
    .string({ error: 'Escribí el nombre.' })
    .trim()
    .min(1, { error: 'Escribí el nombre.' })
    .max(18, { error: 'Hasta 18 letras.' })
    .refine((v) => !/\p{Cc}/u.test(v), { error: 'Usá solo letras, números y espacios.' })
    // Un nombre hecho solo de caracteres invisibles pasaría el CHECK y dejaría una ficha en blanco.
    .refine((v) => /[\p{L}\p{N}]/u.test(v), { error: 'Escribí el nombre.' }),
  relation: z.enum(GUEST_RELATIONS, { error: 'Elegí de dónde lo conocés.' }),
  role: matchdayRoleSchema,
})
export type AddGuestInput = z.infer<typeof addGuestSchema>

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
}

type ParseResult =
  { ok: true; input: CreateMatchdayInput } | { ok: false; error: string; field?: string }

const optionalString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : null

const optionalInt = (v: unknown): number | null => {
  const s = optionalString(v)
  if (s === null || !/^\d{1,2}$/.test(s)) return null
  return Number(s)
}

/**
 * El form de Armar → el input del service. No confía en nada del cliente: con reserva, el
 * complejo, la hora y el formato los vuelve a leer el service; sin reserva, valida la forma acá y
 * la base valida el resto (cupo, ventana de 60 días, horario futuro).
 */
export function parseCreateMatchdayForm(raw: Record<string, unknown>): ParseResult {
  const kind = raw.kind === 'fijo' ? 'fijo' : raw.kind === 'casual' ? 'casual' : null
  if (!kind) return { ok: false, error: 'Elegí si es un partido suelto o un Fijo.', field: 'kind' }

  const creatorRole = (CREATOR_ROLES as readonly unknown[]).includes(raw.creatorRole)
    ? (raw.creatorRole as CreatorRole)
    : null
  if (!creatorRole)
    return { ok: false, error: 'Elegí tu lugar en el partido.', field: 'creatorRole' }

  const fijoRaw = optionalString(raw.fijoId)
  if (fijoRaw !== null && fijoRaw !== 'new' && !isUuid(fijoRaw)) {
    return { ok: false, error: 'Elegí uno de tus Fijos.', field: 'fijoId' }
  }
  const fijoId = kind === 'fijo' && fijoRaw !== null && fijoRaw !== 'new' ? fijoRaw : null

  const maxStarters = optionalInt(raw.maxStarters)
  if (maxStarters === null) {
    return { ok: false, error: 'Elegí cuántos juegan.', field: 'maxStarters' }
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
      },
    }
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
  if (format === null || !(MATCHDAY_FORMATS as readonly number[]).includes(format)) {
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
    input: { kind, fijoId, bookingId: null, tenantId, startsAt, format, maxStarters, creatorRole },
  }
}
