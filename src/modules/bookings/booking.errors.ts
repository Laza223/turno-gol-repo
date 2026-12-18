import type { BookingStatus, CancellationActor } from './booking.types'

export class CourtOfflineError extends Error {
  constructor(courtId: string) {
    super(`Court ${courtId} is not online`)
    this.name = 'CourtOfflineError'
  }
}

export class SlotTakenError extends Error {
  constructor() {
    super('Slot is already taken')
    this.name = 'SlotTakenError'
  }
}

/** Alta de un evento de varias fechas: alguna de las fechas ya está ocupada. */
export class MultiDateSlotConflictError extends SlotTakenError {
  constructor(public readonly conflictDates: string[]) {
    super()
    this.name = 'MultiDateSlotConflictError'
  }
}

export class InvalidTransitionError extends Error {
  constructor(from: string, to: string, reason?: string) {
    super(`Invalid transition: ${from} -> ${to}${reason ? ` (${reason})` : ''}`)
    this.name = 'InvalidTransitionError'
  }
}

/**
 * El rechazo de `rejectIfBalanceChanged` para quien tiene que salir de la tx con un
 * throw. `message` es el texto que lee el staff.
 */
export class ChargeBalanceChangedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ChargeBalanceChangedError'
  }
}

export class BookingNotInConfirmedError extends Error {
  constructor(bookingId: string) {
    super(`Booking ${bookingId} is not in 'confirmed' status`)
    this.name = 'BookingNotInConfirmedError'
  }
}

/**
 * `cancelByPlayer`/`cancelByAdmin` sobre una reserva ya no `confirmed` que no es un
 * replay del mismo actor. Lleva el estado real para decir QUÉ pasó. Subclase a
 * propósito: los `instanceof BookingNotInConfirmedError` del panel siguen valiendo.
 */
export class BookingNotCancelableError extends BookingNotInConfirmedError {
  constructor(
    bookingId: string,
    public readonly status: BookingStatus,
    public readonly canceledBy: CancellationActor | null,
  ) {
    super(bookingId)
    this.name = 'BookingNotCancelableError'
  }
}

export class PriceUnavailableError extends Error {
  constructor() {
    super('Price could not be calculated for this slot')
    this.name = 'PriceUnavailableError'
  }
}

export class BookingValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BookingValidationError'
  }
}

export class PlayerBannedError extends Error {
  constructor(
    public readonly playerId: string,
    public readonly tenantId: string,
    public readonly bannedGlobal: boolean = false,
    public readonly reason?: string,
    public readonly until?: Date | null,
  ) {
    super(`Player ${playerId} is banned in tenant ${tenantId}`)
    this.name = 'PlayerBannedError'
  }
}

/** Invitado del bot bloqueado por cancelaciones tardías reiteradas (ver `guest-late-cancel.ts`). */
export class GuestLateCancelBlockedError extends Error {
  constructor(public readonly until: Date) {
    super(`Guest blocked from booking by late cancellations until ${until.toISOString()}`)
    this.name = 'GuestLateCancelBlockedError'
  }
}

export class BookingNotOwnedByPlayerError extends Error {
  constructor(bookingId: string, playerId: string) {
    super(`Booking ${bookingId} does not belong to player ${playerId}`)
    this.name = 'BookingNotOwnedByPlayerError'
  }
}

export class TenantInactiveError extends Error {
  constructor(
    public readonly tenantId: string,
    public readonly status: string,
  ) {
    super(`Tenant ${tenantId} is '${status}'; cancellation not allowed`)
    this.name = 'TenantInactiveError'
  }
}

// 07-cancelbyplayer-noshow-guard: un turno queda 'confirmed' hasta ~60 min
// después de ends_at (cron auto-complete-bookings, 30 min de tick + 30 min de
// gracia). Sin este guard, un jugador que no se presentó podía cancelar su
// propio turno YA TERMINADO dentro de esa ventana y esquivar el softban de
// no-show (handleNoShow/applyNoShowStrike nunca corre por este camino).
// Mismo criterio temporal que `decideAdminRefund` (bookingEndUtcMs).
export class BookingAlreadyEndedError extends Error {
  constructor(public readonly bookingId: string) {
    super(`Booking ${bookingId} cannot be canceled by the player: it has already ended`)
    this.name = 'BookingAlreadyEndedError'
  }
}

export class BookingNotYetEndedError extends Error {
  constructor(bookingId: string) {
    super(`Booking ${bookingId} cannot be completed: time_end has not yet passed`)
    this.name = 'BookingNotYetEndedError'
  }
}

// RI #5 (fase D4, docs/tecnico/base-de-datos.md): marcar no-show exige que el turno haya TERMINADO
// (ends_at pasado), no solo que haya empezado — con el equipo todavía en
// cancha (hasta 59 min de ventana) el softban/captura de seña era prematuro.
// Reemplaza a la vieja `BookingNotYetStartedError` (condición basada en
// starts_at), alineando el código al spec.
export class NoShowNotYetEndedError extends Error {
  constructor(bookingId: string) {
    super(`Booking ${bookingId} cannot be marked no-show: time_end has not yet passed`)
    this.name = 'NoShowNotYetEndedError'
  }
}

// P5: la corrección completed → no_show sólo se admite dentro de las 24h
// posteriores a la completación (bookings.updated_at). Pasada la ventana, el
// turno queda inmutable y la corrección debe resolverse por otra vía.
export class NoShowCorrectionWindowExpiredError extends Error {
  constructor(public readonly bookingId: string) {
    super(
      `Booking ${bookingId} cannot be corrected to no_show: the 24h window since completion has passed`,
    )
    this.name = 'NoShowCorrectionWindowExpiredError'
  }
}

// RI #1: la reserva que se intenta devolver a 'completed' no está en 'no_show'
// (ya se corrigió, nunca se marcó ausente, o el id no existe).
export class BookingNotInNoShowError extends Error {
  constructor(public readonly bookingId: string) {
    super(`Booking ${bookingId} is not in 'no_show' status`)
    this.name = 'BookingNotInNoShowError'
  }
}

// RI #1: la corrección inversa no_show → completed sólo se admite dentro de las
// 24h posteriores a la marca de ausencia (bookings.updated_at). Pasada la
// ventana el turno queda inmutable (espejo de NoShowCorrectionWindowExpiredError).
export class NoShowRevertWindowExpiredError extends Error {
  constructor(public readonly bookingId: string) {
    super(
      `Booking ${bookingId} cannot be reverted to completed: the 24h window since the no-show has passed`,
    )
    this.name = 'NoShowRevertWindowExpiredError'
  }
}

export class BookingDateOutOfRangeError extends Error {
  constructor(
    /**
     * `after_period_end` (2026-08-20): el complejo está dado de baja y la fecha
     * cae después del período que ya pagó — cuando ese período vence, el sweep
     * lo deja `blocked` y el turno queda sin nadie que pueda atenderlo. Es una
     * condición del COMPLEJO, no de la ventana de anticipación, así que no se
     * mezcla con `advance_exceeded`: el mensaje al admin tiene que decir la
     * fecha de corte, no "excede la anticipación". Ver `paid-period.guard.ts`.
     *
     * `lead_time` (2026-10-17): el turno empieza antes de la anticipación
     * mínima del complejo (`booking_min_advance_hours`). Solo reserva online.
     */
    public readonly reason:
      | 'past_date'
      | 'past_slot'
      | 'advance_exceeded'
      | 'after_period_end'
      | 'lead_time',
    /**
     * Sólo con `after_period_end`: el último día operativo pago ('YYYY-MM-DD'
     * ART). Viaja en el error porque el mensaje útil para el admin es la FECHA
     * de corte, y las actions que lo muestran no la tienen a mano sin repetir
     * la query que el guard ya hizo.
     */
    public readonly cutoff?: string,
  ) {
    super(`Booking date is out of range: ${reason}`)
    this.name = 'BookingDateOutOfRangeError'
  }
}

/**
 * Fase 3: sólo se puede mover un turno que todavía está vivo y que representa
 * la reserva de un cliente.
 *
 * - Estados terminales: el trigger de DB los bloquea igual; este error existe
 *   para dar un mensaje humano antes de llegar ahí.
 * - `tournament` / `block`: no son reservas de un jugador. Una hora de torneo se
 *   libera y se vuelve a tomar con `releaseTournamentSlots`/`reserveTournamentSlots`
 *   (el torneo es dueño de la hora, no un cliente), y un bloqueo de
 *   mantenimiento se borra y se rehace. Moverlos por acá saltearía esa lógica.
 */
export class BookingNotReschedulableError extends Error {
  constructor(
    public readonly bookingId: string,
    /**
     * NOTA: `abonado_session` existió acá hasta el 2026-08-05, cuando el dueño
     * habilitó mover una sesión suelta de abonado. No se reemplazó por otro
     * motivo: ahora se mueve, conservando el `price_snapshot` del contrato
     * (ver `booking.reschedule.ts`, rama `type === 'fixed'`).
     */
    public readonly reason:
      | 'terminal_status'
      | 'not_a_player_booking'
      /**
       * `multi_hour_event`: evento de varias horas cargado por el staff
       * (decisión 2026-09-14). El destino siempre es un turno de 60 min, así
       * que moverlo lo recortaría en silencio conservando el precio total.
       */
      | 'multi_hour_event'
      /**
       * `deposit_pending`: hay una seña esperando pago (link de MercadoPago
       * vivo con un monto ya cotizado al jugador). `deposit_amount` se calculó
       * como % del precio VIEJO y nadie lo recalcula al mover el turno, así
       * que moverlo a una franja más barata dejaría una seña mayor al total.
       */
      | 'deposit_pending'
      /**
       * `price_below_paid`: la franja destino vale MENOS de lo que el cliente
       * ya pagó. Aceptarlo dejaría el turno con saldo negativo silencioso.
       */
      | 'price_below_paid',
  ) {
    super(`Booking ${bookingId} cannot be rescheduled: ${reason}`)
    this.name = 'BookingNotReschedulableError'
  }
}

/**
 * D2 (2026-09-15): editar una reserva desde la grilla — nombre/teléfono,
 * precio y duración. Gate de ELEGIBILIDAD del turno entero (no de un campo
 * puntual): sólo `status='confirmed'`, nunca `block`/`tournament`.
 */
export class BookingNotEditableError extends Error {
  constructor(
    public readonly bookingId: string,
    public readonly reason: 'not_found' | 'terminal_status' | 'not_a_player_booking',
  ) {
    super(`Booking ${bookingId} cannot be edited: ${reason}`)
    this.name = 'BookingNotEditableError'
  }
}

/**
 * D2: el precio nuevo no puede quedar por debajo de lo que el cliente ya pagó
 * (seña contada + cobros de mostrador) — mismo criterio que
 * `BookingNotReschedulableError('price_below_paid')` en booking.reschedule.ts,
 * como error propio porque acá el turno NO se mueve (edit ≠ reschedule).
 */
export class BookingPriceBelowPaidError extends Error {
  constructor(public readonly bookingId: string) {
    super(`Booking ${bookingId} price cannot go below what's already paid`)
    this.name = 'BookingPriceBelowPaidError'
  }
}

/**
 * El turno no se ofrece online aunque esté libre: el portal del complejo está
 * cerrado o sin reservas online, ese día está cerrado (`closed_dates` o día
 * cerrado de `opening_hours`) o la hora cae fuera de su horario. Solo la lanza
 * `createWhatsappBooking`, que además de las reglas del portal revalida lo que
 * la grilla pública ya filtra. Subclase de `BookingValidationError` a propósito:
 * quien no la conozca la trata como "turno no disponible".
 */
export class BookingNotOfferedError extends BookingValidationError {
  constructor(
    public readonly reason: 'portal_closed' | 'online_disabled' | 'closed_day' | 'outside_hours',
  ) {
    super(`Slot is not offered online: ${reason}`)
    this.name = 'BookingNotOfferedError'
  }
}

/**
 * Topes por CHAT de WhatsApp (no por teléfono, que el staff puede editar):
 * `holds` = demasiados `pending_payment` vivos, `unpaid_confirmed` = demasiadas
 * reservas futuras confirmadas sin seña. Los límites viven en `shared/constants`.
 */
export class TooManyWhatsappBookingsError extends Error {
  constructor(
    public readonly chatId: string,
    public readonly tenantId: string,
    public readonly reason: 'holds' | 'unpaid_confirmed',
    public readonly activeCount: number,
  ) {
    super(
      `WhatsApp chat ${chatId} already has ${activeCount} bookings (${reason}) in tenant ${tenantId}`,
    )
    this.name = 'TooManyWhatsappBookingsError'
  }
}

// INV-ABUSE-001: tope duro de holds (pending_payment) simultáneos sin pagar
// por jugador+tenant — defensa de Denial-of-Inventory del portal público.
export class TooManyActiveHoldsError extends Error {
  constructor(
    public readonly playerId: string,
    public readonly tenantId: string,
    public readonly activeCount: number,
  ) {
    super(
      `Player ${playerId} already has ${activeCount} active pending_payment holds in tenant ${tenantId}`,
    )
    this.name = 'TooManyActiveHoldsError'
  }
}

// El complejo está en `trial_expired`: no recibe reservas online nuevas
// (docs/producto/plan-y-suscripcion.md).
export class OnlineBookingNotAvailableError extends Error {
  constructor(public readonly tenantId: string) {
    super(`Tenant ${tenantId} does not take online bookings (plan not active)`)
    this.name = 'OnlineBookingNotAvailableError'
  }
}

export type WhatsappRescheduleBlockReason =
  | 'not_found'
  | 'deposit_pending'
  | 'deposit_paid'
  | 'not_supported'
  | 'already_started'
  | 'too_close'
  | 'reschedule_limit'
  | 'same_slot'

export class WhatsappRescheduleBlockedError extends Error {
  constructor(
    public readonly bookingId: string | null,
    public readonly reason: WhatsappRescheduleBlockReason,
    public readonly hoursRequired?: number,
  ) {
    super(`WhatsApp booking ${bookingId ?? '(none)'} cannot be rescheduled: ${reason}`)
    this.name = 'WhatsappRescheduleBlockedError'
  }
}
