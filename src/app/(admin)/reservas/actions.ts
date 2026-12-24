'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { uuid, dateStr, hhmm, moneyCents, boundedText } from '@/shared/validation/primitives'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { getDb, withTenantContext, type DbTx } from '@/shared/db/client'
import { tenants } from '@/shared/db/schema'
import { insertAuditLog } from '@/shared/db/audit'
import { adminRateLimited } from '@/shared/rate-limit/server-action'
import { enforce } from '@/shared/rate-limit/apply'
import { paidPeriodErrorMessage } from '@/modules/bookings/paid-period.guard'
import {
  createDayBlocks,
  createManualBooking,
  createMultiDateEventBookings,
  completeBooking,
  findCompletionReplay,
  getAvailableSlots,
  releaseBlockBooking,
} from '@/modules/bookings/booking.service'
import {
  getSettlementVoidScope,
  settleBookingsBatch,
  voidSettlement,
} from '@/modules/settlements/settlement.service'
import {
  settleBookingsBatchSchema,
  voidSettlementSchema,
} from '@/modules/settlements/settlement.schema'
import {
  SettlementBalanceChangedError,
  SettlementConflictError,
  SettlementNotFoundError,
  SettlementValidationError,
} from '@/modules/settlements/settlement.errors'
import type {
  SettlementActionResult,
  SettlementVoidScopeResult,
} from '@/modules/settlements/settlement.types'
import {
  cancelByAdmin,
  findNoShowReplay,
  handleNoShow,
  handleNoShowRevert,
  type AdminCancellationType,
  type CancellationOutcome,
} from '@/modules/bookings/booking.cancellation'
import {
  searchTenantPlayers,
  type PlayerSearchResult,
} from '@/modules/players/player-search.service'
import {
  chargeConflictMessage,
  createCashFlow,
  rejectChargeConflict,
  resolveIdempotentCharges,
} from '@/modules/cashflow/cashflow.service'
import { CashFlowIdempotencyConflictError } from '@/modules/cashflow/cashflow.errors'
import {
  rejectIfBalanceChanged,
  retryBalanceFields,
} from '@/modules/bookings/booking.retry-balance'
import type { CashFlowRow } from '@/modules/cashflow/cashflow.types'
import {
  confirmManualDepositPayment,
  expireDepositLinks,
  type ManualDepositMethod,
} from '@/modules/payments/payment.service'
import { dispatchEmail } from '@/modules/notifications/notification.service'
import { resolveTenantGateway } from '@/modules/payments/mp-oauth'
import { notifyWhatsappGuest } from '@/modules/whatsapp-bot/whatsapp-bot.notices'
import { captureMessage, captureException } from '@/lib/sentry'
import {
  createDayBlocksSchema,
  createManualBookingSchema,
  createMultiDateEventSchema,
  rescheduleBookingSchema,
  editBookingSchema,
  bookingResponseSchema,
} from '@/modules/bookings/booking.schema'
import { rescheduleBooking, type RescheduleOutcome } from '@/modules/bookings/booking.reschedule'
import { editBooking } from '@/modules/bookings/booking.edit'
import { validateApiOutput } from '@/shared/api-output'
import { summarizeBookingCharges } from '@/modules/bookings/booking.charges'
import { WRITTEN_OFF_CHARGE_ERROR } from '@/modules/bookings/booking.write-off'
import { artNowParts, addDays } from '@/shared/dates/art'
import { nightCutoffMins, operatingDateOf, slotHasPassed } from '@/shared/time/operating-day'
// OJO: hay dos DAY_KEYS exportados con órdenes distintos. Este es el
// domingo-primero, que es el que indexa `Date#getUTCDay()`; el de
// `shared/time/week-days` arranca en lunes y NO sirve para indexar.
import { DAY_KEYS } from '@/lib/booking/grid-cells'
import { formatArs } from '@/lib/format'
import { withTimeout } from '@/shared/utils/async'
import { getBookingCharges } from './queries'
import type { BookingChargeEntry } from '@/components/booking/slot-panel/actions'
import {
  chargeVoidBlock,
  hasWriteOff,
  voidBookingCharge,
  type VoidWindow,
} from '@/modules/bookings/booking.charge-void'
import { hasAutoCredit } from '@/modules/bookings/booking.auto-credit'
import { operatingDayRangeUtc } from '@/shared/time/operating-day'
import {
  SlotTakenError,
  MultiDateSlotConflictError,
  CourtOfflineError,
  PriceUnavailableError,
  BookingValidationError,
  BookingNotInConfirmedError,
  BookingNotInNoShowError,
  BookingNotYetEndedError,
  NoShowNotYetEndedError,
  NoShowRevertWindowExpiredError,
  BookingNotReschedulableError,
  BookingDateOutOfRangeError,
  BookingNotEditableError,
  BookingPriceBelowPaidError,
  ChargeBalanceChangedError,
} from '@/modules/bookings/booking.errors'
import type { BookingRow } from '@/modules/bookings/booking.types'
import {
  rejectChangedBalance,
  rejectUncheckedKey,
  type ActionResult,
} from '@/shared/types/action-result'
import { cancelReasonSchema, type CancelReason } from '@/shared/cancel-reasons'

export type BookingActionResult =
  | { success: true; booking: BookingRow }
  | { success: false; error: string }

export type CreateBookingActionResult =
  | { success: true; booking: BookingRow }
  | { success: false; error: string }

export type BookingChargeActionResult =
  | { success: true; cashFlow: CashFlowRow }
  | { success: false; error: string }

export async function createBookingAction(data: unknown): Promise<CreateBookingActionResult> {
  // Cruce #1: rol leído de DB — solo admin/manager operan reservas.
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  // staffUserId is required by the schema but is NOT sent by the client form
  // (BookingFormModal has no way to know the admin's staff_user_id — that's
  // resolved server-side from the session). Merge it in before parsing so the
  // schema validates successfully instead of returning "Required".
  const staffUserId = user.staffUserId
  const dataWithStaff =
    typeof data === 'object' && data !== null
      ? { ...(data as Record<string, unknown>), staffUserId }
      : data

  const parsed = createManualBookingSchema.safeParse(dataWithStaff)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' }
  }

  // Regla de la clase (rediseño Caja/Cantina): el catch va FUERA del contexto
  // transaccional — atrapar adentro y devolver un objeto commitea lo escrito
  // antes del throw. Acá los services tiran antes de escribir, pero el patrón
  // uniforme evita que un refactor futuro herede la mina.
  let booking: BookingRow
  try {
    booking = await withTenantContext(tenant.id, (tx) =>
      createManualBooking(tenant.id, { ...parsed.data, staffUserId }, tx),
    )
  } catch (err) {
    if (err instanceof SlotTakenError) {
      return { success: false, error: 'Ese horario ya se ocupó. Elegí otro para seguir.' }
    }
    if (err instanceof CourtOfflineError) {
      return { success: false, error: 'La cancha no está disponible.' }
    }
    if (err instanceof PriceUnavailableError) {
      return {
        success: false,
        error: 'Este horario no tiene precio cargado. Ingresalo para seguir.',
      }
    }
    if (err instanceof BookingValidationError) {
      // Tarea #6: turnos de 60 min (los bloques sí pueden durar varias horas).
      return { success: false, error: err.message }
    }
    // La carga manual no tenía ventana de fechas, así que nunca había atrapado
    // este error. Ahora sí la tiene —el corte del período pago de un complejo
    // dado de baja— y sin esta rama saldría por un 500 en vez de un mensaje.
    if (err instanceof BookingDateOutOfRangeError) {
      return {
        success: false,
        error:
          err.reason === 'after_period_end'
            ? paidPeriodErrorMessage(err.cutoff)
            : err.reason === 'past_slot'
              ? 'Ese horario ya terminó. Elegí uno que todavía no haya pasado.'
              : 'Esa fecha no se puede reservar.',
      }
    }
    throw err
  }

  validateApiOutput(bookingResponseSchema, { data: booking }, 'createBookingAction')
  // Revalidate both the reservas list and the grilla — the grilla is the
  // surface most likely to be open when the admin creates a booking
  // (BookingFormModal is launched from there), so its cached server data
  // would otherwise still show the slot as free even after success.
  revalidatePath('/reservas')
  revalidatePath('/grilla')
  return { success: true, booking }
}

export type CreateDayBlockActionResult =
  | { success: true; bookings: BookingRow[] }
  | { success: false; error: string }

/**
 * "Bloquear todo el día" (decisión del dueño, 2026-12-06): un bloqueo por tramo libre, todos en
 * una transacción. Mismo guard, límite y mensajes que `createBookingAction`.
 */
export async function createDayBlockAction(data: unknown): Promise<CreateDayBlockActionResult> {
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const staffUserId = user.staffUserId
  const parsed = createDayBlocksSchema.safeParse(
    typeof data === 'object' && data !== null
      ? { ...(data as Record<string, unknown>), staffUserId }
      : data,
  )
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' }
  }

  let created: BookingRow[]
  try {
    created = await withTenantContext(tenant.id, (tx) =>
      createDayBlocks(tenant.id, { ...parsed.data, staffUserId }, tx),
    )
  } catch (err) {
    if (err instanceof SlotTakenError) {
      return {
        success: false,
        error: 'Entró un turno mientras tanto. Cerrá y volvé a tocar "Todo el día".',
      }
    }
    if (err instanceof CourtOfflineError) {
      return { success: false, error: 'La cancha no está disponible.' }
    }
    if (err instanceof BookingValidationError) {
      return { success: false, error: err.message }
    }
    if (err instanceof BookingDateOutOfRangeError) {
      return {
        success: false,
        error:
          err.reason === 'after_period_end'
            ? paidPeriodErrorMessage(err.cutoff)
            : err.reason === 'past_slot'
              ? 'Ese horario ya terminó. Cerrá y volvé a tocar "Todo el día".'
              : 'Esa fecha no se puede bloquear.',
      }
    }
    throw err
  }

  revalidatePath('/reservas')
  revalidatePath('/grilla')
  return { success: true, bookings: created }
}

const checkSlotAvailabilitySchema = z.object({
  courtId: uuid,
  date: dateStr,
  timeStart: hhmm,
})

export type CheckSlotAvailabilityInput = z.input<typeof checkSlotAvailabilitySchema>
export type CheckSlotAvailabilityResult = { available: boolean }

/**
 * Chequeo optimista de disponibilidad al ABRIR BookingFormModal (Fase 4 UX):
 * la grilla puede quedar desactualizada si otro admin toma el turno mientras
 * el modal sigue cerrado. La colisión REAL la sigue validando el server en el
 * submit (createManualBooking → checkOverlapOrThrow + EXCLUDE constraint,
 * migr. 041) — esto es 100% aditivo, de solo lectura (reusa getAvailableSlots,
 * el mismo cálculo que ya usan la grilla y el portal público) y NUNCA la
 * fuente de verdad. Ante auth/rate-limit/parseo/DB caídos devuelve
 * available:true: el chequeo optimista jamás debe bloquear el flujo por un
 * fallo propio.
 */
export async function checkSlotAvailabilityAction(
  input: CheckSlotAvailabilityInput,
): Promise<CheckSlotAvailabilityResult> {
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { available: true }
  const { tenant } = auth

  // Balde propio (adminAvailabilityCheck), NO adminCrud: esta lectura se
  // dispara sola en cada apertura del modal y compartir el límite de 100/60s
  // por tenant dejaría sin cupo a las mutaciones reales de dinero del staff.
  const outcome = await enforce('adminAvailabilityCheck', tenant.id)
  if (!outcome.ok) return { available: true }

  const parsed = checkSlotAvailabilitySchema.safeParse(input)
  if (!parsed.success) return { available: true }
  const { courtId, date, timeStart } = parsed.data

  try {
    const available = await withTenantContext(tenant.id, async (tx) => {
      const slots = await getAvailableSlots(tenant.id, courtId, date, tx)
      const slot = slots.find((s) => s.timeStart === timeStart)
      // Sin match (cancha offline, fuera de horario, día cerrado): no es una
      // colisión — el submit real ya reporta esos casos con su propio error
      // específico (CourtOfflineError, etc.). No bloqueamos por eso acá.
      return slot ? slot.available : true
    })
    return { available }
  } catch (err) {
    captureException(err)
    return { available: true }
  }
}

const searchBookingPlayersSchema = z.object({
  query: z.string().trim().max(120),
})

export type SearchBookingPlayersActionResult =
  | { success: true; players: PlayerSearchResult[] }
  | { success: false; error: string }

/**
 * Autocomplete de jugador registrado para la reserva manual (BookingFormModal,
 * cluster BookingFormModal Wave 3): mismo servicio que el autocomplete de
 * capitán de Torneos (searchTenantPlayers, ver torneos/actions.ts). Balde
 * propio (adminAvailabilityCheck, NO adminCrud) porque se dispara en cada
 * tecleo debounced desde el modal — mismo razonamiento que
 * checkSlotAvailabilityAction arriba: compartir el límite de 100/60s por
 * tenant dejaría sin cupo a las mutaciones reales de dinero del staff.
 */
export async function searchBookingPlayersAction(
  input: unknown,
): Promise<SearchBookingPlayersActionResult> {
  const parsed = searchBookingPlayersSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }

  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { tenant } = auth

  const outcome = await enforce('adminAvailabilityCheck', tenant.id)
  if (!outcome.ok) {
    return { success: false, error: 'Demasiadas búsquedas. Esperá un momento.' }
  }

  const players = await withTenantContext(tenant.id, (tx) =>
    searchTenantPlayers(tenant.id, parsed.data.query, tx),
  )

  return { success: true, players }
}

// NOTE: detail/action mutations also need to revalidate `/reservas/[id]`.
// revalidatePath('/reservas') alone only invalidates the list page — the
// dynamic detail route keeps its cached server data and router.refresh()
// re-renders the same stale booking. Use a helper to invalidate BOTH.
// La grilla también: una cancelación libera el slot y un cambio de estado
// cambia el color de la celda; sin esto quedaría mostrando datos viejos.
function revalidateBooking(bookingId: string): void {
  revalidatePath('/reservas')
  revalidatePath(`/reservas/${bookingId}`)
  revalidatePath('/grilla')
}

/** Tope del despacho del mail; pasado esto se loguea y lo levanta el cron de send-email. */
const EMAIL_DISPATCH_TIMEOUT_MS = 15_000

/**
 * Despacha, DESPUÉS de responder, los mails que el service encoló dentro de la tx
 * ya commiteada. `dispatchEmail` arranca pg-boss en frío (`getBoss` → `boss.start()`)
 * y esperarlo dentro de la respuesta dejó al usuario sin respuesta (2026-10-14,
 * mismo arreglo que /mis-reservas). Si falla o vence, la operación sigue válida y
 * el cron de send-email levanta la notificación 'queued': nunca es un error para
 * el usuario.
 */
function dispatchEmailsAfterResponse(
  notificationIds: string[],
  failureMessage: string,
  extra: Record<string, unknown>,
): void {
  if (notificationIds.length === 0) return
  after(async () => {
    try {
      await withTimeout(
        Promise.all(notificationIds.map((id) => dispatchEmail(id))),
        EMAIL_DISPATCH_TIMEOUT_MS,
        `dispatchEmail no terminó en ${EMAIL_DISPATCH_TIMEOUT_MS} ms`,
      )
    } catch (err) {
      // `captureMessage` de `@/lib/sentry` y no `logger.error`: el sink del logger solo
      // existe si Sentry ya se inicializó en esta invocación y no hace flush, y Vercel
      // congela la función apenas termina este callback (el evento se pierde). Éste
      // inicializa, captura y agenda el flush con un `after()` anidado, que Next permite.
      captureMessage(failureMessage, {
        level: 'warning',
        extra: {
          ...extra,
          notificationIds,
          error: err instanceof Error ? err.message : String(err),
        },
      })
    }
  })
}

const confirmDepositPaymentSchema = z.object({
  method: z.enum(['cash', 'transfer', 'other']),
})

/** Corre después de responder y nunca tira. */
async function cutDepositLinks(bookingId: string, tenantId: string): Promise<void> {
  try {
    const [row] = await getDb()
      .select({ mpAccessToken: tenants.mpAccessToken })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1)
    if (!row?.mpAccessToken) return
    const gateway = resolveTenantGateway(tenantId, row.mpAccessToken)
    await expireDepositLinks(bookingId, tenantId, gateway)
  } catch (err) {
    captureException(err)
  }
}

/**
 * Confirmación manual del pago de la seña (el jugador pagó en efectivo,
 * transferencia u otro medio fuera de MP; el staff elige cuál). Usa
 * `confirmManualDepositPayment` (payment.service.ts), que comparte con el
 * webhook de MP la primitiva race-safe `transitionFromPendingPayment`: si
 * este perdió la carrera contra el webhook o el cron de expiración, won=false
 * y no se pisa nada. Además corrige `payment_method`/`payment_id` (el jugador
 * puede haber arrancado y abandonado un checkout de MP antes de que el staff
 * confirmara el cobro en efectivo — sin esta corrección, `payment_id` sigue
 * apuntando a un pago MP nunca aprobado y una cancelación posterior revienta
 * con `RefundInvalidStateError`) y registra el cash_flow de la seña.
 */
export async function confirmDepositPaymentAction(
  bookingId: string,
  method: ManualDepositMethod,
): Promise<BookingActionResult> {
  const parsed = confirmDepositPaymentSchema.safeParse({ method })
  if (!parsed.success) {
    return { success: false, error: 'Indicá cómo se cobró la seña.' }
  }

  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const outcome = await withTenantContext(tenant.id, (tx) =>
    confirmManualDepositPayment(bookingId, parsed.data.method, user.staffUserId, tenant.id, tx),
  )

  if (!outcome.won) {
    return {
      success: false,
      error: 'La reserva ya no está pendiente de pago (pudo confirmarse o expirar).',
    }
  }

  validateApiOutput(bookingResponseSchema, { data: outcome.booking }, 'confirmDepositPaymentAction')
  revalidateBooking(bookingId)

  // confirmManualDepositPayment puede encolar notificaciones DENTRO de la tx; se
  // despachan después de responder. La confirmación ya es válida pase lo que pase.
  dispatchEmailsAfterResponse(
    outcome.notificationIds,
    'email dispatch failed after manual deposit confirmation',
    { bookingId, tenantId: tenant.id },
  )
  // Si la reserva vino del asistente de WhatsApp, se le confirma en el chat.
  // Una seña pendiente de un invitado (teléfono, sin jugador ni staff) solo la
  // crea el asistente: el resto ni agenda el `after`. Después de responder,
  // como los mails: nunca tira.
  // Con la seña ya cobrada a mano, el link de pago no tiene que seguir abierto.
  if (outcome.hasPaymentLink) after(() => cutDepositLinks(bookingId, tenant.id))
  const { playerId, createdByStaff, guestPhone } = outcome.booking
  if (!playerId && !createdByStaff && guestPhone) {
    after(() => notifyWhatsappGuest(tenant.id, bookingId, 'deposit_confirmed'))
  }

  return { success: true, booking: outcome.booking }
}

export async function completeBookingAction(bookingId: string): Promise<BookingActionResult> {
  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  let booking: BookingRow
  try {
    booking = await withTenantContext(tenant.id, async (tx) => {
      // Reintento de una completación de este mismo staff: el estado actual, sin
      // un segundo audit.
      const replay = await findCompletionReplay(bookingId, user.staffUserId, tx)
      if (replay) return replay
      const completed = await completeBooking(bookingId, 'admin', tx, user.staffUserId)
      await insertAuditLog(tx, {
        tenantId: tenant.id,
        actorId: user.staffUserId,
        actorType: 'staff',
        action: 'booking.completed',
        resourceType: 'booking',
        resourceId: bookingId,
      })
      return completed
    })
  } catch (err) {
    if (err instanceof BookingNotInConfirmedError) {
      return { success: false, error: 'La reserva no está en estado confirmado.' }
    }
    if (err instanceof BookingNotYetEndedError) {
      return {
        success: false,
        error:
          'El turno todavía no terminó. Podés marcarla completada recién después del horario de fin.',
      }
    }
    throw err
  }

  validateApiOutput(bookingResponseSchema, { data: booking }, 'completeBookingAction')
  revalidateBooking(bookingId)
  return { success: true, booking }
}

export async function markNoShowAction(bookingId: string): Promise<BookingActionResult> {
  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const staffUserId = user.staffUserId

  let booking: BookingRow
  try {
    // Reintento de un "No vino" de este mismo staff: el estado actual, sin un
    // segundo audit ni un segundo strike de ausencia.
    booking = await withTenantContext(
      tenant.id,
      async (tx) =>
        (await findNoShowReplay(bookingId, staffUserId, tx)) ??
        handleNoShow(bookingId, staffUserId, tx),
    )
  } catch (err) {
    if (err instanceof BookingNotInConfirmedError) {
      return { success: false, error: 'La reserva no está en estado confirmado.' }
    }
    if (err instanceof NoShowNotYetEndedError) {
      return {
        success: false,
        error:
          'El turno todavía no terminó. Podés marcar ausente recién después del horario de fin.',
      }
    }
    throw err
  }

  validateApiOutput(bookingResponseSchema, { data: booking }, 'markNoShowAction')
  revalidateBooking(bookingId)
  return { success: true, booking }
}

/**
 * Corrección inversa (RI #1, docs/tecnico/base-de-datos.md): deshacer un "No vino" marcado por error,
 * dentro de las 24h. Devuelve el turno a `completed`, revierte el strike de
 * ausencias y levanta el softban si lo había disparado ese strike.
 *
 * La seña capturada NO se reembolsa automáticamente — la UI lo avisa antes de
 * confirmar y queda en el audit_log.
 */
export async function revertNoShowAction(bookingId: string): Promise<BookingActionResult> {
  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const staffUserId = user.staffUserId

  // Regla de la clase (caja/actions.ts:107): el catch va FUERA del contexto
  // transaccional. Atrapar adentro y devolver un objeto commitea lo escrito
  // antes del throw — acá eso dejaría el booking en 'completed' con el strike
  // sin revertir.
  let booking: BookingRow
  try {
    booking = await withTenantContext(tenant.id, (tx) =>
      handleNoShowRevert(bookingId, staffUserId, tx),
    )
  } catch (err) {
    if (err instanceof BookingNotInNoShowError) {
      return { success: false, error: 'La reserva no está marcada como ausente.' }
    }
    if (err instanceof NoShowRevertWindowExpiredError) {
      return {
        success: false,
        error: 'Pasaron más de 24hs desde que se marcó la ausencia: ya no se puede deshacer.',
      }
    }
    throw err
  }

  validateApiOutput(bookingResponseSchema, { data: booking }, 'revertNoShowAction')
  revalidateBooking(bookingId)
  return { success: true, booking }
}

export async function cancelBookingAction(
  bookingId: string,
  reasonCode: CancelReason,
  cancellationType: AdminCancellationType,
): Promise<BookingActionResult> {
  if (!cancelReasonSchema.safeParse(reasonCode).success) {
    return { success: false, error: 'Elegí por qué se cancela.' }
  }
  if (cancellationType !== 'complejo' && cancellationType !== 'jugador') {
    return { success: false, error: 'Indicá quién cancela la reserva.' }
  }

  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const staffUserId = user.staffUserId

  // Ya no se resuelve ningún gateway de MercadoPago acá: devolver la seña es
  // registrar que el complejo la debe, no pedirle plata a MP. El reembolso lo
  // decide el motivo dentro de cancelByAdmin (Tarea #3), no el cliente.
  let outcome: CancellationOutcome
  try {
    outcome = await withTenantContext(tenant.id, (tx) =>
      cancelByAdmin(bookingId, staffUserId, reasonCode, cancellationType, tx),
    )
  } catch (err) {
    if (err instanceof BookingNotInConfirmedError) {
      return { success: false, error: 'La reserva no está en estado confirmado.' }
    }
    throw err
  }

  validateApiOutput(bookingResponseSchema, { data: outcome.booking }, 'cancelBookingAction')
  revalidateBooking(bookingId)

  // docs/producto/reservas-y-grilla.md Flujo 4: booking_canceled / booking_canceled_by_complex encolados dentro
  // de la tx (cancelByAdmin) se despachan después de responder. Un replay no
  // encoló nada (`notificationIds` vacío): el mail ya salió con el primer pedido.
  dispatchEmailsAfterResponse(
    outcome.notificationIds,
    'email dispatch failed after admin cancellation',
    { bookingId, tenantId: tenant.id },
  )

  return { success: true, booking: outcome.booking }
}

/**
 * Libera un bloqueo de mantenimiento (RI G2.1): DELETE físico, no una
 * cancelación — un bloqueo no es una reserva que alguien hizo. Mismo guard que
 * `createBookingAction`: que el Encargado pueda bloquear y no desbloquear era
 * el bug.
 */
export async function releaseBlockAction(bookingId: string): Promise<ActionResult> {
  const parsed = uuid.safeParse(bookingId)
  if (!parsed.success) return { success: false, error: 'Datos inválidos.' }

  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  // El catch va FUERA del contexto transaccional (mismo motivo que
  // revertNoShowAction, 436-439): atraparlo adentro commitearía el DELETE.
  try {
    await withTenantContext(tenant.id, (tx) =>
      releaseBlockBooking(tenant.id, bookingId, user.staffUserId, tx),
    )
  } catch (err) {
    if (err instanceof BookingValidationError) {
      return { success: false, error: err.message }
    }
    throw err
  }

  revalidateBooking(bookingId)
  return { success: true }
}

const listRescheduleSlotsSchema = z.object({
  courtId: uuid,
  date: dateStr,
})

type RescheduleSlot = {
  timeStart: string
  timeEnd: string
  /** Centavos ARS; null = la franja no tiene precio configurado. */
  price: number | null
  available: boolean
}

export type ListRescheduleSlotsResult =
  | {
      success: true
      slots: RescheduleSlot[]
      /** Ventana de fechas que el complejo permite, para acotar el input de fecha. */
      minDate: string
      maxDate: string
    }
  | { success: false; error: string }

/**
 * Huecos a los que se puede MOVER un turno (Fase 3, panel de la grilla).
 *
 * `getAvailableSlots` sabe de horarios, día operativo, cancha offline y
 * ocupación, pero NO de la ventana de anticipación ni de la hora actual — las
 * dos se aplican acá, que es "el caller" del que habla el contrato:
 *
 *  - pasado: mismo predicado que pinta la grilla (`slotHasPassed`), no una
 *    comparación de strings propia. Si divergieran, el panel ofrecería mover un
 *    turno a un hueco que la grilla ya muestra como transcurrido.
 *  - anticipación: se devuelve como `maxDate` para acotar el selector. Es
 *    conveniencia de UI, no la defensa — `rescheduleBooking` revalida la
 *    ventana server-side con `assertDateWindow`.
 *
 * El slot que ocupa el propio turno vuelve como `available: false` (se ocupa a
 * sí mismo): el panel lo etiqueta "actual" en vez de esconderlo.
 */
export async function listRescheduleSlotsAction(
  input: unknown,
): Promise<ListRescheduleSlotsResult> {
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { tenant } = auth

  // Mismo balde que el chequeo de disponibilidad del modal (NO adminCrud): es
  // una lectura que se dispara al tocar cada fecha/cancha del selector y no
  // debe comerse el cupo de las mutaciones de plata.
  const outcome = await enforce('adminAvailabilityCheck', tenant.id)
  if (!outcome.ok) return { success: false, error: 'Demasiadas consultas. Probá en unos segundos.' }

  const parsed = listRescheduleSlotsSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: 'Datos inválidos.' }
  const { courtId, date } = parsed.data

  const now = artNowParts()
  const maxAdvanceDays = tenant.settings.booking_advance_days ?? 6
  // El mínimo es el día operativo: de madrugada, a la noche en curso todavía se
  // le pueden mover turnos a un horario que no empezó (lo pasado lo saca
  // `slotHasPassed` abajo). El máximo sigue saliendo del calendario.
  const minDate = operatingDateOf(
    new Date(),
    nightCutoffMins(tenant.openingHours, tenant.closesNextDay),
  )
  const maxDate = addDays(now.date, maxAdvanceDays)
  if (date < minDate || date > maxDate) {
    return { success: true, slots: [], minDate, maxDate }
  }

  const dayKey = DAY_KEYS[new Date(`${date}T12:00:00Z`).getUTCDay()]!
  const openHhmm = tenant.openingHours[dayKey as keyof typeof tenant.openingHours]?.open ?? '08:00'

  try {
    const raw = await withTenantContext(tenant.id, (tx) =>
      getAvailableSlots(tenant.id, courtId, date, tx),
    )
    // Una sola pasada: filtrar los pasados y proyectar el shape de la respuesta
    // en el mismo recorrido (`.filter().map()` recorría la lista dos veces).
    const slots: RescheduleSlot[] = []
    for (const s of raw) {
      const pasado = slotHasPassed({
        date,
        timeStart: s.timeStart,
        openHhmm,
        closesNextDay: tenant.closesNextDay,
        nowDate: now.date,
        nowTime: now.time,
      })
      if (pasado) continue
      slots.push({
        timeStart: s.timeStart,
        timeEnd: s.timeEnd,
        price: s.price,
        available: s.available,
      })
    }
    return { success: true, slots, minDate, maxDate }
  } catch (err) {
    captureException(err)
    return {
      success: false,
      error:
        'No pudimos calcular los horarios disponibles. Cerrá y volvé a abrir el panel de reprogramar.',
    }
  }
}

export type RescheduleBookingActionInput = z.input<typeof rescheduleBookingSchema>

export type RescheduleBookingActionResult =
  | { success: true; booking: BookingRow; priceChanged: boolean }
  | { success: false; error: string }

/**
 * Reprogramar un turno (Fase 3): moverlo a otra cancha, otro día u otro horario
 * sin cancelarlo. Conserva el id, la seña y los cobros ya hechos. El precio se
 * recalcula a la franja destino salvo que venga un `priceOverride` explícito.
 *
 * `staffUserId` se mergea server-side: quién reprograma sale de la sesión, no
 * del cliente.
 */
export async function rescheduleBookingAction(
  input: Omit<RescheduleBookingActionInput, 'staffUserId'>,
): Promise<RescheduleBookingActionResult> {
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const parsed = rescheduleBookingSchema.safeParse({
    ...input,
    staffUserId: user.staffUserId,
  })
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' }
  }

  // El try/catch va FUERA de withTenantContext: atraparlo adentro y devolver un
  // objeto commitearía lo escrito antes del throw.
  let outcome: RescheduleOutcome
  try {
    outcome = await withTenantContext(tenant.id, (tx) =>
      rescheduleBooking(tenant.id, parsed.data, tx),
    )
  } catch (err) {
    if (err instanceof SlotTakenError) {
      return { success: false, error: 'Ese horario acaba de ocuparse. Elegí otro.' }
    }
    if (err instanceof BookingNotReschedulableError) {
      return {
        success: false,
        error:
          err.reason === 'not_a_player_booking'
            ? 'Los bloqueos y las horas de torneo se gestionan desde su propia pantalla.'
            : err.reason === 'multi_hour_event'
              ? 'Un evento de varias horas no se puede mover. Cancelalo y agendalo de nuevo.'
              : err.reason === 'deposit_pending'
                ? 'Este turno tiene una seña esperando pago. Esperá a que se acredite o venza antes de moverlo.'
                : err.reason === 'price_below_paid'
                  ? 'Ese horario vale menos de lo que el cliente ya pagó. Cancelá el turno y devolvé la diferencia en vez de moverlo.'
                  : 'Solo se pueden mover turnos que todavía no se jugaron ni se cancelaron.',
      }
    }
    if (err instanceof BookingDateOutOfRangeError) {
      return {
        success: false,
        error:
          err.reason === 'after_period_end'
            ? paidPeriodErrorMessage(err.cutoff)
            : err.reason === 'advance_exceeded'
              ? 'Esa fecha excede la anticipación que permite el complejo.'
              : 'No se puede mover un turno a una fecha pasada.',
      }
    }
    if (err instanceof CourtOfflineError) {
      return { success: false, error: 'La cancha no está disponible.' }
    }
    if (err instanceof PriceUnavailableError) {
      return {
        success: false,
        error: 'Este horario no tiene precio cargado. Ingresalo para seguir.',
      }
    }
    if (err instanceof BookingValidationError) {
      return { success: false, error: err.message }
    }
    throw err
  }

  validateApiOutput(bookingResponseSchema, { data: outcome.booking }, 'rescheduleBookingAction')
  revalidateBooking(parsed.data.bookingId)

  // El aviso al jugador se encoló dentro de la tx y se despacha después de
  // responder. Si falla, el turno YA se movió.
  dispatchEmailsAfterResponse(outcome.notificationIds, 'email dispatch failed after reschedule', {
    bookingId: parsed.data.bookingId,
    tenantId: tenant.id,
  })

  return { success: true, booking: outcome.booking, priceChanged: outcome.priceChanged }
}

const CHARGEABLE_STATUSES = ['confirmed', 'completed'] as const
const NOT_CHARGEABLE_ERROR = 'No se puede cobrar una reserva en este estado.'

function isChargeableStatus(status: string): boolean {
  return (CHARGEABLE_STATUSES as readonly string[]).includes(status)
}

/** La plata de un turno que todavía se puede cobrar; `null` si no se cobra. */
async function chargeableBalance(tenantId: string, bookingId: string, tx: DbTx) {
  const rows = await tx.execute(sql`
    SELECT status, price_snapshot AS "priceSnapshot", deposit_amount AS "depositAmount",
           deposit_status AS "depositStatus", settlement_id AS "settlementId"
    FROM bookings WHERE id = ${bookingId} AND tenant_id = ${tenantId}
  `)
  const booking = (
    rows as unknown as Array<{
      status: string
      priceSnapshot: number
      depositAmount: number
      depositStatus: string
      settlementId: string | null
    }>
  )[0]
  if (!booking || !isChargeableStatus(booking.status)) return null
  const { chargesTotal, writtenOff } = await getBookingCharges(tenantId, bookingId, tx)
  return summarizeBookingCharges({ ...booking, chargesTotal, writtenOff })
}

const addBookingChargeSchema = z.object({
  bookingId: uuid,
  // Cobro de mostrador (parcial o total, mixto entre métodos): mismo patrón
  // que completeAndChargeBookingAction/chargeDebtAction. Cada línea siempre
  // positiva — moneyCents admite 0, acá lo excluimos.
  charges: z
    .array(
      z.object({
        amount: moneyCents.refine((v) => v > 0, 'El monto debe ser mayor a 0.'),
        method: z.enum(['cash', 'transfer', 'mercadopago', 'other']),
        /** Cobro por equipo (decisión del dueño 2026-09-25): equipo al que se atribuye esta línea. */
        team: z.union([z.literal(1), z.literal(2)]).optional(),
        // Migr. 125: cuántos jugadores pagó esta línea (Caja Rápida). 22 = fútbol 11.
        players: z.number().int().min(1).max(22).optional(),
      }),
    )
    .min(1, 'Ingresá al menos un cobro.')
    .max(5, 'Máximo 5 cobros por turno.'),
  clientIdempotencyKey: uuid.optional(),
  ...retryBalanceFields,
  note: boundedText(200).optional(),
})

export type AddBookingChargeInput = z.input<typeof addBookingChargeSchema>

/**
 * Tarea #8 — "Cobros de turno": registra uno o varios pagos (parcial o total,
 * mixto entre métodos) del turno en el mostrador como CashFlow income
 * vinculado al booking_id. Reusa createCashFlow dentro de withTenantContext,
 * así el cobro queda aislado por tenant y sin duplicados — un cash_flow por
 * línea, con idempotencia POR LÍNEA (`${clientIdempotencyKey}-${i}`), mismo
 * patrón que completeAndChargeBookingAction.
 */
export async function addBookingChargeAction(
  input: AddBookingChargeInput,
): Promise<BookingChargeActionResult> {
  const parsed = addBookingChargeSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }
  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return rejectUncheckedKey(auth.error)
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return rejectUncheckedKey(limited)

  const { bookingId, charges, clientIdempotencyKey, note } = parsed.data

  const result: BookingChargeActionResult = await withTenantContext(tenant.id, async (tx) => {
    // El turno se lee YA BLOQUEADO (mismo patrón que `chargeDebtAction`): todo lo
    // que decide el cobro (estado, precio, seña, saldado) sale de esta lectura.
    // El lock serializa los cobros (hallazgo C, TOCTOU de ENS-3: dos concurrentes
    // leían el mismo pendiente) y un reenvío que llega con el primero en vuelo
    // espera y lo reconoce por su key.
    const bookingRows = await tx.execute(sql`
      SELECT status, type, price_snapshot AS "priceSnapshot", deposit_amount AS "depositAmount",
             deposit_status AS "depositStatus", settlement_id AS "settlementId"
      FROM bookings WHERE id = ${bookingId} AND tenant_id = ${tenant.id}
      FOR UPDATE
    `)
    const booking = (
      bookingRows as unknown as Array<{
        status: string
        type: string
        priceSnapshot: number
        depositAmount: number
        depositStatus: string
        settlementId: string | null
      }>
    )[0]
    if (!booking) {
      return { success: false as const, error: 'La reserva no existe.' }
    }
    // Un bloqueo o una hora de torneo no son el turno de nadie: no hay a quién
    // cobrarle (rediseño 2026-09-14, `block` nunca carga plata).
    if (booking.type === 'block' || booking.type === 'tournament') {
      return {
        success: false as const,
        error: 'No se puede cobrar un bloqueo ni una hora de torneo.',
      }
    }
    // ENS-3 (ensayo real): el endpoint aceptaba cobros sin límite contra el
    // saldo pendiente (turno de $100 aceptó $570 y la UI decía "Pagado
    // completo"). La fuente de verdad es la DB, recalculada acá server-side,
    // nunca lo que mande el cliente.
    //
    // Excepción: un reintento con la MISMA clientIdempotencyKey ya insertada
    // (Fix #55, doble-submit/reintento de red) es el MISMO cobro ya aceptado
    // — no hay que re-validar contra un pendiente que ya bajó por ese cobro,
    // o un reintento legítimo se rechazaría por error.
    // La idempotencia es POR LÍNEA (`${clientIdempotencyKey}-${i}`, un
    // cash_flow por charge). Revisión roja: chequear solo la línea 0 saltaba
    // TODA la validación para el lote completo si un reintento reusaba la key
    // pero agregaba líneas nuevas (turno de $10.000 podía terminar cobrando
    // $14.000, sin que esas líneas nuevas pasaran nunca por acá). Por eso se
    // chequea CADA línea por su propia key sufijada: lo ya commiteado no se
    // re-valida, pero lo nuevo SIEMPRE se valida contra el pendiente
    // recalculado.
    //
    // 🔴 1 de la revisión de la tanda #319-#324: ese chequeo miraba sólo la
    // EXISTENCIA de la key, nunca el monto, así que un reintento con otro
    // importe daba `newCharging = 0` y se salteaba todo lo de abajo mientras
    // el ON CONFLICT dejaba la fila vieja. `resolveIdempotentCharges` compara
    // también el contenido y rechaza la key reusada con otro cobro. Misma
    // fuente única que chargeDebtAction (caja/deudas/actions.ts).
    const idempotent = await resolveIdempotentCharges(
      tenant.id,
      charges.map((c) => ({
        amount: c.amount,
        method: c.method,
        bookingTeam: c.team,
        bookingPlayerCount: c.players,
      })),
      clientIdempotencyKey,
      tx,
    )
    if (!idempotent.ok) {
      return { success: false as const, error: idempotent.error }
    }
    const newCharging = idempotent.newChargingCents

    // El estado se exige solo para plata NUEVA, y después de mirar la clave: el
    // reintento de un cobro que ya entró contesta éxito aunque el turno se haya
    // cancelado o marcado ausente desde entonces.
    if (newCharging > 0 && !isChargeableStatus(booking.status)) {
      return { success: false as const, error: NOT_CHARGEABLE_ERROR }
    }

    if (newCharging > 0) {
      const { chargesTotal, writtenOff } = await getBookingCharges(tenant.id, bookingId, tx)
      const balance = summarizeBookingCharges({
        priceSnapshot: booking.priceSnapshot,
        depositAmount: booking.depositAmount,
        depositStatus: booking.depositStatus,
        chargesTotal,
        writtenOff,
        settlementId: booking.settlementId,
      })
      const changed = rejectIfBalanceChanged(parsed.data, balance)
      if (changed) return changed
      // Un pack, un mes o un "ya estaba saldado" cubre el turno: no se le cobra encima.
      if (booking.settlementId) {
        return { success: false as const, error: 'Este turno ya está saldado.' }
      }
      const { pending } = balance
      if (pending <= 0) {
        if (writtenOff > 0) {
          return { success: false as const, error: WRITTEN_OFF_CHARGE_ERROR }
        }
        return { success: false as const, error: 'Este turno ya está pagado por completo.' }
      }
      if (newCharging > pending) {
        return {
          success: false as const,
          error: `El cobro (${formatArs(newCharging)}) supera lo pendiente (${formatArs(pending)}).`,
        }
      }
    }

    let cashFlow: CashFlowRow | undefined
    for (let i = 0; i < charges.length; i++) {
      const charge = charges[i]!
      const description = note?.trim()
        ? note.trim()
        : charges.length === 1
          ? 'Cobro de turno'
          : `Cobro de turno (${i + 1}/${charges.length})`
      const lineKey = clientIdempotencyKey ? `${clientIdempotencyKey}-${i}` : undefined
      cashFlow = await createCashFlow(
        tenant.id,
        user.staffUserId,
        {
          type: 'income',
          category: 'booking',
          amount: charge.amount,
          method: charge.method,
          description,
          bookingId,
          bookingTeam: charge.team,
          bookingPlayerCount: charge.players,
          clientIdempotencyKey: lineKey,
        },
        tx,
      )
    }
    return { success: true as const, cashFlow: cashFlow! }
  }).catch(rejectChargeConflict)

  if (result.success) {
    revalidateBooking(bookingId)
    revalidatePath('/caja/cuentas')
  }
  return result
}

// ─── completeAndChargeBookingAction ─────────────────────────────────
// Unified "Complete + Charge" flow: completes the booking and registers
// N split charges in a single transaction. Used by CompleteBookingDialog.

const chargeLineSchema = z.object({
  amount: moneyCents.refine((v) => v > 0, 'El monto debe ser mayor a 0.'),
  method: z.enum(['cash', 'transfer', 'mercadopago', 'other']),
  /** Cobro por equipo (decisión del dueño 2026-09-25): equipo al que se atribuye esta línea. */
  team: z.union([z.literal(1), z.literal(2)]).optional(),
  // Migr. 125: cuántos jugadores pagó esta línea (Caja Rápida). 22 = fútbol 11.
  players: z.number().int().min(1).max(22).optional(),
})

const completeAndChargeSchema = z.object({
  bookingId: uuid,
  charges: z.array(chargeLineSchema).max(10),
  clientIdempotencyKey: uuid.optional(),
  ...retryBalanceFields,
})

export type CompleteAndChargeInput = z.input<typeof completeAndChargeSchema>

export type CompleteAndChargeResult =
  | { success: true; booking: BookingRow }
  | { success: false; error: string }

export async function completeAndChargeBookingAction(
  input: CompleteAndChargeInput,
): Promise<CompleteAndChargeResult> {
  const parsed = completeAndChargeSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }
  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return rejectUncheckedKey(auth.error)
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return rejectUncheckedKey(limited)

  const { bookingId, charges, clientIdempotencyKey } = parsed.data

  // Bug de la clase (rediseño Caja/Cantina, verificado contra Postgres):
  // atrapar una excepción de dominio ADENTRO del callback y devolver
  // {success:false} hace que drizzle COMMITEE la tx — acá completeBooking ya
  // escribió status='completed' (y el loop pudo insertar cobros parciales),
  // así que el admin veía un error mientras la completación quedaba persistida
  // a medias. Todo error de dominio ahora ESCAPA de withTenantContext (rollback
  // real) y se mapea a mensaje amigable afuera. La validación de "supera lo
  // pendiente" tira BookingValidationError por el mismo motivo: un return
  // commiteaba el complete sin los cobros.
  let booking: BookingRow
  try {
    booking = await withTenantContext(tenant.id, async (tx) => {
      // 0. Reintento de este mismo staff (respuesta lenta o perdida): el turno ya
      // quedó completado y los cobros, si los había, registrados con la misma key.
      // Devuelve el estado actual sin escribir nada. Si trae algún cobro que NO
      // está registrado (otra key, o sin key) no es el mismo pedido: error de
      // estado, como siempre, y no se cobra sobre un turno ya cerrado.
      const registeredCharges = () =>
        resolveIdempotentCharges(
          tenant.id,
          charges.map((c) => ({
            amount: c.amount,
            method: c.method,
            bookingTeam: c.team,
            bookingPlayerCount: c.players,
          })),
          clientIdempotencyKey,
          tx,
          // El replay contesta sin llegar a `createCashFlow`, que es quien ata la
          // key a su turno.
          bookingId,
        )
      const replay = await findCompletionReplay(bookingId, user.staffUserId, tx, async () => {
        if (charges.length === 0) return false
        const idempotent = await registeredCharges()
        return idempotent.ok && idempotent.newChargingCents === 0
      })
      // Un reintento que no había entrado: el saldo se mira antes de completar y antes
      // de contestar por el estado (otro dispositivo pudo haberlo completado cobrando).
      // `findCompletionReplay` deja el turno bloqueado.
      if (parsed.data.expectedPendingCents !== undefined && charges.length > 0) {
        const idempotent = await registeredCharges()
        if (idempotent.ok && idempotent.newChargingCents > 0) {
          const balance = await chargeableBalance(tenant.id, bookingId, tx)
          const changed = balance && rejectIfBalanceChanged(parsed.data, balance)
          if (changed) throw new ChargeBalanceChangedError(changed.error)
        }
      }
      if (replay) {
        if (charges.length > 0) {
          const idempotent = await registeredCharges()
          if (!idempotent.ok) throw new BookingValidationError(idempotent.error)
          if (idempotent.newChargingCents > 0) throw new BookingNotInConfirmedError(bookingId)
        }
        return replay
      }

      // 1. Complete the booking (validates ends_at, status).
      const completed = await completeBooking(bookingId, 'admin', tx, user.staffUserId)

      // Un bloqueo o una hora de torneo no son el turno de nadie: no hay a
      // quién cobrarle (rediseño 2026-09-14, `block` nunca carga plata). Sin
      // query nueva: `completed.type` ya viene del UPDATE ... RETURNING de
      // `completeBooking`. Se chequea DESPUÉS a propósito — si dispara, el
      // throw hace rollback de TODA la tx (incluida la completación de
      // arriba), así que no queda nada persistido a medias.
      if (completed.type === 'block' || completed.type === 'tournament') {
        throw new BookingValidationError('No se puede cobrar un bloqueo ni una hora de torneo.')
      }

      // 2. Validate total charges don't exceed pending amount
      if (charges.length > 0) {
        // Hallazgo C (TOCTOU, ENS-3 real, mismo patrón que addBookingChargeAction
        // más arriba en este archivo): la lectura de charges tiene que ocurrir
        // DESPUÉS de lockear la fila. completeBooking() de arriba ya lo hace
        // implícitamente (su UPDATE ... WHERE status='confirmed' toma el row
        // lock y lo mantiene hasta el commit de esta tx) — el FOR UPDATE acá es
        // explícito y redundante a propósito: documenta la dependencia y blinda
        // el código si completeBooking() dejara de hacer ese UPDATE. Mismo
        // orden de locks que addBookingChargeAction: booking FOR UPDATE antes
        // que el advisory lock diario de createCashFlow → assertDayOpen.
        await tx.execute(sql`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`)

        const { chargesTotal } = await getBookingCharges(tenant.id, bookingId, tx)
        const { pending } = summarizeBookingCharges({
          priceSnapshot: completed.priceSnapshot,
          depositAmount: completed.depositAmount,
          depositStatus: completed.depositStatus,
          chargesTotal,
          // Recién completado en esta tx: no puede tener un perdido todavía.
          writtenOff: 0,
          settlementId: completed.settlementId,
        })

        // Revisión del PR #326: esta función había quedado afuera de
        // `resolveIdempotentCharges`, y el panel de la grilla usa UNA key para
        // los tres modos. Un adelanto commiteado con la respuesta perdida y,
        // al terminar el turno, "cobrar el resto" con la misma key validaba el
        // monto nuevo, completaba el turno y el ON CONFLICT dejaba la fila del
        // adelanto: éxito en pantalla, caja corta y una deuda falsa. Throw y no
        // return, por el mismo motivo que el resto de este bloque: la
        // completación de arriba tiene que deshacerse.
        const idempotent = await resolveIdempotentCharges(
          tenant.id,
          charges.map((c) => ({
            amount: c.amount,
            method: c.method,
            bookingTeam: c.team,
            bookingPlayerCount: c.players,
          })),
          clientIdempotencyKey,
          tx,
        )
        if (!idempotent.ok) {
          throw new BookingValidationError(idempotent.error)
        }
        const newCharging = idempotent.newChargingCents
        if (newCharging > pending) {
          throw new BookingValidationError(
            `El cobro total (${formatArs(newCharging)}) supera lo pendiente (${formatArs(pending)}).`,
          )
        }

        // 3. Register each charge as a cash_flow
        for (let i = 0; i < charges.length; i++) {
          const charge = charges[i]!
          const description =
            charges.length === 1 ? 'Cobro de turno' : `Cobro de turno (${i + 1}/${charges.length})`

          // Unique idempotency key per charge line (derived from the base key)
          const lineKey = clientIdempotencyKey ? `${clientIdempotencyKey}-${i}` : undefined

          await createCashFlow(
            tenant.id,
            user.staffUserId,
            {
              type: 'income',
              category: 'booking',
              amount: charge.amount,
              method: charge.method,
              description,
              bookingId,
              bookingTeam: charge.team,
              bookingPlayerCount: charge.players,
              clientIdempotencyKey: lineKey,
            },
            tx,
          )
        }
      }

      return completed
    })
  } catch (err) {
    if (err instanceof BookingNotInConfirmedError) {
      return { success: false, error: 'La reserva no está en estado confirmado.' }
    }
    if (err instanceof BookingNotYetEndedError) {
      return {
        success: false,
        error:
          'El turno todavía no terminó. Podés marcarla completada recién después del horario de fin.',
      }
    }
    if (err instanceof BookingValidationError) {
      return { success: false, error: err.message }
    }
    if (err instanceof CashFlowIdempotencyConflictError) {
      return { success: false, error: chargeConflictMessage(err.registeredCents) }
    }
    if (err instanceof ChargeBalanceChangedError) {
      return rejectChangedBalance(err.message)
    }
    throw err
  }

  validateApiOutput(bookingResponseSchema, { data: booking }, 'completeAndChargeBookingAction')
  revalidateBooking(bookingId)
  revalidatePath('/caja/cuentas')
  return { success: true, booking }
}

// ─── editBookingAction ──────────────────────────────────────────────
// D2 (docs/producto/reservas-y-grilla.md):
// editar nombre/teléfono (invitado), duración (evento spontaneous cargado por
// el staff) y precio (nunca por debajo de lo ya cobrado) de un turno
// confirmed, sin pasar por reprogramar.

export type EditBookingActionInput = z.input<typeof editBookingSchema>

/**
 * `requireOperatorStaff`, no `requireAdminStaffAction`: el Encargado también
 * puede corregir un nombre mal escrito o un precio pactado, mismo criterio que
 * el resto de las mutaciones de este archivo (crear, cobrar, reprogramar).
 */
export async function editBookingAction(
  input: EditBookingActionInput,
): Promise<BookingActionResult> {
  const parsed = editBookingSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' }
  }

  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  // El try/catch va FUERA de withTenantContext: atraparlo adentro y devolver un
  // objeto commitearía lo escrito antes del throw (mismo motivo documentado en
  // rescheduleBookingAction/cancelBookingAction de este archivo).
  let booking: BookingRow
  try {
    booking = await withTenantContext(tenant.id, (tx) =>
      editBooking(tenant.id, user.staffUserId, parsed.data, tx),
    )
  } catch (err) {
    if (err instanceof BookingNotEditableError) {
      return {
        success: false,
        error:
          err.reason === 'not_a_player_booking'
            ? 'Los bloqueos y las horas de torneo se gestionan desde su propia pantalla.'
            : err.reason === 'terminal_status'
              ? 'Solo se pueden editar reservas confirmadas.'
              : 'La reserva no existe.',
      }
    }
    if (err instanceof BookingPriceBelowPaidError) {
      return { success: false, error: 'Ese precio es menor a lo que ya se cobró de este turno.' }
    }
    if (err instanceof SlotTakenError) {
      return { success: false, error: 'Esa duración choca con otro turno en esa cancha.' }
    }
    // Revisión roja: `editBooking` lockea la cancha del turno con
    // `lockCourtOrThrow` (mismo orden de locks que reschedule), que tira este
    // error si la cancha quedó `offline` — sin esta rama, editar un turno de
    // una cancha desactivada volaba como 500 en vez de un mensaje de dominio
    // (mismo patrón que createBookingAction/rescheduleBookingAction).
    if (err instanceof CourtOfflineError) {
      return { success: false, error: 'La cancha no está disponible.' }
    }
    if (err instanceof BookingValidationError) {
      return { success: false, error: err.message }
    }
    throw err
  }

  validateApiOutput(bookingResponseSchema, { data: booking }, 'editBookingAction')
  revalidateBooking(parsed.data.bookingId)
  return { success: true, booking }
}

export type CreateMultiDateEventResult =
  | { success: true; bookings: BookingRow[]; settlementId: string | null }
  | { success: false; error: string }

export async function createMultiDateEventAction(
  data: unknown,
): Promise<CreateMultiDateEventResult> {
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const parsed = createMultiDateEventSchema.safeParse(data)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }

  try {
    const outcome = await withTenantContext(tenant.id, (tx) =>
      createMultiDateEventBookings(
        tenant.id,
        { ...parsed.data, staffUserId: user.staffUserId },
        tx,
      ),
    )
    revalidateAfterBatchSettlement(outcome.bookings.map((b) => b.id))
    return {
      success: true,
      bookings: outcome.bookings,
      settlementId: outcome.settlementId,
    }
  } catch (err) {
    // Como en "Marcar como saldado": un conflicto dice que la pantalla quedó vieja.
    if (err instanceof SettlementConflictError || err instanceof CashFlowIdempotencyConflictError)
      revalidateAfterBatchSettlement([])
    if (err instanceof CashFlowIdempotencyConflictError) return rejectChargeConflict(err)
    if (err instanceof MultiDateSlotConflictError) {
      return {
        success: false,
        error: `Estas fechas ya tienen un turno ocupado: ${err.conflictDates.join(', ')}.`,
      }
    }
    if (err instanceof SlotTakenError) {
      return { success: false, error: 'Una de las fechas elegidas acaba de ocuparse.' }
    }
    if (err instanceof CourtOfflineError) {
      return { success: false, error: 'La cancha no está disponible.' }
    }
    if (err instanceof PriceUnavailableError) {
      return { success: false, error: 'No hay precio configurado para este horario.' }
    }
    if (
      err instanceof BookingValidationError ||
      err instanceof SettlementValidationError ||
      err instanceof SettlementConflictError
    ) {
      return { success: false, error: err.message }
    }
    if (err instanceof BookingDateOutOfRangeError) {
      return {
        success: false,
        error:
          err.reason === 'after_period_end'
            ? paidPeriodErrorMessage(err.cutoff)
            : err.reason === 'past_slot'
              ? 'Una de las fechas elegidas ya pasó. Sacala para seguir.'
              : 'Alguna de las fechas elegidas no se puede reservar.',
      }
    }
    throw err
  }
}

export async function settleBookingsBatchAction(input: unknown): Promise<SettlementActionResult> {
  const parsed = settleBookingsBatchSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  try {
    const outcome = await withTenantContext(tenant.id, (tx) =>
      settleBookingsBatch(tenant.id, user.staffUserId, parsed.data, tx),
    )
    revalidateAfterBatchSettlement(parsed.data.bookingIds)
    return {
      success: true,
      settlement: outcome.settlement,
      coveredBookingIds: outcome.coveredBookingIds,
    }
  } catch (err) {
    // Un conflicto dice que la pantalla quedó vieja (el caso típico: la respuesta
    // del primer intento se perdió y ya estaba saldado): se la refresca igual.
    if (err instanceof SettlementConflictError || err instanceof CashFlowIdempotencyConflictError)
      revalidateAfterBatchSettlement(parsed.data.bookingIds)
    // Va antes del conflicto genérico (lo extiende): además del texto lleva el saldo de ahora.
    if (err instanceof SettlementBalanceChangedError) {
      return {
        success: false,
        error: err.message,
        changedBalance: { pendingCents: err.pendingCents, paidCents: err.paidCents },
      }
    }
    if (err instanceof SettlementValidationError || err instanceof SettlementConflictError) {
      return { success: false, error: err.message }
    }
    return rejectChargeConflict(err)
  }
}

function revalidateAfterBatchSettlement(bookingIds: readonly string[]): void {
  revalidatePath('/grilla')
  revalidatePath('/dashboard')
  revalidatePath('/reservas')
  if (bookingIds.length === 1) revalidatePath(`/reservas/${bookingIds[0]}`)
  revalidatePath('/caja')
  revalidatePath('/caja/cuentas')
  revalidatePath('/analiticas')
}

/** Qué se va a deshacer: lo pide la confirmación de "Deshacer saldado" al abrirse. */
export async function getSettlementVoidScopeAction(
  input: unknown,
): Promise<SettlementVoidScopeResult> {
  const parsed = voidSettlementSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: 'Datos inválidos.' }
  }
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { tenant } = auth

  try {
    const scope = await withTenantContext(tenant.id, (tx) =>
      getSettlementVoidScope(tenant.id, parsed.data.settlementId, tx),
    )
    return { success: true, scope }
  } catch (err) {
    if (
      err instanceof SettlementNotFoundError ||
      err instanceof SettlementValidationError ||
      err instanceof SettlementConflictError
    ) {
      return { success: false, error: err.message }
    }
    throw err
  }
}

export async function voidSettlementAction(input: unknown): Promise<ActionResult> {
  const parsed = voidSettlementSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: 'Datos inválidos.' }
  }
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  try {
    await withTenantContext(tenant.id, (tx) =>
      voidSettlement(tenant.id, parsed.data.settlementId, user.staffUserId, tx),
    )
    revalidatePath('/grilla')
    revalidatePath('/dashboard')
    revalidatePath('/reservas')
    revalidatePath('/abonados')
    revalidatePath('/caja/cuentas')
    return { success: true }
  } catch (err) {
    if (
      err instanceof SettlementNotFoundError ||
      err instanceof SettlementValidationError ||
      err instanceof SettlementConflictError
    ) {
      return { success: false, error: err.message }
    }
    throw err
  }
}

// ── Caja Rápida: historial de pagos del turno y anular uno (migr. 125) ─────────

export type ListBookingChargesResult = ActionResult<{ charges: BookingChargeEntry[] }>

/** La noche operativa de caja en curso: la ventana en la que se puede anular un pago. */
function currentCajaNight(tenant: {
  openingHours: Parameters<typeof nightCutoffMins>[0]
  closesNextDay: boolean
}): VoidWindow {
  const cutoff = nightCutoffMins(tenant.openingHours, tenant.closesNextDay)
  return operatingDayRangeUtc(operatingDateOf(new Date(), cutoff), cutoff)
}

/**
 * Los pagos de mostrador del turno que siguen vivos (sin los anulados ni la seña,
 * que el modal arma desde el turno). Se pide al abrir el cobro y después de cada
 * cobro o anulación: la grilla no trae cobros por turno a propósito, y "Falta
 * cobrar" sigue saliendo del saldo del turno, nunca de esta lista.
 */
export async function listBookingChargesAction(input: {
  bookingId: string
}): Promise<ListBookingChargesResult> {
  const parsed = z.object({ bookingId: uuid }).safeParse(input)
  if (!parsed.success) return { success: false, error: 'Datos inválidos.' }
  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return { success: false, error: auth.error }
  const { tenant } = auth
  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const { bookingId } = parsed.data
  const night = currentCajaNight(tenant)
  return withTenantContext(tenant.id, async (tx) => {
    const rows = (await tx.execute(sql`
      SELECT id, status, settlement_id AS "settlementId"
      FROM bookings WHERE id = ${bookingId} AND tenant_id = ${tenant.id}
    `)) as unknown as Array<{ id: string; status: string; settlementId: string | null }>
    const booking = rows[0]
    if (!booking) return { success: false as const, error: 'La reserva no existe.' }
    const { charges } = await getBookingCharges(tenant.id, bookingId, tx)
    const state = {
      ...booking,
      writtenOff: await hasWriteOff(tenant.id, bookingId, tx),
      autoCredited: await hasAutoCredit(tenant.id, bookingId, tx),
    }
    return {
      success: true as const,
      charges: charges.map((c) => ({
        id: c.id,
        amount: c.amount,
        method: c.method as BookingChargeEntry['method'],
        team: c.bookingTeam ?? null,
        players: c.bookingPlayerCount ?? null,
        occurredAt: new Date(c.occurredAt).toISOString(),
        voidable:
          chargeVoidBlock(
            {
              type: 'income',
              category: 'booking',
              description: c.description,
              reversesCashFlowId: null,
              settlementId: null,
              occurredAt: new Date(c.occurredAt),
              bookingId,
            },
            state,
            night,
          ) === null,
      })),
    }
  })
}

export type VoidBookingChargeResult = ActionResult<{ amount: number }>

/**
 * Anula UN pago del turno (la × de la Caja Rápida). Asiento en contra, nunca un
 * borrado; solo pagos de esta noche; dueño y encargado (decisión del dueño,
 * 2026-12-04). Idempotente por el propio pago: un segundo toque responde éxito.
 */
export async function voidBookingChargeAction(input: {
  bookingId: string
  cashFlowId: string
}): Promise<VoidBookingChargeResult> {
  const parsed = z.object({ bookingId: uuid, cashFlowId: uuid }).safeParse(input)
  if (!parsed.success) return { success: false, error: 'Datos inválidos.' }
  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth
  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const { bookingId, cashFlowId } = parsed.data
  const night = currentCajaNight(tenant)
  // El error de dominio ESCAPA de withTenantContext (rollback) y se traduce afuera.
  try {
    const { amount } = await withTenantContext(tenant.id, (tx) =>
      voidBookingCharge(tenant.id, user.staffUserId, { bookingId, cashFlowId, night }, tx),
    )
    revalidateBooking(bookingId)
    revalidatePath('/caja/cuentas')
    return { success: true, amount }
  } catch (err) {
    if (err instanceof BookingValidationError) return { success: false, error: err.message }
    throw err
  }
}
