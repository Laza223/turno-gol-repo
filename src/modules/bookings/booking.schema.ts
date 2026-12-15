import { z } from 'zod'
import { boundedText } from '@/shared/validation/primitives'
import { settlementChargeLineSchema } from '@/modules/settlements/settlement.schema'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/
// El slot que termina exactamente a medianoche se guarda como '24:00' (TIME
// válido en Postgres, y > '23:00' para chk_time_valid) — solo válido como FIN.
const HHMM_END_RE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/

const uuid = z.string().regex(UUID_RE, 'UUID inválido')
const dateStr = z.string().regex(DATE_RE, 'Formato YYYY-MM-DD requerido')
const hhmm = z.string().regex(HHMM_RE, 'Formato HH:MM requerido')
const hhmmEnd = z.string().regex(HHMM_END_RE, 'Formato HH:MM requerido')

export const createManualBookingSchema = z
  .object({
    courtId: uuid,
    date: dateStr,
    timeStart: hhmm,
    timeEnd: hhmmEnd,
    type: z.enum(['spontaneous', 'block']),
    staffUserId: uuid,
    playerId: uuid.optional(),
    guestName: boundedText(200).min(1, 'El nombre del invitado no puede estar vacío.').optional(),
    guestPhone: boundedText(50).min(1, 'El teléfono del invitado no puede estar vacío.').optional(),
    priceOverride: z.number().int().nonnegative().optional(),
    depositAmount: z.number().int().nonnegative().optional(),
    depositMethod: z.enum(['cash', 'transfer', 'mercadopago', 'other']).optional(),
    depositStatus: z.enum(['not_required', 'pending', 'paid', 'refunded', 'captured']).optional(),
    markAlreadySettled: z.boolean().optional(),
    notesPlayer: boundedText(1000).optional(),
  })
  .refine(
    (v) => {
      if (v.type === 'block') return true
      // Reserva manual flexible: el admin puede agendar un jugador registrado
      // (playerId) O dejar datos de invitado sueltos (guestName y/o guestPhone,
      // ambos opcionales e independientes) O ninguno. Lo único inválido es
      // mezclar un jugador registrado con datos de invitado.
      if (v.playerId) return !v.guestName && !v.guestPhone
      return true
    },
    {
      message: 'Reserva manual: no combinar un jugador registrado con datos de invitado.',
    },
  )
  .refine(
    (v) => {
      if (v.type !== 'block') return true
      // Rediseño 2026-09-14: un `block` (mantenimiento) NUNCA carga plata —
      // ni precio ni seña. `priceOverride`/`depositAmount` toleran 0 explícito
      // (mismo valor que ya produce un block sin override), pero no un monto
      // positivo; `depositMethod`/`depositStatus` no tienen sentido sin plata.
      if (v.priceOverride !== undefined && v.priceOverride !== 0) return false
      if (v.depositAmount !== undefined && v.depositAmount !== 0) return false
      if (v.depositMethod !== undefined) return false
      if (v.depositStatus !== undefined) return false
      return true
    },
    {
      message: 'Un bloqueo no puede tener precio ni seña.',
    },
  )

/**
 * "Bloquear todo el día" (decisión del dueño, 2026-12-06): un bloqueo por cada tramo libre de la
 * cancha en el día, todos en una sola transacción. Los tramos los calcula el modal
 * (`freeRunsOfDay`); el servidor los vuelve a validar uno por uno (solapamiento incluido), así que
 * si alguien reservó en el medio no se crea ninguno.
 */
export const createDayBlocksSchema = z
  .object({
    courtId: uuid,
    date: dateStr,
    reason: boundedText(200).min(1, 'Escribí el motivo del bloqueo.'),
    staffUserId: uuid,
    runs: z
      .array(z.object({ timeStart: hhmm, timeEnd: hhmmEnd }))
      .min(1, 'No quedan horas libres para bloquear ese día.')
      .max(24),
  })
  .refine((v) => new Set(v.runs.map((r) => r.timeStart)).size === v.runs.length, {
    message: 'Los tramos del bloqueo se repiten.',
  })

/**
 * Reprogramar (Fase 3). Sin `type` ni datos de titular: mover un turno cambia
 * dónde y cuándo, nunca de quién es. `priceOverride` es el escape hatch para no
 * pisar un precio pactado a mano — sin él, el precio se recalcula a la franja
 * destino.
 */
export const rescheduleBookingSchema = z.object({
  bookingId: uuid,
  courtId: uuid,
  date: dateStr,
  timeStart: hhmm,
  timeEnd: hhmmEnd,
  staffUserId: uuid,
  priceOverride: z.number().int().nonnegative().optional(),
})

/**
 * Editar reserva (D2, 2026-09-15). Todos los campos son opcionales A PROPÓSITO:
 * el admin puede tocar sólo el precio, o sólo el nombre, sin tener que
 * reenviar el resto. La legitimidad de CADA campo (nombre/teléfono sólo si es
 * invitado; duración sólo en un evento `spontaneous` cargado por el staff) la
 * valida el service — el schema sólo confirma la FORMA.
 */
export const editBookingSchema = z.object({
  bookingId: uuid,
  guestName: boundedText(200).min(1, 'El nombre no puede estar vacío.').optional(),
  // El teléfono, a diferencia del nombre, SÍ se puede dejar vacío a propósito:
  // es el único dato de invitado opcional, así que '' es una entrada válida
  // que significa "borrarlo" — se normaliza a `null` acá mismo, distinto de
  // `undefined` ("no lo toqué"). Sin esto, vaciar el campo en el diálogo
  // quedaba silenciosamente ignorado y el valor viejo persistía (🟡 hallazgo 7,
  // auditoría 2026-09-16, docs/producto/reservas-y-grilla.md).
  guestPhone: boundedText(50)
    .optional()
    .transform((v) => (v === undefined ? undefined : v === '' ? null : v)),
  timeEnd: hhmmEnd.optional(),
  priceOverride: z.number().int().nonnegative().optional(),
})

// ── Output (response) contracts — docs/producto/reservas-y-grilla.md ────────────────────────────────────
// Mirror `BookingRow` (booking.types.ts) as serialized over the wire: Date fields
// become ISO strings. `z.strictObject` so a new/renamed field surfaces as drift.
// Used by `validateApiOutput` on the booking mutation endpoints (create/cancel/
// complete/no-show), all of which respond `{ data: BookingRow }`.
const bookingRowResponseSchema = z.strictObject({
  id: uuid,
  tenantId: uuid,
  courtId: uuid,
  playerId: uuid.nullable(),
  abonadoId: uuid.nullable(),
  settlementId: uuid.nullable(),
  createdByStaff: z.string().nullable(),
  date: z.string(),
  timeStart: z.string(),
  timeEnd: z.string(),
  type: z.enum(['spontaneous', 'fixed', 'block']),
  status: z.enum([
    'pending_payment',
    'confirmed',
    'expired',
    'canceled_refunded',
    'canceled_no_refund',
    'completed',
    'no_show',
  ]),
  priceSnapshot: z.number().int(),
  depositAmount: z.number().int(),
  depositStatus: z.enum(['not_required', 'pending', 'paid', 'refunded', 'captured']),
  paymentMethod: z.enum(['cash', 'transfer', 'mercadopago', 'other']).nullable(),
  paymentId: z.string().nullable(),
  notesInternal: z.string().nullable(),
  notesPlayer: z.string().nullable(),
  guestName: z.string().nullable(),
  guestPhone: z.string().nullable(),
  canceledReason: z.string().nullable(),
  canceledBy: z.enum(['player', 'admin', 'system']).nullable(),
  canceledAt: z.string().nullable(),
  completedByStaff: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const bookingResponseSchema = z.strictObject({ data: bookingRowResponseSchema })

export const createMultiDateEventSchema = z
  .object({
    courtId: uuid,
    dates: z.array(dateStr).min(1, 'Elegí al menos una fecha.').max(15),
    timeStart: hhmm,
    timeEnd: hhmmEnd,
    playerId: uuid.optional(),
    guestName: boundedText(200).min(1, 'El nombre no puede estar vacío.').optional(),
    guestPhone: boundedText(50).min(1, 'El teléfono no puede estar vacío.').optional(),
    totalAmount: z.number().int().nonnegative().optional(),
    paymentMode: z.enum(['unpaid', 'caja', 'already_settled']),
    charges: z.array(settlementChargeLineSchema).max(10).optional(),
    clientIdempotencyKey: uuid.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.paymentMode === 'caja' && (!data.charges || data.charges.length === 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['charges'],
        message: 'Elegí al menos un método de pago.',
      })
    }
    if (data.paymentMode === 'caja' && !data.clientIdempotencyKey) {
      ctx.addIssue({
        code: 'custom',
        path: ['clientIdempotencyKey'],
        message: 'Falta la clave de idempotencia del cobro.',
      })
    }
  })
