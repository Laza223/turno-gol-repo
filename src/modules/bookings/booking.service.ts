import { and, eq, inArray, sql } from 'drizzle-orm'
import { assertOnlineBookingOpen } from './online-booking-gate'
import { bookings, courts, tenants } from '@/shared/db/schema'
import { checkPlayerBanned } from '@/modules/bans/ban.service'
import type { DbTx } from '@/shared/db/client'
import { insertAuditLog } from '@/shared/db/audit'
import { invalidateAvailSearch } from '@/shared/cache/slots-cache'
import { ensurePTR, playerBelongsToTenant } from '@/modules/relationships/ptr.service'
import { calculatePrice } from '@/modules/courts/court.service'
import { priceForRange, priceForSlot } from '@/lib/booking/pricing'
import type { CourtPricingData } from '@/modules/courts/court.types'
import type { OpeningHours, TenantSettings } from '@/modules/tenants/tenant.types'
import {
  enqueueNotification,
  enqueueTenantOwnerNotification,
} from '@/modules/notifications/notification.service'
import { assertWithinPaidPeriod } from './paid-period.guard'
import {
  BookingDateOutOfRangeError,
  BookingNotInConfirmedError,
  BookingNotInNoShowError,
  BookingNotYetEndedError,
  BookingValidationError,
  CourtOfflineError,
  MultiDateSlotConflictError,
  NoShowCorrectionWindowExpiredError,
  NoShowNotYetEndedError,
  NoShowRevertWindowExpiredError,
  PlayerBannedError,
  PriceUnavailableError,
  SlotTakenError,
  TooManyActiveHoldsError,
} from './booking.errors'
import { assertSlotDuration, assertWholeHours, slotDurationMins } from './booking-duration'
import { addDays, artTodayStr } from '@/shared/dates/art'
import { MAX_ACTIVE_HOLDS_PER_PLAYER, SLOT_DURATION_MINUTES } from '@/shared/constants'
import {
  effectiveCloseMins,
  endLabelFromMins,
  normalizeRangeToOpenDay,
} from '@/shared/time/operating-day'
import { formatArtDate } from '@/shared/time/art-date'
import { isPhysicallyNextDay, physicalRange } from '@/shared/time/physical-range'
import { isValidCalendarDate } from '@/shared/validation/calendar-date'
import { rawRowToBookingRow, rowToBookingRow, type BookingRawRow } from './booking.mappers'
import { depositCashFlowDescription } from './booking.charges'
import { findAbonadoBookingOverlaps } from './booking.overlap'
import {
  lockBookingSettlementVoided,
  resolveCajaReplay,
  settleBookingsBatch,
} from '@/modules/settlements/settlement.service'
import { SettlementConflictError } from '@/modules/settlements/settlement.errors'
import type { SettlementChargeLine } from '@/modules/settlements/settlement.types'
import { chargeConflictMessage, createCashFlow } from '@/modules/cashflow/cashflow.service'
import { captureMessage } from '@/lib/sentry'
import { calcDepositCents } from './deposit'
import { assertTransition } from './booking.state-machine'
import { transitionFromPendingPayment } from './booking.concurrency'
import { scheduleBookingExpiry } from '@/shared/jobs/schedule-expiry'
import type {
  AvailableSlot,
  BookingRow,
  BookingStatus,
  CreateDayBlocksInput,
  CreateManualBookingInput,
  CreateOnlineBookingInput,
  PaymentMethodValue,
  TransitionResult,
} from './booking.types'
import { track, withSpan } from '@/shared/observability'

const PG_EXCLUSION_VIOLATION = '23P01'

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

function timeToMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

function minsToTime(mins: number): string {
  const h = Math.floor(mins / 60) % 24
  const m = mins % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

// Build a Date that, when converted to ART (UTC-3), lands at the given local clock time.
export function artDateAt(dateStr: string, hhmm: string): Date {
  const [y, mo, d] = dateStr.split('-').map(Number)
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(Date.UTC(y!, (mo ?? 1) - 1, d ?? 1, (h ?? 0) + 3, m ?? 0))
}

// Duración del turno: lógica pura en `booking-duration.ts` (la usa también la
// demo en memoria). Se re-exporta para no cambiar los imports existentes.
export { assertSlotDuration, assertWholeHours, slotDurationMins }

/**
 * Día operativo: ¿este slot ocurre FÍSICAMENTE el día calendario siguiente?
 * Un turno de madrugada (timeStart < apertura) en un complejo con
 * closes_next_day pertenece a HOY operativo (bookings.date) pero sucede mañana,
 * así que su hora de pared ya pasó hoy sin estar vencido. Lee las horas del
 * tenant (global, sin RLS) para decidirlo.
 */
export async function slotIsPhysicallyNextDay(
  tenantId: string,
  dateStr: string,
  timeStart: string,
  tx: DbTx,
): Promise<boolean> {
  const rows = await tx
    .select({
      openingHours: tenants.openingHours,
      closesNextDay: tenants.closesNextDay,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1)
  const tenant = rows[0]
  if (!tenant || !tenant.closesNextDay) return false
  const [y, mo, d] = dateStr.split('-').map(Number)
  const dayKey = DAY_KEYS[new Date(Date.UTC(y!, (mo ?? 1) - 1, d ?? 1)).getUTCDay()]!
  const dayHours = (tenant.openingHours as OpeningHours)[dayKey as keyof OpeningHours]
  return isPhysicallyNextDay(timeStart, dayHours?.open ?? '08:00')
}

// Misma forma naive que la que rompió en cashflow (hallazgo #2, campaña de
// mutación): mira `err.code` en el nivel superior, no en `cause`. Sobrevive
// SOLO porque el INSERT que la dispara (abajo, `checkOverlapOrThrow` /
// `insertBookingRow`) va por `tx.execute(sql\`...\`)` crudo, no por el query
// builder de Drizzle — y postgres-js no envuelve el error, Drizzle 0.45 sí.
// Si algún día ese INSERT se pasa a `.insert(bookings).values()`, esta
// función deja de reconocer el 23P01 igual que le pasó a cashflow. Unificar
// con `@/shared/db/pg-errors` (que sí camina `cause`) queda para cuando eso
// pase — no antes, por mantener el fix de cashflow acotado a lo que rompió.
export function isExclusionViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: string }).code === PG_EXCLUSION_VIOLATION
  )
}

export async function lockCourtOrThrow(
  courtId: string,
  tx: DbTx,
): Promise<{ id: string; tenantId: string; pricing: CourtPricingData; name: string }> {
  // SELECT FOR UPDATE serializes concurrent INSERTs targeting this court.
  const result = await tx.execute(sql`
    SELECT id, tenant_id AS "tenantId", pricing, status, name
    FROM courts
    WHERE id = ${courtId}
    FOR UPDATE
  `)
  const row = (
    result as unknown as Array<{
      id: string
      tenantId: string
      pricing: CourtPricingData
      status: string
      name: string
    }>
  )[0]
  if (!row || row.status !== 'online') {
    throw new CourtOfflineError(courtId)
  }
  return { id: row.id, tenantId: row.tenantId, pricing: row.pricing, name: row.name }
}

export async function checkOverlapOrThrow(
  courtId: string,
  startsAt: Date,
  endsAt: Date,
  tx: DbTx,
): Promise<void> {
  const result = await tx.execute(sql`
    SELECT 1
    FROM bookings
    WHERE court_id = ${courtId}
      AND status IN ('pending_payment', 'confirmed')
      AND tstzrange(starts_at, ends_at) && tstzrange(${startsAt.toISOString()}, ${endsAt.toISOString()})
    LIMIT 1
  `)
  if ((result as unknown as unknown[]).length > 0) {
    throw new SlotTakenError()
  }
}

/**
 * La carga del staff (turno, evento o bloqueo) acepta uno en curso, pero no uno que ya terminó.
 * Sobre el instante físico, así la madrugada del día operativo no se da por vencida antes de tiempo.
 */
function assertNotEnded(endsAt: Date): void {
  if (endsAt.getTime() <= Date.now()) throw new BookingDateOutOfRangeError('past_slot')
}

// ─── createDayBlocks ("Bloquear todo el día", 2026-12-06) ─────────────
/**
 * Un bloqueo por tramo, todos dentro de la MISMA transacción del llamador: cada uno pasa por
 * `createManualBooking` (cancha online, período pago, solapamiento), así que si un tramo choca
 * con algo que entró mientras el modal estaba abierto, el throw deshace los anteriores y no queda
 * un día bloqueado a medias. Nunca carga plata (es `type: 'block'`).
 */
export async function createDayBlocks(
  tenantId: string,
  input: CreateDayBlocksInput,
  tx: DbTx,
): Promise<BookingRow[]> {
  const created: BookingRow[] = []
  for (const run of input.runs) {
    created.push(
      await createManualBooking(
        tenantId,
        {
          courtId: input.courtId,
          date: input.date,
          timeStart: run.timeStart,
          timeEnd: run.timeEnd,
          type: 'block',
          staffUserId: input.staffUserId,
          guestName: input.reason,
        },
        tx,
      ),
    )
  }
  return created
}

// ─── createManualBooking (Flujo 3) ──────────────────────────────────
export async function createManualBooking(
  tenantId: string,
  input: CreateManualBookingInput,
  tx: DbTx,
): Promise<BookingRow> {
  // Tarea #6 → rediseño 2026-09-14: la carga manual no-`block` admite N horas
  // ENTERAS (mínimo 60, múltiplo de 60), no sólo 60 fijo. Los `block`
  // (mantenimiento) pueden abarcar varias horas sin esa restricción tampoco.
  if (input.type !== 'block') {
    assertWholeHours(input.timeStart, input.timeEnd)
  }

  // H-1 de la auditoría de aislamiento del 2026-09-05: el `player_id` llega del
  // cliente y la policy de alta sobre `bookings` sólo mira `tenant_id`, así que
  // sin esto un complejo cargaba una reserva a nombre de un jugador ajeno y,
  // marcándola ausente, se fabricaba la relación que le destraba leerle nombre,
  // correo y teléfono. El buscador del panel sólo ofrece jugadores con relación
  // previa, así que exigirla acá no cierra ningún flujo legítimo.
  if (input.playerId && !(await playerBelongsToTenant(tenantId, input.playerId, tx))) {
    throw new BookingValidationError('El jugador no es cliente de este complejo.')
  }

  // La carga manual NUNCA tuvo ventana de anticipación (el admin carga el turno
  // cuando quiere, a diferencia del portal) — este es el único tope que se le
  // pone, y solo aplica si el complejo está dado de baja.
  await assertWithinPaidPeriod(tenantId, [input.date], tx)

  const court = await lockCourtOrThrow(input.courtId, tx)
  if (court.tenantId !== tenantId) {
    throw new CourtOfflineError(input.courtId)
  }

  let priceSnapshot: number
  if (input.priceOverride !== undefined) {
    priceSnapshot = input.priceOverride
  } else if (input.type === 'block') {
    priceSnapshot = 0
  } else if (slotDurationMins(input.timeStart, input.timeEnd) === SLOT_DURATION_MINUTES) {
    // Turno de 60 min: comportamiento EXACTO de siempre, sin tocar.
    const calc = calculatePrice(court.pricing, artDateAt(input.date, input.timeStart))
    if (calc === null) throw new PriceUnavailableError()
    priceSnapshot = calc
  } else {
    // Evento de N horas (rediseño 2026-09-14): precio = suma de la tarifa de
    // cada hora del rango, misma franja horaria que usa la grilla.
    const calc = priceForRange(court.pricing, input.date, input.timeStart, input.timeEnd)
    if (calc === null) throw new PriceUnavailableError()
    priceSnapshot = calc
  }

  const physicallyNextDay = await slotIsPhysicallyNextDay(tenantId, input.date, input.timeStart, tx)
  const { startsAt, endsAt } = physicalRange({
    date: input.date,
    timeStart: input.timeStart,
    timeEnd: input.timeEnd,
    physicallyNextDay,
  })
  assertNotEnded(endsAt)

  await checkOverlapOrThrow(input.courtId, startsAt, endsAt, tx)

  // "Ya estaba saldado": el turno nace cubierto y sin seña ni movimiento en Caja.
  const markAlreadySettled = input.markAlreadySettled === true && input.type !== 'block'
  const depositAmount = markAlreadySettled ? 0 : (input.depositAmount ?? 0)
  const depositStatus = markAlreadySettled
    ? 'not_required'
    : (input.depositStatus ?? 'not_required')
  // La seña que el staff ya cobró en el mostrador tiene que entrar a Caja.
  // `depositIsCounted` es EL MISMO predicado que `summarizeBookingCharges`
  // usa para `depositCounted` (booking.charges.ts): la invariante es
  // "existe fila en cash_flows ⟺ el resumen del turno cuenta la seña".
  // Con cualquier otro criterio, Caja y el detalle del turno divergen.
  const depositIsCounted = depositStatus === 'paid' || depositStatus === 'captured'
  // Hallazgo #1 (redesign booking modal, 2026-09-14): lo cobrado nunca puede
  // superar el precio del turno. El cliente precarga "Todo" con el total DE
  // ESE MOMENTO pero deja bajar el precio después con "Cambiar" — sin este
  // guard, un `priceOverride` menor llegaba con `depositAmount` viejo y
  // `depositStatus='paid'`, dejando "Queda por cobrar" negativo (Summary lo
  // esconde con Math.max, pero la fila real queda mal).
  if (depositIsCounted && depositAmount > priceSnapshot) {
    throw new BookingValidationError('Lo cobrado no puede superar el precio del turno.')
  }
  // chk_booking_payment_consistency:
  //   * mercadopago + payment_id NOT NULL  (P10 only — manual flow rejects this)
  //   * cash/transfer/other + payment_id NULL
  //   * NULL method + deposit_status='not_required'
  const paymentMethod =
    !markAlreadySettled && input.depositMethod && input.depositMethod !== 'mercadopago'
      ? input.depositMethod
      : null

  try {
    const inserted = await tx
      .insert(bookings)
      .values({
        tenantId,
        courtId: input.courtId,
        playerId: input.playerId ?? null,
        createdByStaff: input.staffUserId,
        date: new Date(`${input.date}T00:00:00Z`),
        timeStart: input.timeStart,
        timeEnd: input.timeEnd,
        startsAt,
        endsAt,
        type: input.type,
        status: 'confirmed',
        priceSnapshot,
        depositAmount,
        depositStatus,
        paymentMethod,
        guestName: input.playerId ? null : (input.guestName ?? null),
        guestPhone: input.playerId ? null : (input.guestPhone ?? null),
        notesPlayer: input.notesPlayer ?? null,
      })
      .returning()

    let created = rowToBookingRow(inserted[0]!)

    if (markAlreadySettled) {
      const outcome = await settleBookingsBatch(
        tenantId,
        input.staffUserId,
        { bookingIds: [created.id], paymentOrigin: 'already_settled', amount: 0 },
        tx,
      )
      created = { ...created, settlementId: outcome.settlement.id }
    } else if (depositIsCounted && depositAmount > 0 && input.depositMethod) {
      // `depositIsCounted` ya se calculó arriba, junto al guard "lo cobrado no
      // puede superar el precio" — mismo predicado, reusado acá para la fila de
      // Caja.
      await recordManualBookingDepositCashFlow(
        created,
        // `input.depositMethod`, NUNCA `created.paymentMethod`: para
        // 'mercadopago' la columna se persiste NULL (lo exige
        // chk_booking_payment_consistency, ver arriba) y `cash_flows.method` es
        // NOT NULL. Acá vive el único rastro del medio real.
        input.depositMethod,
        input.staffUserId,
        tenantId,
        tx,
      )
    }

    await invalidateAvailSearch(input.date)
    track.booking('booking.manual.create.success', {
      bookingId: created.id,
      tenantId: created.tenantId,
      courtId: created.courtId,
      playerId: created.playerId ?? undefined,
    })
    return created
  } catch (err) {
    if (isExclusionViolation(err)) throw new SlotTakenError()
    throw err
  }
}

export type CreateMultiDateEventInput = {
  courtId: string
  dates: string[]
  timeStart: string
  timeEnd: string
  staffUserId: string
  playerId?: string
  guestName?: string
  guestPhone?: string
  /** Monto total acordado en centavos (undefined = usa suma de tarifa de cancha por fecha). */
  totalAmount?: number
  paymentMode: 'unpaid' | 'caja' | 'already_settled'
  charges?: SettlementChargeLine[]
  clientIdempotencyKey?: string
}

/**
 * El evento ya creado si este pedido cobrado por Caja es un reenvío, o `null` si
 * hay que crearlo. Solo se puede reconocer cuando hubo cobro en Caja (la clave vive
 * en `cash_flows`): un evento "por cobrar" o "ya saldado" no deja la clave en ningún
 * lado sin agregar una columna. La misma clave con otro cobro, otra cancha, otras
 * fechas u otro horario es un conflicto. Un `null` solo vale con la cancha ya
 * bloqueada (ver `resolveCajaReplay`).
 */
async function resolveMultiDateReplay(
  tenantId: string,
  input: CreateMultiDateEventInput,
  dates: readonly string[],
  tx: DbTx,
): Promise<{ bookings: BookingRow[]; settlementId: string } | null> {
  const replay = await resolveCajaReplay(
    tenantId,
    {
      paymentOrigin: input.paymentMode === 'caja' ? 'caja' : 'already_settled',
      clientIdempotencyKey: input.clientIdempotencyKey,
    },
    input.charges ?? [],
    tx,
  )
  if (!replay) return null

  const rows = await tx
    .select()
    .from(bookings)
    .where(and(eq(bookings.tenantId, tenantId), inArray(bookings.id, replay.coveredBookingIds)))
    .orderBy(bookings.startsAt, bookings.id)
  const replayed = rows.map(rowToBookingRow)

  const sameEvent =
    replayed.map((b) => b.date.toISOString().slice(0, 10)).join() === dates.join() &&
    replayed.every(
      (b) =>
        b.courtId === input.courtId &&
        b.timeStart.slice(0, 5) === input.timeStart &&
        b.timeEnd.slice(0, 5) === input.timeEnd,
    )
  if (!sameEvent) {
    throw new SettlementConflictError(chargeConflictMessage(replay.settlement.amount))
  }
  return { bookings: replayed, settlementId: replay.settlement.id }
}

/**
 * Crea un evento / torneo de varias fechas concretas (sin recurrencia semanal) en una sola
 * transacción, permitiendo cobrar todo junto en Caja, marcarlo ya saldado o dejarlo por cobrar.
 */
export async function createMultiDateEventBookings(
  tenantId: string,
  input: CreateMultiDateEventInput,
  tx: DbTx,
): Promise<{ bookings: BookingRow[]; settlementId: string | null }> {
  assertWholeHours(input.timeStart, input.timeEnd)

  const uniqueDates = [...new Set(input.dates)].sort()

  // Reintento después de una respuesta perdida: sin esto chocaba con sus propios
  // turnos (`MultiDateSlotConflictError`). Va antes de validar: lo ya creado se
  // devuelve aunque después la cancha o el período pago hayan cambiado.
  const replay = await resolveMultiDateReplay(tenantId, input, uniqueDates, tx)
  if (replay) return replay

  if (uniqueDates.length === 0 || uniqueDates.length > 15) {
    throw new BookingValidationError('Elegí entre 1 y 15 fechas para el evento.')
  }
  for (const d of uniqueDates) {
    if (!isValidCalendarDate(d)) {
      throw new BookingValidationError(`La fecha ${d} no es válida.`)
    }
  }

  if (input.playerId && !(await playerBelongsToTenant(tenantId, input.playerId, tx))) {
    throw new BookingValidationError('El jugador no es cliente de este complejo.')
  }

  await assertWithinPaidPeriod(tenantId, uniqueDates, tx)
  const court = await lockCourtOrThrow(input.courtId, tx)
  if (court.tenantId !== tenantId) {
    throw new CourtOfflineError(input.courtId)
  }

  // Otra vez con la cancha bloqueada: el reenvío que llegó con el primer pedido
  // todavía sin commitear esperó acá y recién ahora ve su cobro.
  const inFlight = await resolveMultiDateReplay(tenantId, input, uniqueDates, tx)
  if (inFlight) return inFlight

  const perDatePrices: number[] = []
  if (input.totalAmount !== undefined) {
    const base = Math.floor(input.totalAmount / uniqueDates.length)
    const remainder = input.totalAmount - base * uniqueDates.length
    uniqueDates.forEach((_, i) => perDatePrices.push(i === 0 ? base + remainder : base))
  } else {
    for (const d of uniqueDates) {
      const calc = priceForRange(court.pricing, d, input.timeStart, input.timeEnd)
      if (calc === null) throw new PriceUnavailableError()
      perDatePrices.push(calc)
    }
  }

  const candidates = await Promise.all(
    uniqueDates.map(async (dateStr, i) => {
      const physicallyNextDay = await slotIsPhysicallyNextDay(
        tenantId,
        dateStr,
        input.timeStart,
        tx,
      )
      const { startsAt, endsAt } = physicalRange({
        date: dateStr,
        timeStart: input.timeStart,
        timeEnd: input.timeEnd,
        physicallyNextDay,
      })
      return {
        dateStr,
        courtId: input.courtId,
        startsAt,
        endsAt,
        priceSnapshot: perDatePrices[i]!,
      }
    }),
  )

  // Después del reintento de arriba: un evento ya creado se devuelve aunque haya terminado.
  for (const c of candidates) assertNotEnded(c.endsAt)

  const overlapping = await findAbonadoBookingOverlaps(candidates, tx)
  if (overlapping.size > 0) {
    const conflictDates = [...overlapping].map((idx) => candidates[idx]!.dateStr)
    throw new MultiDateSlotConflictError(conflictDates)
  }

  let insertedRows: Array<typeof bookings.$inferSelect>
  try {
    insertedRows = await tx
      .insert(bookings)
      .values(
        candidates.map((c) => ({
          tenantId,
          courtId: input.courtId,
          playerId: input.playerId ?? null,
          createdByStaff: input.staffUserId,
          date: new Date(`${c.dateStr}T00:00:00Z`),
          timeStart: input.timeStart,
          timeEnd: input.timeEnd,
          startsAt: c.startsAt,
          endsAt: c.endsAt,
          type: 'spontaneous' as const,
          status: 'confirmed' as const,
          priceSnapshot: c.priceSnapshot,
          depositAmount: 0,
          depositStatus: 'not_required' as const,
          paymentMethod: null,
          guestName: input.playerId ? null : (input.guestName ?? null),
          guestPhone: input.playerId ? null : (input.guestPhone ?? null),
        })),
      )
      .returning()
  } catch (err) {
    if (isExclusionViolation(err)) throw new SlotTakenError()
    throw err
  }

  let created = insertedRows.map(rowToBookingRow)
  let settlementId: string | null = null

  if (input.paymentMode !== 'unpaid') {
    const totalFromSlots = perDatePrices.reduce((acc, v) => acc + v, 0)
    const amount = input.totalAmount ?? totalFromSlots
    const outcome = await settleBookingsBatch(
      tenantId,
      input.staffUserId,
      {
        bookingIds: created.map((b) => b.id),
        paymentOrigin: input.paymentMode === 'caja' ? 'caja' : 'already_settled',
        amount,
        charges: input.charges,
        clientIdempotencyKey: input.clientIdempotencyKey,
      },
      tx,
    )
    settlementId = outcome.settlement.id
    created = created.map((b) => ({ ...b, settlementId }))
  }

  for (const d of uniqueDates) {
    await invalidateAvailSearch(d)
  }

  return { bookings: created, settlementId }
}

/**
 * Inserta el cash_flow de ingreso por la seña que el staff YA cobró al dar de
 * alta la reserva en el mostrador. Tercer emisor del mismo movimiento, hermano
 * de `recordManualDepositCashFlow` (confirmar una seña pendiente) y
 * `recordDepositCashFlow` (webhook de MP), los dos en payment.service.ts.
 *
 * Se duplica el patrón en vez de compartir código, por las mismas razones que
 * ya documenta `recordManualDepositCashFlow`, más una propia: allá el tipo del
 * método es `ManualDepositMethod`, que excluye 'mercadopago' A PROPÓSITO (esa
 * seña la confirma el webhook). Acá hace falta el `PaymentMethodValue`
 * completo: el staff puede cobrar de mostrador con el QR de MP y anotar la
 * reserva a mano. Unificar obligaría a ensanchar ese tipo y desarmaría el guard
 * que impide que `confirmDepositPaymentAction` acepte 'mercadopago'.
 *
 * OJO — el catch de acá abajo es defensivo, no un cinturón de seguridad
 * contra cualquier error. Una violación de constraint (amount > 0, method NOT
 * NULL) aborta la transacción entera en Postgres: el captureMessage corre
 * igual, pero el COMMIT falla después y la reserva se pierde. Los guards del
 * caller (`depositAmount > 0`, `input.depositMethod` presente) NO son
 * redundancia defensiva: son la única razón por la que "una seña mal formada
 * nunca te hace perder la reserva" es cierto.
 *
 * `occurredAt` queda en "ahora" (default de `createCashFlow`), no en
 * `input.date`: una reserva cargada hoy para el sábado imputa la plata a HOY,
 * que es cuando el staff la cobró de verdad. Contraintuitivo pero correcto —
 * la caja del sábado no puede recibir plata que entró el miércoles.
 */
async function recordManualBookingDepositCashFlow(
  booking: BookingRow,
  method: PaymentMethodValue,
  staffUserId: string,
  tenantId: string,
  tx: DbTx,
): Promise<void> {
  try {
    await createCashFlow(
      tenantId,
      staffUserId,
      {
        type: 'income',
        category: 'booking',
        amount: booking.depositAmount,
        method,
        // El literal EXACTO: `getBookingCharges` y `sumBookingChargesByBooking`
        // excluyen esta fila por match de string para no contar la seña dos
        // veces (una por `depositCounted`, otra por los cobros de mostrador).
        // Cualquier otra descripción infla el "cobrado" del turno y desactiva
        // el "Por cobrar" de la grilla.
        description: depositCashFlowDescription(booking.id),
        bookingId: booking.id,
      },
      tx,
    )
  } catch (err) {
    captureMessage('manual booking deposit cash_flow skipped: unexpected error recording it', {
      level: 'warning',
      extra: {
        bookingId: booking.id,
        tenantId,
        method,
        error: err instanceof Error ? err.message : String(err),
      },
    })
  }
}

// ─── createOnlineBooking (Flujo 2) ──────────────────────────────────
// With deposit: status='pending_payment', deposit_status='pending', payment_method=null
// (migration 009 allows this; P10 sets payment_method='mercadopago' + payment_id).
// Without deposit: status='confirmed', deposit_status='not_required'.
// Always upserts player_tenant_relationships and checks for active bans.
export async function createOnlineBooking(
  tenantId: string,
  input: CreateOnlineBookingInput,
  tx: DbTx,
): Promise<BookingRow> {
  // Span wraps the whole create so it covers every caller (player API route,
  // reserve server action, e2e route) and groups under `booking.create` in
  // Sentry Performance alongside the existing booking breadcrumbs.
  return withSpan('booking.create.online', 'booking.create', () =>
    createOnlineBookingImpl(tenantId, input, tx),
  )
}

/**
 * Ventana de la reserva online: duración de 60 min, fecha/hora no vencida (con la
 * excepción de la madrugada del día operativo), anticipación máxima y período pago.
 * Compartida con `createWhatsappBooking` (booking.whatsapp.ts): el bot reserva con
 * las MISMAS reglas que el portal. Extraída sin cambio de comportamiento.
 */
export async function assertOnlineSlotWindow(
  tenantId: string,
  input: Pick<CreateOnlineBookingInput, 'date' | 'timeStart' | 'timeEnd' | 'maxAdvanceDays'>,
  tx: DbTx,
): Promise<void> {
  // Date window validation (pure, before any DB call).
  if (!isValidCalendarDate(input.date)) {
    throw new BookingDateOutOfRangeError('past_date')
  }
  // Tarea #6: las reservas online son siempre de 60 minutos.
  assertSlotDuration(input.timeStart, input.timeEnd)
  const todayStr = artTodayStr()
  if (input.date < todayStr) {
    // caza-bugs #13: el día operativo de AYER puede seguir físicamente
    // vigente hoy de madrugada si el complejo cierra después de medianoche
    // (closes_next_day) — el slot 01:00 de "ayer operativo" ocurre HOY
    // calendario, todavía en el futuro. Sin esto, todo booking con
    // input.date=ayer se rechazaba como past_date sin importar la hora real.
    const isYesterdayOperating = input.date === addDays(todayStr, -1)
    const physicallyToday =
      isYesterdayOperating &&
      (await slotIsPhysicallyNextDay(tenantId, input.date, input.timeStart, tx))
    if (!physicallyToday) {
      throw new BookingDateOutOfRangeError('past_date')
    }
    // El slot físico cae en el calendario de HOY (no en `input.date`) — comparar
    // la hora de pared contra HOY, no contra el día operativo de ayer.
    const slotStartMs = artDateAt(todayStr, input.timeStart).getTime()
    if (slotStartMs <= Date.now()) {
      throw new BookingDateOutOfRangeError('past_slot')
    }
  } else if (input.date === todayStr) {
    const slotStartMs = artDateAt(input.date, input.timeStart).getTime()
    if (slotStartMs <= Date.now()) {
      // Día operativo: un slot de madrugada del día operativo de hoy ocurre
      // físicamente mañana, así que no está vencido aunque su hora de pared ya
      // pasó. Solo entonces toleramos el slot "pasado".
      const physicallyTomorrow = await slotIsPhysicallyNextDay(
        tenantId,
        input.date,
        input.timeStart,
        tx,
      )
      if (!physicallyTomorrow) {
        throw new BookingDateOutOfRangeError('past_slot')
      }
    }
  }
  if (input.maxAdvanceDays !== undefined && input.date > addDays(todayStr, input.maxAdvanceDays)) {
    throw new BookingDateOutOfRangeError('advance_exceeded')
  }
  // Backstop del recorte que `publicBookingAdvanceDays` ya aplicó del lado del
  // portal: la autoridad sobre "hasta cuándo puede vender este complejo" vive
  // acá, no en el `maxAdvanceDays` que llega por parámetro.
  await assertWithinPaidPeriod(tenantId, [input.date], tx)
}

/**
 * Cancha bloqueada (`FOR UPDATE`) + precio + instante físico del turno + la
 * anticipación mínima del complejo. Compartida con `createWhatsappBooking`.
 * Extraída sin cambio de comportamiento.
 *
 * ORDEN DE LOCKS: el caller toma ANTES su advisory lock de tope (por jugador en
 * el portal, por chat en el bot) y recién después entra acá; el lock de la cancha
 * va siempre último, para que no haya ciclos entre los dos caminos.
 */
export async function lockPricedSlot(
  tenantId: string,
  input: Pick<
    CreateOnlineBookingInput,
    'courtId' | 'date' | 'timeStart' | 'timeEnd' | 'minLeadMinutes'
  >,
  tx: DbTx,
): Promise<{
  court: Awaited<ReturnType<typeof lockCourtOrThrow>>
  priceSnapshot: number
  startsAt: Date
  endsAt: Date
}> {
  const court = await lockCourtOrThrow(input.courtId, tx)
  if (court.tenantId !== tenantId) {
    throw new CourtOfflineError(input.courtId)
  }

  const calc = calculatePrice(court.pricing, artDateAt(input.date, input.timeStart))
  if (calc === null) throw new PriceUnavailableError()
  const priceSnapshot = calc

  const physicallyNextDay = await slotIsPhysicallyNextDay(tenantId, input.date, input.timeStart, tx)
  const { startsAt, endsAt } = physicalRange({
    date: input.date,
    timeStart: input.timeStart,
    timeEnd: input.timeEnd,
    physicallyNextDay,
  })

  // Anticipación mínima del complejo, contra el instante físico: el portal ya
  // oculta esos turnos, esto es el backstop (link viejo, pestaña abierta).
  if (input.minLeadMinutes && startsAt.getTime() - Date.now() < input.minLeadMinutes * 60_000) {
    throw new BookingDateOutOfRangeError('lead_time')
  }

  return { court, priceSnapshot, startsAt, endsAt }
}

/**
 * Lo que sigue a un INSERT online exitoso y es igual para el portal y para el
 * bot: invalidar la caché de disponibilidad, el evento de éxito, el aha moment
 * (primera reserva online del complejo) y el timer de vencimiento si la reserva
 * quedó en hold. Extraída sin cambio de comportamiento, salvo que la invalidación
 * de la caché corre al final y no apenas después del INSERT (la tx todavía no
 * commiteó en ningún caso).
 */
export async function afterOnlineInsert(
  booking: BookingRow,
  ctx: { date: string; onboardingCompletedAt: string | undefined },
  tx: DbTx,
): Promise<void> {
  await invalidateAvailSearch(ctx.date)

  track.booking('booking.online.create.success', {
    bookingId: booking.id,
    tenantId: booking.tenantId,
    courtId: booking.courtId,
    playerId: booking.playerId ?? undefined,
  })

  // El aha moment real (plan de refactor §I): la primera reserva que entra
  // SOLA para este tenant. Mismo predicado que `firstBookingReceived`
  // (dashboard/queries.ts): `type = 'spontaneous' AND created_by_staff IS
  // NULL` — created_by_staff solo no alcanza, los fijos de abonado (worker
  // y alta) también nacen con esa columna en NULL (QA 2026-09-13). El COUNT
  // corre DESPUÉS del insert, adentro de la misma tx, así que ya incluye
  // esta fila — `=== 1` es "esta es la primera", sin una segunda query de
  // "¿existía antes?" separada que pudiera racear contra otra reserva
  // concurrente.
  const onlineCountRows = (await tx.execute(sql`
    SELECT COUNT(*)::int AS count FROM bookings
    WHERE tenant_id = ${booking.tenantId} AND type = 'spontaneous' AND created_by_staff IS NULL
  `)) as unknown as Array<{ count: number }>
  if (onlineCountRows[0]?.count === 1) {
    const completedAt = ctx.onboardingCompletedAt
    const daysSinceOnboarding = completedAt
      ? Math.floor((Date.now() - new Date(completedAt).getTime()) / 86_400_000)
      : null
    track.activation('activation.first_online_booking', {
      tenantId: booking.tenantId,
      daysSinceOnboarding,
    })
  }

  if (booking.status === 'pending_payment') {
    // Hallazgo 1: arm the 6-min expiry timer. Routed through an injectable
    // seam so the test suite never starts a real pg-boss. This send happens
    // inside the still-open tx; a rollback leaves an orphan job that no-ops
    // (race-safe transition) and is also covered by the 5-min sweep.
    await scheduleBookingExpiry(booking.id)
  }
}

async function createOnlineBookingImpl(
  tenantId: string,
  input: CreateOnlineBookingInput,
  tx: DbTx,
): Promise<BookingRow> {
  await assertOnlineSlotWindow(tenantId, input, tx)

  track.booking('booking.online.create.start', {
    tenantId,
    courtId: input.courtId,
    playerId: input.playerId,
  })

  // checkPlayerBanned cubre tanto bans manuales del complejo como el softban
  // automático por ausencias reiteradas (applyNoShowStrike inserta en
  // tenant_player_bans, ver booking.cancellation.ts:handleNoShow).
  const banResult = await checkPlayerBanned(input.playerId, tenantId, tx)
  if (banResult.banned) {
    throw new PlayerBannedError(
      input.playerId,
      tenantId,
      banResult.bannedGlobal,
      banResult.reason,
      banResult.until,
    )
  }

  // Plan no activo (`trial_expired`): no recibe altas online.
  await assertOnlineBookingOpen(tenantId, tx)

  // INV-ABUSE-001: tope duro de holds activos (pending_payment) sin pagar
  // por jugador+tenant. Advisory lock (mismo patrón que
  // autoCompleteOverdueBookings) serializa intentos concurrentes del MISMO
  // jugador+tenant dentro de la tx, cerrando la ventana entre el COUNT y el
  // INSERT — sin esto, dos requests simultáneas podrían colar N+1 holds.
  const holdLockKey = `hold_limit:${tenantId}:${input.playerId}`
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${holdLockKey}))`)
  const activeHoldsRows = (await tx.execute(sql`
    SELECT COUNT(*)::int AS count
    FROM bookings
    WHERE tenant_id = ${tenantId}
      AND player_id = ${input.playerId}
      AND status = 'pending_payment'
  `)) as unknown as Array<{ count: number }>
  const activeHoldsCount = activeHoldsRows[0]?.count ?? 0
  if (activeHoldsCount >= MAX_ACTIVE_HOLDS_PER_PLAYER) {
    track.booking('booking.online.create.too_many_holds', {
      tenantId,
      playerId: input.playerId,
    })
    throw new TooManyActiveHoldsError(input.playerId, tenantId, activeHoldsCount)
  }

  const { court, priceSnapshot, startsAt, endsAt } = await lockPricedSlot(tenantId, input, tx)

  await checkOverlapOrThrow(input.courtId, startsAt, endsAt, tx)

  const withDeposit = input.requiresDeposit && input.depositPercentage > 0
  const depositAmount = withDeposit ? calcDepositCents(priceSnapshot, input.depositPercentage) : 0

  try {
    const inserted = await tx
      .insert(bookings)
      .values({
        tenantId,
        courtId: input.courtId,
        playerId: input.playerId,
        date: new Date(`${input.date}T00:00:00Z`),
        timeStart: input.timeStart,
        timeEnd: input.timeEnd,
        startsAt,
        endsAt,
        type: 'spontaneous',
        status: withDeposit ? 'pending_payment' : 'confirmed',
        priceSnapshot,
        depositAmount,
        depositStatus: withDeposit ? 'pending' : 'not_required',
        paymentMethod: withDeposit ? null : (input.paymentMethod ?? null),
        notesPlayer: input.notesPlayer ?? null,
      })
      .returning()

    const booking = rowToBookingRow(inserted[0]!)
    await ensurePTR(input.playerId, tenantId, tx)

    const playerRows = (await tx.execute(sql`
      SELECT first_name, phone FROM players WHERE id = ${input.playerId} LIMIT 1
    `)) as unknown as Array<{ first_name: string; phone: string | null }>
    const playerFirstName = playerRows[0]?.first_name ?? ''
    const playerPhone = playerRows[0]?.phone ?? undefined

    const tenantRows = (await tx.execute(sql`
      SELECT name, address, settings FROM tenants WHERE id = ${tenantId} LIMIT 1
    `)) as unknown as Array<{ name: string; address: string; settings: TenantSettings }>
    const tenantName = tenantRows[0]?.name ?? ''
    const tenantAddress = tenantRows[0]?.address ?? ''

    // Operativo (`input.date`) para el aviso al admin; el jugador lee el día físico del turno.
    const dateFormatted = input.date.split('-').reverse().join('/')
    const playerDateFormatted = formatArtDate(startsAt)
    const timeStart = input.timeStart.slice(0, 5)
    const timeEnd = input.timeEnd.slice(0, 5)

    if (booking.status === 'confirmed') {
      await enqueueNotification(
        {
          tenantId,
          recipientType: 'player',
          recipientId: input.playerId,
          templateName: 'booking_confirmed',
          content: {
            playerFirstName,
            courtName: court.name,
            date: playerDateFormatted,
            timeStart,
            timeEnd,
            tenantName,
            tenantAddress,
          },
          triggerEvent: 'booking.confirmed',
        },
        tx,
      )
    }

    await enqueueTenantOwnerNotification(
      {
        tenantId,
        templateName: 'admin_new_booking',
        content: {
          courtName: court.name,
          date: dateFormatted,
          timeStart,
          timeEnd,
          playerName: playerFirstName,
          ...(playerPhone ? { playerPhone } : {}),
        },
        triggerEvent: 'booking.admin_new_booking',
      },
      tx,
    )

    await afterOnlineInsert(
      booking,
      { date: input.date, onboardingCompletedAt: tenantRows[0]?.settings?.onboarding_completed_at },
      tx,
    )

    return booking
  } catch (err) {
    if (isExclusionViolation(err)) {
      track.booking('booking.online.create.slot_taken', {
        tenantId,
        courtId: input.courtId,
        playerId: input.playerId,
      })
      throw new SlotTakenError()
    }
    throw err
  }
}

// ─── completeBooking ────────────────────────────────────────────────
export async function completeBooking(
  bookingId: string,
  actor: 'admin' | 'system',
  tx: DbTx,
  staffUserId?: string,
): Promise<BookingRow> {
  assertTransition('confirmed', 'completed', { actor })

  // B1 audit fix: for admin actor, require that time_end has passed in ART.
  // System actor (autoCompleteOverdueBookings cron) has its own grace-window logic
  // and may legitimately complete bookings without passing through here.
  if (actor === 'admin') {
    const check = await tx.execute(sql`
      SELECT b.ends_at > NOW() AS not_yet_ended
      FROM bookings b
      WHERE b.id = ${bookingId}
    `)
    const row = (check as unknown as Array<{ not_yet_ended: boolean }>)[0]
    if (row?.not_yet_ended) {
      throw new BookingNotYetEndedError(bookingId)
    }
  }

  const rows = await tx
    .update(bookings)
    .set({
      status: 'completed',
      completedByStaff: staffUserId ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, 'confirmed')))
    .returning()

  if (rows.length === 0) throw new BookingNotInConfirmedError(bookingId)
  const completed = rowToBookingRow(rows[0]!)
  await invalidateAvailSearch(completed.date)
  return completed
}

/**
 * Reintento de "completar" del mismo staff (respuesta lenta o perdida, doble
 * click). Lockea la fila (FOR UPDATE) antes que `completeBooking`, así dos pedidos
 * concurrentes se serializan acá: el segundo ve `completed` y, si la completó este
 * staff (`completed_by_staff`), recibe la reserva tal cual, sin escribir nada.
 * `null` = no es replay; el caller sigue con `completeBooking`, que valida y tira
 * sus errores de siempre.
 *
 * `revertNoShow` también escribe `completed_by_staff`: si ese mismo staff deshizo
 * un "No vino" y después toca "Completar", recibe éxito. Es aceptado: el turno
 * queda exactamente como lo pidió y no se escribe nada.
 *
 * `chargesAlreadyIn` (solo "completar y cobrar"): si los cobros de ESTE envío ya
 * están registrados y el turno dejó de estar confirmado, también es replay —lo
 * marcaron ausente o lo cerró otro desde entonces—. Con el turno todavía
 * confirmado no: ahí falta completarlo. Se consulta con la fila ya lockeada.
 */
export async function findCompletionReplay(
  bookingId: string,
  staffUserId: string,
  tx: DbTx,
  chargesAlreadyIn?: () => Promise<boolean>,
): Promise<BookingRow | null> {
  const rows = await tx
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1)
    .for('update')
  const row = rows[0]
  if (!row || row.status === 'confirmed') return null
  const completedByMe = row.status === 'completed' && row.completedByStaff === staffUserId
  if (!completedByMe && !(await chargesAlreadyIn?.())) return null
  return rowToBookingRow(row)
}

/**
 * Advisory-lock key for the auto-complete cron. Hashed via `hashtext` into the
 * advisory-lock space.
 */
export const AUTO_COMPLETE_LOCK_KEY = 'auto_complete_bookings'

/**
 * Bulk auto-complete: confirms all bookings whose time_end + 30min has passed.
 * Used by the cron job (Flujo 4D, scenario B). Returns affected rows.
 *
 * Concurrency safety: takes a transaction-scoped advisory lock before the
 * UPDATE so a manual run overlapping the every-30-min schedule can't
 * double-process the same overdue set. The blocking `pg_advisory_xact_lock`
 * is intentional — the
 * job is short, so a second run simply waits and then no-ops on the
 * already-completed rows. The lock auto-releases at tx end.
 */
export async function autoCompleteOverdueBookings(
  tx: DbTx,
  graceMinutes = 30,
): Promise<BookingRow[]> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${AUTO_COMPLETE_LOCK_KEY}))`)

  // B8 — el `RETURNING b.*` estaba casteado a `typeof bookings.$inferSelect`,
  // que es el tipo del QUERY BUILDER: claves camelCase y fechas ya parseadas.
  // El SQL crudo devuelve las claves como las nombra Postgres (snake_case) y
  // las fechas como string, así que `rowToBookingRow` leía `row.tenantId` /
  // `row.timeStart` y recibía `undefined` con TypeScript en verde. No lo notó
  // nadie porque el worker solo usa `.length`.
  //
  // El UPDATE se queda en SQL crudo A PROPÓSITO: `auto-complete-advisory-lock`
  // observa el orden lock→UPDATE sobre `tx.execute`, que es una invariante de
  // concurrencia real. Pasarlo al query builder dejaba ese test ciego, así que
  // lo que se arregla es el tipo, no el camino.
  // Las horas que posee un torneo NO se autocompletan. Un slot de torneo no es
  // un turno que alguien "jugó": es la hora que el torneo tiene tomada, y todo
  // el módulo la busca con `status IN ('confirmed','pending_payment')`
  // (tournament-slots.service.ts: listado, countTournamentBookings, fixture).
  // Cuando el cron las pasaba a `completed`, el panel "Horarios tomados" se
  // vaciaba, el guard de borrado daba 0 y el DELETE moría con el 23503 crudo de
  // la FK que ese guard existe para evitar; además dejaban de bloquear reservas
  // nuevas en `findActiveBookingOverlaps` (doble booking). Tiene que ser
  // preventivo: una vez en `completed`, el trigger de la 070 las vuelve
  // inmutables y no hay vuelta atrás (🔴 QA 2026-08-13).
  const rows = await tx.execute<BookingRawRow>(sql`
    UPDATE bookings b
    SET status = 'completed', updated_at = NOW()
    WHERE b.status = 'confirmed'
      AND b.tournament_id IS NULL
      AND b.ends_at < NOW() - (${graceMinutes} || ' minutes')::interval
    RETURNING b.*
  `)
  return [...rows].map(rawRowToBookingRow)
}

// ─── markNoShow ─────────────────────────────────────────────────────
export async function markNoShow(
  bookingId: string,
  staffUserId: string,
  tx: DbTx,
): Promise<BookingRow> {
  // Dos caminos, ambos sólo para admin:
  //   1. confirmed → no_show: flujo normal (requiere ends_at pasado, RI #5).
  //   2. completed → no_show: corrección de 24h (P5). Un admin revierte un turno
  //      mal completado dentro de las 24h de la completación (bookings.updated_at).
  const check = await tx.execute(sql`
    SELECT
      b.status,
      b.ends_at > NOW() AS not_yet_ended,
      (NOW() - b.updated_at) < INTERVAL '24 hours' AS within_correction_window
    FROM bookings b
    WHERE b.id = ${bookingId}
  `)
  const row = (
    check as unknown as Array<{
      status: BookingStatus
      not_yet_ended: boolean
      within_correction_window: boolean
    }>
  )[0]
  if (!row) throw new BookingNotInConfirmedError(bookingId)

  if (row.status === 'completed') {
    // Corrección de 24h. assertTransition gobierna el actor (sólo admin); la
    // ventana la chequeamos acá y el trigger DB la respalda (defensa en profundidad).
    assertTransition('completed', 'no_show', { actor: 'admin' })
    if (!row.within_correction_window) {
      throw new NoShowCorrectionWindowExpiredError(bookingId)
    }
    const noShow = await applyNoShow(bookingId, 'completed', tx)
    // Un turno ausente no se "pierde": si estaba dado por perdido, el perdido se
    // borra en la MISMA tx. Si después se revierte a jugado, no vuelve (se decide de nuevo).
    const cleared = await tx.execute(sql`
      DELETE FROM booking_write_offs WHERE booking_id = ${bookingId} RETURNING amount
    `)
    const clearedRow = (cleared as unknown as Array<{ amount: number }>)[0]
    if (clearedRow) {
      await insertAuditLog(tx, {
        tenantId: noShow.tenantId,
        actorId: staffUserId,
        actorType: 'staff',
        action: 'booking.write_off_cleared_by_no_show',
        resourceType: 'booking',
        resourceId: bookingId,
        metadata: { amountCents: clearedRow.amount },
      })
    }
    return noShow
  }

  // RI #5 (fase D4, docs/tecnico/base-de-datos.md): exige que el turno haya TERMINADO (ends_at
  // pasado), no solo que haya empezado — un turno en curso todavía puede ver
  // llegar al equipo. Usa el instante físico (starts_at/ends_at, migr.
  // 040/041), no date/time_end reconstruido, por los turnos post-medianoche
  // (closes_next_day). Antes exigía solo time_start pasado (B1 audit),
  // permitiendo marcar no-show con hasta 59 min de turno en curso.
  assertTransition('confirmed', 'no_show', { actor: 'admin' })
  if (row.not_yet_ended) {
    throw new NoShowNotYetEndedError(bookingId)
  }
  return applyNoShow(bookingId, 'confirmed', tx)
}

async function applyNoShow(
  bookingId: string,
  fromStatus: 'confirmed' | 'completed',
  tx: DbTx,
): Promise<BookingRow> {
  // Tarea #5: la seña pagada queda para el complejo cuando hay no-show. Se captura
  // en el MISMO UPDATE que la transición: el trigger enforce_booking_invariants_fn
  // bloquea cualquier UPDATE posterior sobre un booking ya en estado terminal, así
  // que una segunda sentencia para tocar deposit_status fallaría.
  const rows = await tx
    .update(bookings)
    .set({
      status: 'no_show',
      depositStatus: sql`CASE WHEN ${bookings.depositStatus} = 'paid' THEN 'captured'::deposit_status ELSE ${bookings.depositStatus} END`,
      updatedAt: new Date(),
    })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, fromStatus)))
    .returning()

  if (rows.length === 0) throw new BookingNotInConfirmedError(bookingId)
  const noShow = rowToBookingRow(rows[0]!)
  await invalidateAvailSearch(noShow.date)
  return noShow
}

// ─── revertNoShow ───────────────────────────────────────────────────
/**
 * Corrección INVERSA de 24h (RI #1, docs/tecnico/base-de-datos.md): el admin marcó "No vino" por
 * error y devuelve el turno a `completed` dentro de las 24h de la marca
 * (`bookings.updated_at`). Espejo de la rama completed → no_show de
 * `markNoShow`: la state machine gobierna el actor (sólo admin), la ventana se
 * chequea acá y el trigger `enforce_booking_invariants_fn` (migración 060) la
 * respalda a nivel DB.
 *
 * Sólo hace la TRANSICIÓN. Los efectos de negocio (revertir el strike de
 * `player_tenant_relationships`, levantar el softban auto-creado, audit_logs)
 * los orquesta `handleNoShowRevert` (booking.cancellation.ts), igual que
 * `handleNoShow` envuelve a `markNoShow`.
 *
 * La seña capturada al marcar la ausencia (`deposit_status = 'captured'`) NO se
 * revierte ni se reembolsa automáticamente: no hay forma de saber si el
 * complejo ya la cobró/aplicó al turno, y un refund automático movería plata
 * sin decisión humana. Queda manual entre jugador y complejo (la UI lo avisa).
 */
export async function revertNoShow(
  bookingId: string,
  staffUserId: string,
  tx: DbTx,
): Promise<BookingRow> {
  assertTransition('no_show', 'completed', { actor: 'admin' })

  const check = await tx.execute(sql`
    SELECT
      b.status,
      (NOW() - b.updated_at) < INTERVAL '24 hours' AS within_correction_window
    FROM bookings b
    WHERE b.id = ${bookingId}
  `)
  const row = (
    check as unknown as Array<{
      status: BookingStatus
      within_correction_window: boolean
    }>
  )[0]
  if (!row || row.status !== 'no_show') throw new BookingNotInNoShowError(bookingId)
  if (!row.within_correction_window) throw new NoShowRevertWindowExpiredError(bookingId)

  // Si el saldado se anuló mientras estaba ausente, el turno vuelve sin saldar.
  const releaseVoidedSettlement = await lockBookingSettlementVoided(bookingId, tx)

  const rows = await tx
    .update(bookings)
    .set({
      status: 'completed',
      // Migración 047: queda registrado qué staff dejó el turno en 'completed'
      // — acá, quien corrigió la ausencia.
      completedByStaff: staffUserId,
      updatedAt: new Date(),
      ...(releaseVoidedSettlement ? { settlementId: null } : {}),
    })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, 'no_show')))
    .returning()

  if (rows.length === 0) throw new BookingNotInNoShowError(bookingId)
  const completed = rowToBookingRow(rows[0]!)
  await invalidateAvailSearch(completed.date)
  return completed
}

// ─── expirePendingBooking ───────────────────────────────────────────
export async function expirePendingBooking(bookingId: string, tx: DbTx): Promise<TransitionResult> {
  return transitionFromPendingPayment(bookingId, 'expired', tx)
}

// ─── releaseBlockBooking ────────────────────────────────────────────
/**
 * Libera un bloqueo de mantenimiento: DELETE físico, no `canceled_no_refund`.
 * Mismo criterio que `releaseTournamentSlots` (tournament-slots.service.ts):
 * un bloqueo no es una reserva que alguien hizo y canceló — UPDATE dejaría la
 * grilla y el historial llenos de "canceladas" que nadie generó. El rastro
 * queda en `audit_logs`.
 */
export async function releaseBlockBooking(
  tenantId: string,
  bookingId: string,
  staffUserId: string,
  tx: DbTx,
): Promise<{ date: string }> {
  const rows = (await tx.execute(sql`
    DELETE FROM bookings
    WHERE id = ${bookingId}
      AND tenant_id = ${tenantId}
      AND type = 'block'
      AND status IN ('confirmed', 'pending_payment')
    RETURNING id, date::text AS "date"
  `)) as unknown as Array<{ id: string; date: string }>

  if (rows.length === 0) {
    throw new BookingValidationError('El bloqueo ya no existe o no se puede liberar.')
  }

  await insertAuditLog(tx, {
    tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'booking.block_released',
    resourceType: 'booking',
    resourceId: bookingId,
    metadata: { date: rows[0]!.date },
  })

  await invalidateAvailSearch(rows[0]!.date)
  track.booking('booking.block.released', { bookingId, tenantId })
  return { date: rows[0]!.date }
}

// ─── getAvailableSlots ──────────────────────────────────────────────
export type GenerateSlotsInput = {
  pricing: CourtPricingData
  dayKey: (typeof DAY_KEYS)[number]
  openHhmm: string
  closeHhmm: string
  closedDay: boolean
  // Día operativo: cuando true, un cierre post-medianoche (close <= open) corre
  // a la madrugada del día siguiente y genera los slots 00:00, 01:00… al final.
  closesNextDay?: boolean
  occupied: Array<{ timeStartMins: number; timeEndMins: number }>
}

export function generateSlots(p: GenerateSlotsInput): AvailableSlot[] {
  if (p.closedDay) return []
  const closesNextDay = p.closesNextDay ?? false
  const openMins = timeToMins(p.openHhmm)
  const closeMins = effectiveCloseMins(p.openHhmm, p.closeHhmm, closesNextDay)
  // Las reservas post-medianoche se guardan con la hora de pared chica (00:00,
  // 01:00) pero el día operativo en bookings.date; las llevamos al eje continuo
  // (≥1440) para que solapen con los slots de madrugada.
  const occupied = p.occupied.map((b) => {
    const n = normalizeRangeToOpenDay(b.timeStartMins, b.timeEndMins, openMins, closesNextDay)
    return { timeStartMins: n.startMins, timeEndMins: n.endMins }
  })
  // Tarea #6: turnos de 60 min fijos.
  const lastStart = closeMins - SLOT_DURATION_MINUTES

  const slots: AvailableSlot[] = []
  for (let start = openMins; start <= lastStart; start += SLOT_DURATION_MINUTES) {
    const slotEnd = start + SLOT_DURATION_MINUTES
    const overlaps = occupied.some((b) => start < b.timeEndMins && slotEnd > b.timeStartMins)
    const timeStart = minsToTime(start)
    // El slot que termina en la medianoche calendario se etiqueta '24:00'
    // (> '23:00' → pasa chk_time_valid); las madrugadas vuelven a 01:00, 02:00…
    const timeEnd = endLabelFromMins(slotEnd)
    const price = priceForSlot(p.pricing, p.dayKey, timeStart)
    slots.push({
      timeStart,
      timeEnd,
      price,
      available: !overlaps,
    })
  }
  return slots
}

// El lookup de tarifa vive en `@/lib/booking/pricing` (fuente única compartida
// con calculatePrice y con el popover de alta rápida del cliente).

export async function getAvailableSlots(
  tenantId: string,
  courtId: string,
  dateStr: string,
  tx: DbTx,
): Promise<AvailableSlot[]> {
  const courtRows = await tx
    .select({
      id: courts.id,
      tenantId: courts.tenantId,
      pricing: courts.pricing,
      status: courts.status,
    })
    .from(courts)
    .where(eq(courts.id, courtId))
    .limit(1)

  const court = courtRows[0]
  if (!court || court.status !== 'online' || court.tenantId !== tenantId) {
    return []
  }

  const tenantRows = await tx
    .select({
      openingHours: tenants.openingHours,
      closedDates: tenants.closedDates,
      closesNextDay: tenants.closesNextDay,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1)
  const tenant = tenantRows[0]
  if (!tenant) return []

  const [y, mo, d] = dateStr.split('-').map(Number)
  const targetUtc = new Date(Date.UTC(y!, (mo ?? 1) - 1, d ?? 1))
  const dayKey = DAY_KEYS[targetUtc.getUTCDay()]!

  const opening = tenant.openingHours as OpeningHours
  const dayHours = opening[dayKey as keyof OpeningHours]
  const closedDates = (tenant.closedDates ?? []) as string[]
  const closedDay = dayHours?.closed === true || closedDates.includes(dateStr)

  const occupiedRows = await tx
    .select({
      timeStart: bookings.timeStart,
      timeEnd: bookings.timeEnd,
    })
    .from(bookings)
    .where(
      and(
        eq(bookings.courtId, courtId),
        sql`${bookings.date} = ${dateStr}::date`,
        sql`${bookings.status} IN ('pending_payment', 'confirmed')`,
      ),
    )

  const occupied = occupiedRows.map((b) => {
    const endMins = timeToMins(b.timeEnd.slice(0, 5))
    return {
      timeStartMins: timeToMins(b.timeStart.slice(0, 5)),
      timeEndMins: endMins === 0 ? 24 * 60 : endMins,
    }
  })

  return generateSlots({
    pricing: court.pricing as CourtPricingData,
    dayKey,
    openHhmm: dayHours?.open ?? '08:00',
    closeHhmm: dayHours?.close ?? '23:00',
    closedDay,
    closesNextDay: tenant.closesNextDay ?? false,
    occupied,
  })
}

// NOTA (B5, 2026-08-09): acá vivía `getAvailableSlotsCached`, la variante
// read-through de `getAvailableSlots`. Se eliminó junto con el cache por-cancha
// que la sostenía: nunca tuvo un caller. Ver el docstring de
// `src/shared/cache/slots-cache.ts` para por qué la forma del cache no le
// servía a su único consumidor plausible (`getPublicAvailability` resuelve
// todas las canchas en una query y ya cachea en el borde).
