import { and, desc, eq, inArray, or, sql } from 'drizzle-orm'
import { bookings, tenants } from '@/shared/db/schema'
import type { DbTx } from '@/shared/db/client'
import { insertAuditLog, insertSystemAuditLog } from '@/shared/db/audit'
import { prepareRefund } from '@/modules/payments/payment.service'
import { prepareManualRefund } from '@/modules/payments/refund.service'
import { bookingCode } from '@/lib/booking-code'
import type { TenantSettings } from '@/modules/tenants/tenant.types'
import {
  applyLateCancelStrike,
  applyNoShowStrike,
  revertNoShowStrike,
  type LateCancelStrikeResult,
} from '@/modules/relationships/ptr.service'
import { isLateCancel } from './late-cancel'
import { CANCEL_REASON_LABELS, type CancelReason } from '@/shared/cancel-reasons'
import {
  guestLateCancelStatus,
  PHONE_HINT_DIGITS,
  type GuestLateCancelStatus,
} from './guest-late-cancel'
import { markNoShow, revertNoShow } from './booking.service'
import {
  lockAbonadoForCoverage,
  rebalanceAbonadoPackCoverage,
} from '@/modules/settlements/settlement.service'
import { invalidateAvailSearch } from '@/shared/cache/slots-cache'
import { rowToBookingRow } from './booking.mappers'
import { enqueueNotification } from '@/modules/notifications/notification.service'
import { captureMessage } from '@/lib/sentry'
import { DEFAULT_CANCELLATION_HOURS_BEFORE } from '@/shared/constants'
import {
  BookingAlreadyEndedError,
  BookingNotCancelableError,
  BookingNotInConfirmedError,
  BookingNotOwnedByPlayerError,
  TenantInactiveError,
} from './booking.errors'
import type { BookingRow, BookingStatus, CancellationActor, DepositStatus } from './booking.types'
import { track } from '@/shared/observability'
import { formatArtDate } from '@/shared/time/art-date'

// `decideAdminRefund`/`AdminCancellationType` viven en `refund-policy.ts`
// (mismo código, sin cambios de comportamiento) para que se puedan importar
// desde un componente cliente sin arrastrar el resto de este archivo (DB,
// pagos, notificaciones, audit) al bundle del browser. Se reexportan acá para
// que `cancellation-preview.ts` y `reservas/actions.ts` no cambien su import.
import { decideAdminRefund, type AdminCancellationType } from './refund-policy'
export { decideAdminRefund, type AdminCancellationType }

type LockedBooking = {
  id: string
  tenant_id: string
  court_id: string
  player_id: string | null
  abonado_id: string | null
  settlement_id: string | null
  status: BookingStatus
  canceled_by: CancellationActor | null
  deposit_status: string
  deposit_amount: number
  payment_id: string | null
  payment_method: string | null
  date: string // 'YYYY-MM-DD'
  time_start: string // 'HH:MM:SS'
  starts_at: Date
  ends_at: Date
  whatsapp_chat_id: string | null
  guest_phone: string | null
  canceled_late: boolean
}

async function lockBooking(bookingId: string, tx: DbTx): Promise<LockedBooking | undefined> {
  // Orden de locks de la cobertura (ver `lockAbonadoForCoverage`): si el turno es
  // de un abonado, primero el abonado y después el turno. Al revés, cancelar un
  // turno cubierto (lockea el turno y rebalancear pide el abonado) se cruzaba con
  // saldar el período (lockea el abonado y después sus turnos) y se trababan.
  // `abonado_id` no cambia nunca, así que leerlo sin lock es seguro.
  const pre = (await tx.execute(sql`
    SELECT tenant_id, abonado_id FROM bookings WHERE id = ${bookingId}
  `)) as unknown as Array<{ tenant_id: string; abonado_id: string | null }>
  if (pre[0]?.abonado_id) {
    await lockAbonadoForCoverage(pre[0].tenant_id, pre[0].abonado_id, tx)
  }

  const result = await tx.execute(sql`
    SELECT
      id,
      tenant_id,
      court_id,
      player_id,
      abonado_id,
      settlement_id,
      status,
      canceled_by,
      deposit_status,
      deposit_amount,
      payment_id,
      payment_method,
      date::text AS date,
      time_start::text AS time_start,
      starts_at,
      ends_at,
      whatsapp_chat_id,
      guest_phone,
      canceled_late
    FROM bookings
    WHERE id = ${bookingId}
    FOR UPDATE
  `)
  return (result as unknown as LockedBooking[])[0]
}

async function isPackSettlement(
  tenantId: string,
  settlementId: string | null,
  tx: DbTx,
): Promise<boolean> {
  if (!settlementId) return false
  const rows = (await tx.execute(sql`
    SELECT kind FROM booking_settlements
    WHERE id = ${settlementId} AND tenant_id = ${tenantId} AND voided_at IS NULL
    LIMIT 1
  `)) as unknown as Array<{ kind: string }>
  return rows[0]?.kind === 'pack'
}

/**
 * Deja registrada la devolución que el complejo queda debiendo por una seña ya
 * cobrada. Es el ÚNICO efecto de "devolver" del lado de TurnoGol: la plata la
 * mueve el complejo, por el medio que elija, y la marca saldada en
 * `/caja/devoluciones`.
 *
 * Las dos ramas dejan la misma obligación y difieren solo en el `description`
 * de la fila, que no es cosmético:
 *
 * - Seña cobrada por MercadoPago y aprobada de verdad → `prepareRefund`, que
 *   escribe `'Refund of <id del pago original>'`. Ese string es clave de join
 *   del webhook: con él, un `status='refunded'` que llega de MP se reconoce
 *   como una devolución que TurnoGol ya conocía —en vez de disparar la alerta
 *   de reembolso externo— y salda la fila sola. Es el camino más común, porque
 *   lo natural es que el complejo devuelva desde el panel de MercadoPago. Si
 *   `payment_id` quedó en un intento que no salió, se usa el pago aprobado.
 * - Cualquier otro caso —seña en efectivo o transferencia (sin `payment_id`), o
 *   sin ningún pago aprobado— → devolución manual, con un prefijo de
 *   `description` distinto a propósito.
 *
 * Antes de que el reembolso automático se descartara, el segundo caso con
 * `payment_id` tiraba `RefundUnavailableError` y **abortaba la cancelación**
 * cuando el gateway de MercadoPago no estaba disponible. Eso dejó de tener
 * sentido el día que dejamos de llamar a MercadoPago: la obligación de devolver
 * existe igual, y bloquear una cancelación por un servicio que ya no se usa era
 * negarle al jugador algo que no depende de nadie más.
 */
async function registerRefundDue(b: LockedBooking, tx: DbTx): Promise<void> {
  if (b.payment_id && (await isPaymentApproved(b.payment_id, tx))) {
    await prepareRefund(b.payment_id, b.deposit_amount, tx)
    return
  }
  // El primer aviso de MercadoPago se pega a la fila de `payment_id` aunque sea
  // un rechazo: el pago que sí se aprobó queda en otra fila.
  if (b.payment_method === 'mercadopago') {
    const approved = await approvedDeposits(b.id, tx)
    if (approved.length > 0) {
      // Los que ya tienen devolución anotada son pagos repetidos: falta el otro.
      const owed = approved.find((p) => !p.refunded)
      if (owed) await prepareRefund(owed.id, Math.min(owed.amount, b.deposit_amount), tx)
      return
    }
  }
  await prepareManualRefund(
    {
      bookingId: b.id,
      tenantId: b.tenant_id,
      playerId: b.player_id,
      amount: b.deposit_amount,
      paymentMethod: b.payment_method,
    },
    tx,
  )
}

async function approvedDeposits(bookingId: string, tx: DbTx) {
  const rows = await tx.execute(sql`
    SELECT p.id, p.amount,
           EXISTS (
             SELECT 1 FROM payments r
             WHERE r.booking_id = p.booking_id
               AND r.type = 'refund'
               AND r.status IN ('approved', 'pending')
               AND r.description = 'Refund of ' || p.id::text
           ) AS refunded
    FROM payments p
    WHERE p.booking_id = ${bookingId}
      AND p.type = 'deposit'
      AND p.status = 'approved'
      AND p.mp_payment_id IS NOT NULL
    ORDER BY p.created_at
  `)
  return rows as unknown as Array<{ id: string; amount: number; refunded: boolean }>
}

/**
 * Blindaje defensivo (ver `confirmManualDepositPayment`, payment.service.ts):
 * lee el `status` real del payment vinculado, DENTRO de la misma tx que ya
 * lockeó el booking (mismo tipo de query que `lockBooking`, sin FOR UPDATE
 * porque acá solo se lee, nunca se muta esta fila). Distingue "seña MP
 * realmente aprobada, refundeable" de "payment_id apunta a un pago que nunca
 * se aprobó" — con el fix de `confirmManualDepositPayment`, `payment_id`
 * nunca queda seteado en un booking con seña confirmada a mano, así que este
 * caso es cinturón-y-tirantes (datos legacy/corruptos), no el camino
 * principal esperado.
 */
async function isPaymentApproved(paymentId: string, tx: DbTx): Promise<boolean> {
  const rows = await tx.execute(sql`
    SELECT status FROM payments WHERE id = ${paymentId} LIMIT 1
  `)
  const row = (rows as unknown as Array<{ status: string }>)[0]
  return row?.status === 'approved'
}

async function loadSettings(tenantId: string, tx: DbTx): Promise<TenantSettings> {
  const rows = await tx
    .select({ settings: tenants.settings })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1)
  return rows[0]!.settings as TenantSettings
}

async function loadCancelEmailNames(
  tenantId: string,
  courtId: string,
  playerId: string,
  tx: DbTx,
): Promise<CancelEmailNames | undefined> {
  // El contacto del complejo viaja en la misma query: el mail de cancelación
  // decía "contactá directamente al complejo" sin dar ningún canal, y es
  // justo el mail donde el jugador se entera de que le tienen que devolver la
  // seña. Son las mismas columnas que ya se publican en /[slug].
  const rows = await tx.execute(sql`
    SELECT c.name AS court_name, t.name AS tenant_name, p.first_name AS player_first_name,
           t.phone AS tenant_phone, t.whatsapp AS tenant_whatsapp, t.email AS tenant_email
    FROM courts c, tenants t, players p
    WHERE c.id = ${courtId} AND t.id = ${tenantId} AND p.id = ${playerId}
  `)
  const row = (
    rows as unknown as Array<{
      court_name: string
      tenant_name: string
      player_first_name: string
      tenant_phone: string
      tenant_whatsapp: string | null
      tenant_email: string
    }>
  )[0]
  if (!row) return undefined
  return {
    courtName: row.court_name,
    tenantName: row.tenant_name,
    playerFirstName: row.player_first_name,
    tenantPhone: row.tenant_phone,
    tenantWhatsapp: row.tenant_whatsapp,
    tenantEmail: row.tenant_email,
  }
}

type CancelEmailNames = {
  courtName: string
  tenantName: string
  playerFirstName: string
  tenantPhone: string
  tenantWhatsapp: string | null
  tenantEmail: string
}

export type CancellationOutcome = {
  booking: BookingRow
  /**
   * IDs de notificaciones encoladas dentro de esta tx (docs/producto/cancelaciones-y-bans.md Flujo 4:
   * booking_canceled / booking_canceled_by_complex al jugador). El caller
   * debe despacharlas con `dispatchEmail` DESPUÉS de que la tx commitee —
   * mismo patrón que `admin_late_payment` en payment.service.ts.
   */
  notificationIds: string[]
  /** `true`: reintento de una cancelación ya hecha por el mismo actor, no se escribió nada. */
  replayed?: boolean
  /**
   * La cancelación del jugador cayó dentro de la ventana de cancelación tardía
   * (`bookings.canceled_late`). Lo usa el push al admin; no viene en las cancelaciones
   * del staff ni en los replays.
   */
  lateCancel?: boolean
}

/**
 * ¿La última vez que se registró `action` sobre esta reserva la hizo este staff
 * con estos mismos datos? Distingue el reintento de un pedido ya aplicado (la
 * respuesta se perdió o tardó) de otra persona, u otro pedido, que llegó tarde.
 * Se llama con la fila ya lockeada: el audit del primer pedido commiteó en la
 * misma tx que la transición, así que si el estado cambió, la fila está.
 *
 * Bajo impersonación el audit queda a nombre del super admin y no matchea: el
 * reintento recibe el error de estado de siempre, que es lo que pasaba antes.
 */
async function lastAuditBy(
  bookingId: string,
  tenantId: string,
  action: string,
  staffUserId: string,
  metadata: Record<string, string>,
  tx: DbTx,
): Promise<boolean> {
  const rows = await tx.execute(sql`
    SELECT actor_id, metadata
    FROM audit_logs
    WHERE tenant_id = ${tenantId}
      AND resource_type = 'booking'
      AND resource_id = ${bookingId}
      AND action = ${action}
    ORDER BY created_at DESC
    LIMIT 1
  `)
  const row = (rows as unknown as Array<{ actor_id: string; metadata: unknown }>)[0]
  if (!row || row.actor_id !== staffUserId) return false
  // Filas viejas pueden tener el jsonb DOBLE-codificado (un string con el JSON
  // adentro, ver `parseAuditMetadata` en super-admin): se parsea si llega así.
  let stored: unknown = row.metadata
  if (typeof stored === 'string') {
    try {
      stored = JSON.parse(stored)
    } catch {
      return false
    }
  }
  if (typeof stored !== 'object' || stored === null) return Object.keys(metadata).length === 0
  const fields = stored as Record<string, unknown>
  return Object.entries(metadata).every(([key, value]) => fields[key] === value)
}

async function currentBookingRow(bookingId: string, tx: DbTx): Promise<BookingRow> {
  const current = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1)
  return rowToBookingRow(current[0]!)
}

/** Huella de la escalera en el audit de la cancelación; vacío si no contó como tardía. */
function lateCancelAudit(strike: LateCancelStrikeResult | null): Record<string, unknown> {
  if (!strike) return {}
  return {
    lateCancel: true,
    lateCancelCount: strike.lateCancelCount,
    lateCancelBannedUntil: strike.bannedUntil?.toISOString() ?? null,
  }
}

type SettledCancellation = {
  row: typeof bookings.$inferSelect
  inPolicy: boolean
  depositStatus: DepositStatus
  lateCancel: boolean
}

/**
 * Cuerpo común de cancelar "a pedido del jugador" (cuenta propia o invitado del
 * bot): guard de turno terminado, complejo inactivo, política de seña, devolución
 * registrada, `canceled_late` y el UPDATE. La reserva ya viene lockeada y validada
 * (dueño, replay, `confirmed`); el strike, el audit y los avisos son de cada caller.
 */
async function settlePlayerSideCancellation(
  b: LockedBooking,
  reasonCode: CancelReason | undefined,
  tx: DbTx,
): Promise<SettledCancellation> {
  const bookingId = b.id
  // 07-cancelbyplayer-noshow-guard: mismo criterio temporal que
  // `decideAdminRefund` (bookingEndUtcMs) — un turno cuyo ends_at ya pasó no
  // se puede "cancelar" desde el lado del jugador, es una ausencia. El status
  // sigue 'confirmed' hasta que corre el cron auto-complete-bookings (hasta
  // ~60 min de ventana); sin este guard esa ventana dejaba autocancelar (y
  // esquivar el softban de) un no-show real.
  if (Date.now() >= new Date(b.ends_at).getTime()) {
    throw new BookingAlreadyEndedError(bookingId)
  }

  // Hallazgo 8: reject cancellation when the complejo is in a terminal/inactive
  // state. Otherwise a player could trigger an automatic refund against an MP
  // account that was deleted or delinked.
  const tenantRows = await tx
    .select({ status: tenants.status })
    .from(tenants)
    .where(eq(tenants.id, b.tenant_id))
    .limit(1)
  const tenantStatus = tenantRows[0]?.status
  if (!tenantStatus || tenantStatus === 'deleted' || tenantStatus === 'blocked') {
    throw new TenantInactiveError(b.tenant_id, tenantStatus ?? 'unknown')
  }

  const settings = await loadSettings(b.tenant_id, tx)
  const bookingStartUtc = new Date(b.starts_at)
  // Sin política guardada, el mismo default que /mis-reservas le muestra al jugador.
  const policyHours =
    settings.cancellation_policy?.hours_before ?? DEFAULT_CANCELLATION_HOURS_BEFORE
  const inPolicy = Date.now() < bookingStartUtc.getTime() - policyHours * 3_600_000

  // Bug: 'canceled_refunded' solo tiene sentido si había una seña PAGADA para
  // devolver — inPolicy por sí solo no alcanza (reservas sin seña, ej. pago en
  // efectivo, no tienen nada que reembolsar aunque caigan dentro del plazo).
  const hadPaidDeposit = b.deposit_status === 'paid'
  const targetStatus = inPolicy && hadPaidDeposit ? 'canceled_refunded' : 'canceled_no_refund'
  // Sin seña no hay plata en juego: la consecuencia de cancelar sobre la hora es
  // la escalera de `late_cancel_hours` (decisión 2026-10-21). Se evalúa sobre la
  // reserva (`not_required`), no sobre el setting de seña de hoy.
  const lateCancel =
    b.deposit_status === 'not_required' &&
    b.abonado_id === null &&
    isLateCancel({
      startsAtMs: bookingStartUtc.getTime(),
      nowMs: Date.now(),
      hours: settings.late_cancel_hours ?? 0,
    })
  let newDepositStatus: DepositStatus = b.deposit_status as DepositStatus

  if (b.deposit_status === 'paid') {
    if (inPolicy) {
      // Devolver NO es llamar a MercadoPago: es registrar que el complejo debe
      // esa plata. Las dos ramas dejan la misma obligación y solo cambian por
      // el `description` de la fila, que para una seña de MP tiene que ser el
      // `'Refund of <pago original>'` que el webhook usa como clave de join.
      await registerRefundDue(b, tx)
      newDepositStatus = 'refunded'
    } else {
      newDepositStatus = 'captured'
    }
  }

  const releasePackCredit = await isPackSettlement(b.tenant_id, b.settlement_id, tx)

  const updated = await tx
    .update(bookings)
    .set({
      status: targetStatus,
      canceledBy: 'player',
      canceledAt: new Date(),
      canceledReason: reasonCode ? CANCEL_REASON_LABELS[reasonCode] : null,
      canceledReasonCode: reasonCode ?? null,
      canceledLate: lateCancel,
      depositStatus: newDepositStatus,
      ...(releasePackCredit ? { settlementId: null } : {}),
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, bookingId))
    .returning()

  if (releasePackCredit && b.abonado_id) {
    await rebalanceAbonadoPackCoverage(b.tenant_id, b.abonado_id, tx)
  }

  return { row: updated[0]!, inPolicy, depositStatus: newDepositStatus, lateCancel }
}

export async function cancelByPlayer(
  bookingId: string,
  playerId: string,
  reasonCode: CancelReason,
  tx: DbTx,
): Promise<CancellationOutcome> {
  const b = await lockBooking(bookingId, tx)
  if (!b) throw new BookingNotInConfirmedError(bookingId)
  // El dueño se chequea ANTES del replay: una reserva ajena ya cancelada sigue
  // dando "no es tuya" y nunca un éxito que confirme que existe y está cancelada.
  if (b.player_id !== playerId) throw new BookingNotOwnedByPlayerError(bookingId, playerId)

  // Idempotencia: si ESTE jugador ya la canceló, el reintento (respuesta perdida,
  // doble click) no es un error, lo que quería ya está hecho. Devuelve el estado
  // actual sin escribir NADA: ni update, audit, devolución, mails ni `track`.
  // Cancelada por el complejo (o sin `canceled_by`) no es replay: se le explica.
  if (
    (b.status === 'canceled_refunded' || b.status === 'canceled_no_refund') &&
    b.canceled_by === 'player'
  ) {
    const current = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1)
    return { booking: rowToBookingRow(current[0]!), notificationIds: [], replayed: true }
  }
  if (b.status !== 'confirmed') {
    throw new BookingNotCancelableError(bookingId, b.status, b.canceled_by)
  }

  track.booking('booking.cancel.by_player', { bookingId, playerId })

  const { row, inPolicy, depositStatus, lateCancel } = await settlePlayerSideCancellation(
    b,
    reasonCode,
    tx,
  )

  const strike = lateCancel ? await applyLateCancelStrike(b.tenant_id, playerId, tx) : null

  await insertAuditLog(tx, {
    tenantId: b.tenant_id,
    actorId: playerId,
    actorType: 'player',
    action: 'booking.canceled',
    resourceType: 'booking',
    resourceId: bookingId,
    metadata: {
      reasonCode,
      inPolicy,
      depositStatus,
      ...lateCancelAudit(strike),
    },
  })

  await invalidateAvailSearch(b.date)

  const bookingRow = rowToBookingRow(row)

  // docs/producto/cancelaciones-y-bans.md Flujo 4: avisar al jugador de que su propia cancelación se procesó.
  const notificationIds: string[] = []
  const names = await loadCancelEmailNames(b.tenant_id, b.court_id, playerId, tx)
  if (names) {
    const id = await enqueueNotification(
      {
        tenantId: b.tenant_id,
        recipientType: 'player',
        recipientId: playerId,
        templateName: 'booking_canceled',
        content: {
          playerFirstName: names.playerFirstName,
          courtName: names.courtName,
          date: formatArtDate(bookingRow.startsAt),
          timeStart: bookingRow.timeStart.slice(0, 5),
          timeEnd: bookingRow.timeEnd.slice(0, 5),
          tenantName: names.tenantName,
          tenantPhone: names.tenantPhone,
          tenantWhatsapp: names.tenantWhatsapp,
          tenantEmail: names.tenantEmail,
          canceledBy: 'player',
          bookingCode: bookingCode(bookingId),
          reason: CANCEL_REASON_LABELS[reasonCode],
        },
        triggerEvent: 'booking.canceled',
      },
      tx,
    )
    notificationIds.push(id)
  } else {
    // Bajo RLS real (policy staff_can_see_related_players) el jugador solo es
    // visible si existe la fila PTR; si falta, el email de docs/producto/cancelaciones-y-bans.md Flujo 4 se
    // pierde en silencio — dejar rastro para no descubrirlo en producción.
    captureMessage('cancel email skipped: player not visible under tenant context', {
      level: 'warning',
      extra: { bookingId: bookingRow.id, tenantId: b.tenant_id, playerId },
    })
  }

  return { booking: bookingRow, notificationIds, lateCancel }
}

export type GuestCancellationOutcome = CancellationOutcome & {
  /** Escalera del invitado tras esta cancelación; null si no contó como tardía. */
  guestPenalty: GuestLateCancelStatus | null
  inPolicy: boolean
  depositStatus: DepositStatus
}

/**
 * Cancelación de un invitado del bot de WhatsApp: mismo criterio que
 * `cancelByPlayer`, pero el dueño es el CHAT (`whatsapp_chat_id`) y la escalera de
 * cancelación tardía se deriva de sus reservas (`guestLateCancelStatus`), no de
 * `player_tenant_relationships`. Sin mail: el bot le contesta en el mismo chat.
 */
export async function cancelByGuest(
  bookingId: string,
  chatId: string,
  tx: DbTx,
): Promise<GuestCancellationOutcome> {
  const b = await lockBooking(bookingId, tx)
  // Una reserva de otro chat es indistinguible de una que no existe.
  if (!b || b.whatsapp_chat_id !== chatId) throw new BookingNotInConfirmedError(bookingId)

  if (
    (b.status === 'canceled_refunded' || b.status === 'canceled_no_refund') &&
    b.canceled_by === 'player'
  ) {
    // Sin escribir nada: el estado final de la fila dice qué pasó. Si fue tardía, la
    // escalera vigente (no una consecuencia futura) sigue saliendo de sus reservas.
    const guestPenalty = b.canceled_late
      ? b.guest_phone && b.player_id === null
        ? await guestLateCancelStatus(b.tenant_id, b.guest_phone.slice(-PHONE_HINT_DIGITS), tx)
        : { count: 0, bannedUntil: null }
      : null
    return {
      booking: await currentBookingRow(bookingId, tx),
      notificationIds: [],
      replayed: true,
      guestPenalty,
      inPolicy: false,
      depositStatus: b.deposit_status as DepositStatus,
    }
  }
  if (b.status !== 'confirmed') {
    throw new BookingNotCancelableError(bookingId, b.status, b.canceled_by)
  }

  // Serializa las cancelaciones del mismo teléfono en este complejo: sin esto, dos
  // cancelaciones tardías concurrentes contarían cada una la suya y se saltearían la 2da.
  const hint = b.guest_phone?.slice(-PHONE_HINT_DIGITS)
  if (hint) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${b.tenant_id}:${hint}`}))`)
  }

  const { row, inPolicy, depositStatus, lateCancel } = await settlePlayerSideCancellation(
    b,
    undefined,
    tx,
  )
  // Con jugador vinculado (un staff lo asoció) rige su escalera de siempre; sin cuenta,
  // la derivada del teléfono.
  let guestPenalty: GuestLateCancelStatus | null = null
  if (lateCancel && b.player_id) {
    const strike = await applyLateCancelStrike(b.tenant_id, b.player_id, tx)
    guestPenalty = { count: strike.lateCancelCount, bannedUntil: strike.bannedUntil }
  } else if (lateCancel && hint) {
    guestPenalty = await guestLateCancelStatus(b.tenant_id, hint, tx)
  }

  await insertSystemAuditLog(tx, {
    tenantId: b.tenant_id,
    action: 'booking.canceled',
    resourceType: 'booking',
    resourceId: bookingId,
    metadata: {
      via: 'whatsapp',
      chatId,
      inPolicy,
      depositStatus,
      ...(guestPenalty
        ? {
            lateCancel: true,
            lateCancelCount: guestPenalty.count,
            lateCancelBannedUntil: guestPenalty.bannedUntil?.toISOString() ?? null,
          }
        : {}),
    },
  })

  await invalidateAvailSearch(b.date)

  return {
    booking: rowToBookingRow(row),
    notificationIds: [],
    lateCancel,
    guestPenalty,
    inPolicy,
    depositStatus,
  }
}

/**
 * Reserva de ESTE chat en una cancha, día operativo y hora: `confirmed` o
 * `pending_payment` y, si no hay, la que el propio jugador ya canceló (para que el
 * reintento de un pedido ya aplicado cuente lo que pasó). Solo lee.
 */
export async function findChatBookingForCancel(
  tenantId: string,
  chatId: string,
  slot: { courtId: string; date: string; timeStart: string },
  tx: DbTx,
) {
  const rows = await tx
    .select({
      id: bookings.id,
      status: bookings.status,
      depositStatus: bookings.depositStatus,
      depositAmount: bookings.depositAmount,
      startsAt: bookings.startsAt,
      endsAt: bookings.endsAt,
      guestPhone: bookings.guestPhone,
      canceledLate: bookings.canceledLate,
    })
    .from(bookings)
    .where(
      and(
        eq(bookings.tenantId, tenantId),
        eq(bookings.whatsappChatId, chatId),
        eq(bookings.courtId, slot.courtId),
        sql`${bookings.date} = ${slot.date}::date`,
        eq(bookings.timeStart, slot.timeStart),
        or(
          inArray(bookings.status, ['confirmed', 'pending_payment']),
          and(
            inArray(bookings.status, ['canceled_refunded', 'canceled_no_refund']),
            eq(bookings.canceledBy, 'player'),
          ),
        ),
      ),
    )
    // La vigente primero; entre canceladas, la última.
    .orderBy(
      sql`(${bookings.status} IN ('confirmed', 'pending_payment')) DESC`,
      desc(bookings.canceledAt),
    )
    .limit(1)
  return rows[0] ?? null
}

// Etiqueta legible que se antepone al motivo para que `canceled_reason`
// incluya el tipo de cancelación (Tarea #3), sin agregar una columna nueva.
const CANCELLATION_TYPE_LABEL: Record<AdminCancellationType, string> = {
  complejo: 'Cancelado por el complejo',
  jugador: 'Cancelado a pedido del jugador',
}

export async function cancelByAdmin(
  bookingId: string,
  staffUserId: string,
  reasonCode: CancelReason,
  cancellationType: AdminCancellationType,
  tx: DbTx,
): Promise<CancellationOutcome> {
  const b = await lockBooking(bookingId, tx)
  if (!b) throw new BookingNotInConfirmedError(bookingId)

  // Idempotencia (mismo patrón que `cancelByPlayer`): si ESTE staff ya la canceló
  // con el mismo motivo y tipo, el reintento (respuesta lenta o perdida, doble
  // click) devuelve el estado actual sin escribir NADA: ni update, audit,
  // devolución, mails ni `track`. Otro staff, otro motivo o una cancelación del
  // jugador o del sistema no es replay: sigue siendo un error de estado.
  if (
    (b.status === 'canceled_refunded' || b.status === 'canceled_no_refund') &&
    b.canceled_by === 'admin' &&
    (await lastAuditBy(
      bookingId,
      b.tenant_id,
      'booking.canceled_by_admin',
      staffUserId,
      { reasonCode, cancellationType },
      tx,
    ))
  ) {
    return { booking: await currentBookingRow(bookingId, tx), notificationIds: [], replayed: true }
  }
  if (b.status !== 'confirmed') {
    throw new BookingNotCancelableError(bookingId, b.status, b.canceled_by)
  }

  // Hallazgo 8 (paridad con cancelByPlayer): rechazar cancelación cuando el
  // complejo está en estado terminal/inactivo. Sin este guard, el admin podría
  // disparar un refund automático contra una cuenta MP eliminada o delinkeada.
  const tenantRows = await tx
    .select({ status: tenants.status })
    .from(tenants)
    .where(eq(tenants.id, b.tenant_id))
    .limit(1)
  const tenantStatus = tenantRows[0]?.status
  if (!tenantStatus || tenantStatus === 'deleted' || tenantStatus === 'blocked') {
    throw new TenantInactiveError(b.tenant_id, tenantStatus ?? 'unknown')
  }

  track.booking('booking.cancel.by_admin', { bookingId, tenantId: b.tenant_id })

  // Tarea #3: el reembolso lo decide el motivo, no una casilla suelta del admin.
  // 'complejo' reembolsa siempre; 'jugador' aplica la política horaria del complejo.
  const settings = await loadSettings(b.tenant_id, tx)
  const bookingStartUtc = new Date(b.starts_at)
  const bookingEndUtc = new Date(b.ends_at)
  // Sin política guardada, el mismo default que muestra el detalle de /reservas.
  const policyHours =
    settings.cancellation_policy?.hours_before ?? DEFAULT_CANCELLATION_HOURS_BEFORE
  const { shouldRefund, inPolicy } = decideAdminRefund({
    cancellationType,
    bookingStartUtcMs: bookingStartUtc.getTime(),
    bookingEndUtcMs: bookingEndUtc.getTime(),
    policyHours,
    nowMs: Date.now(),
  })

  // Bug: 'canceled_refunded' solo tiene sentido si había una seña PAGADA para
  // devolver — shouldRefund por sí solo no alcanza (reservas sin seña, ej.
  // pago en efectivo, no tienen nada que reembolsar aunque el motivo/plazo
  // lo habilite).
  const hadPaidDeposit = b.deposit_status === 'paid'
  const targetStatus = shouldRefund && hadPaidDeposit ? 'canceled_refunded' : 'canceled_no_refund'
  // Los turnos de abonado (acuerdo fijo) no cuentan. Solo "a pedido del jugador" y con jugador vinculado (el invitado sin cuenta no
  // tiene a quién bloquear); "cancela el complejo" nunca cuenta. Un turno que ya
  // terminó es una ausencia, no una cancelación (mismo criterio que cancelByPlayer).
  const lateCancel =
    cancellationType === 'jugador' &&
    b.player_id !== null &&
    b.abonado_id === null &&
    b.deposit_status === 'not_required' &&
    Date.now() < bookingEndUtc.getTime() &&
    isLateCancel({
      startsAtMs: bookingStartUtc.getTime(),
      nowMs: Date.now(),
      hours: settings.late_cancel_hours ?? 0,
    })
  let newDepositStatus: DepositStatus = b.deposit_status as DepositStatus

  if (b.deposit_status === 'paid') {
    if (shouldRefund) {
      await registerRefundDue(b, tx)
      newDepositStatus = 'refunded'
    } else {
      newDepositStatus = 'captured'
    }
  }

  const reasonLabel = CANCEL_REASON_LABELS[reasonCode]
  const storedReason = `${CANCELLATION_TYPE_LABEL[cancellationType]}: ${reasonLabel}`
  const releasePackCredit = await isPackSettlement(b.tenant_id, b.settlement_id, tx)

  const updated = await tx
    .update(bookings)
    .set({
      status: targetStatus,
      canceledBy: 'admin',
      canceledAt: new Date(),
      canceledReason: storedReason,
      canceledReasonCode: reasonCode,
      canceledLate: lateCancel,
      depositStatus: newDepositStatus,
      ...(releasePackCredit ? { settlementId: null } : {}),
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, bookingId))
    .returning()

  if (releasePackCredit && b.abonado_id) {
    await rebalanceAbonadoPackCoverage(b.tenant_id, b.abonado_id, tx)
  }

  const strike =
    lateCancel && b.player_id ? await applyLateCancelStrike(b.tenant_id, b.player_id, tx) : null

  await insertAuditLog(tx, {
    tenantId: b.tenant_id,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'booking.canceled_by_admin',
    resourceType: 'booking',
    resourceId: bookingId,
    metadata: {
      reasonCode,
      cancellationType,
      inPolicy,
      shouldRefund,
      depositStatus: newDepositStatus,
      ...lateCancelAudit(strike),
    },
  })

  await invalidateAvailSearch(b.date)

  const bookingRow = rowToBookingRow(updated[0]!)

  // docs/producto/cancelaciones-y-bans.md Flujo 4: avisar al jugador según quién decidió la cancelación.
  // Reserva manual sin jugador (guest, docs/producto/cancelaciones-y-bans.md:327-328) → sin email.
  const notificationIds: string[] = []
  if (bookingRow.playerId) {
    const names = await loadCancelEmailNames(b.tenant_id, b.court_id, bookingRow.playerId, tx)
    if (names) {
      const id =
        cancellationType === 'complejo'
          ? await enqueueNotification(
              {
                tenantId: b.tenant_id,
                recipientType: 'player',
                recipientId: bookingRow.playerId,
                templateName: 'booking_canceled_by_complex',
                content: {
                  playerFirstName: names.playerFirstName,
                  courtName: names.courtName,
                  date: formatArtDate(bookingRow.startsAt),
                  timeStart: bookingRow.timeStart.slice(0, 5),
                  timeEnd: bookingRow.timeEnd.slice(0, 5),
                  tenantName: names.tenantName,
                  tenantPhone: names.tenantPhone,
                  tenantWhatsapp: names.tenantWhatsapp,
                  tenantEmail: names.tenantEmail,
                  bookingCode: bookingCode(bookingId),
                  refundConfirmed: newDepositStatus === 'refunded',
                },
                triggerEvent: 'booking.canceled_by_admin',
              },
              tx,
            )
          : await enqueueNotification(
              {
                tenantId: b.tenant_id,
                recipientType: 'player',
                recipientId: bookingRow.playerId,
                templateName: 'booking_canceled',
                content: {
                  playerFirstName: names.playerFirstName,
                  courtName: names.courtName,
                  date: formatArtDate(bookingRow.startsAt),
                  timeStart: bookingRow.timeStart.slice(0, 5),
                  timeEnd: bookingRow.timeEnd.slice(0, 5),
                  tenantName: names.tenantName,
                  tenantPhone: names.tenantPhone,
                  tenantWhatsapp: names.tenantWhatsapp,
                  tenantEmail: names.tenantEmail,
                  canceledBy: 'admin',
                  bookingCode: bookingCode(bookingId),
                  reason: reasonLabel,
                },
                triggerEvent: 'booking.canceled_by_admin',
              },
              tx,
            )
      notificationIds.push(id)
    } else {
      // Ídem cancelByPlayer: sin fila PTR el jugador no es visible bajo el
      // contexto de tenant y el email se saltearía en silencio.
      captureMessage('cancel email skipped: player not visible under tenant context', {
        level: 'warning',
        extra: { bookingId: bookingRow.id, tenantId: b.tenant_id, playerId: bookingRow.playerId },
      })
    }
  }

  return { booking: bookingRow, notificationIds }
}

/**
 * Reintento de "No vino" del mismo staff (respuesta lenta o perdida, doble click).
 * Lockea la fila ANTES que `markNoShow` (que lee sin lock y actualiza con
 * `WHERE status`), así dos pedidos concurrentes se serializan acá: el segundo ve
 * `no_show` y, si lo marcó este staff, recibe la reserva tal cual. `null` = no es
 * replay; el caller sigue con `handleNoShow`, que valida y tira sus errores.
 */
export async function findNoShowReplay(
  bookingId: string,
  staffUserId: string,
  tx: DbTx,
): Promise<BookingRow | null> {
  const b = await lockBooking(bookingId, tx)
  if (!b || b.status !== 'no_show') return null
  const mine = await lastAuditBy(
    bookingId,
    b.tenant_id,
    'booking.marked_no_show',
    staffUserId,
    {},
    tx,
  )
  return mine ? currentBookingRow(bookingId, tx) : null
}

/**
 * No-show: softban por reincidencia (reemplaza la deuda financiera del cambio
 * #5, ver applyNoShowStrike). `markNoShow` sigue capturando la seña pagada
 * (deposit_status='paid' → 'captured') tal cual — eso no cambia, es el único
 * costo real de faltar.
 *
 *  1. markNoShow transiciona el booking a no_show y captura la seña pagada.
 *  2. Si hay jugador vinculado, se registra la ausencia en
 *     player_tenant_relationships (contador + ventana de reincidencia). La 2da
 *     ausencia dentro de NO_SHOW_STRIKE_WINDOW_DAYS bloquea reservas online
 *     por NO_SHOW_SOFTBAN_DAYS vía tenant_player_bans (mismo mecanismo que los
 *     bans manuales del complejo, checkPlayerBanned ya lo lee).
 */
export async function handleNoShow(
  bookingId: string,
  staffUserId: string,
  tx: DbTx,
): Promise<BookingRow> {
  const booking = await markNoShow(bookingId, staffUserId, tx)

  await insertAuditLog(tx, {
    tenantId: booking.tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'booking.marked_no_show',
    resourceType: 'booking',
    resourceId: bookingId,
    metadata: { depositStatus: booking.depositStatus },
  })

  // Sin jugador vinculado (bloqueo interno / reserva sin player) no hay a quién
  // aplicarle el strike.
  if (!booking.playerId) return booking

  const strike = await applyNoShowStrike(booking.tenantId, booking.playerId, tx)

  await insertAuditLog(tx, {
    tenantId: booking.tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: strike.softbanned ? 'player.no_show_softban_applied' : 'player.no_show_recorded',
    resourceType: 'player',
    resourceId: booking.playerId,
    metadata: {
      bookingId,
      noshowCount: strike.noshowCount,
      bannedUntil: strike.bannedUntil?.toISOString() ?? null,
    },
  })

  return booking
}

/**
 * Corrección inversa (RI #1, docs/tecnico/base-de-datos.md): el admin marcó "No vino" por error y lo
 * deshace dentro de las 24h. Espejo exacto de `handleNoShow`:
 *
 *  1. revertNoShow devuelve el booking a `completed` (valida actor + ventana de
 *     24h; el trigger de la migración 060 lo respalda a nivel DB).
 *  2. Si había jugador vinculado, revertNoShowStrike decrementa el contador de
 *     ausencias, recalcula la ventana de reincidencia y levanta el softban
 *     SOLO si lo había creado ese strike.
 *
 * La seña capturada NO se devuelve automáticamente (ver revertNoShow): el
 * reembolso, si corresponde, se resuelve entre jugador y complejo. Queda
 * asentado en el audit_log para que el rastro exista si después se reclama.
 */
export async function handleNoShowRevert(
  bookingId: string,
  staffUserId: string,
  tx: DbTx,
): Promise<BookingRow> {
  const booking = await revertNoShow(bookingId, staffUserId, tx)

  await insertAuditLog(tx, {
    tenantId: booking.tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'booking.no_show_reverted',
    resourceType: 'booking',
    resourceId: bookingId,
    metadata: {
      // 'captured' acá = la seña quedó capturada y NO se auto-reembolsa.
      depositStatus: booking.depositStatus,
      depositAmount: booking.depositAmount,
    },
  })

  if (!booking.playerId) return booking

  const revert = await revertNoShowStrike(booking.tenantId, booking.playerId, bookingId, tx)

  await insertAuditLog(tx, {
    tenantId: booking.tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'player.no_show_strike_reverted',
    resourceType: 'player',
    resourceId: booking.playerId,
    metadata: {
      bookingId,
      noshowCount: revert.noshowCount,
      softbanLifted: revert.softbanLifted,
    },
  })

  return booking
}
