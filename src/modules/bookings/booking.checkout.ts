import { eq, sql } from 'drizzle-orm'
import { getDb, withPlayerContext, withTenantContext } from '@/shared/db/client'
import { tenants, tenantSubscriptions } from '@/shared/db/schema'
import { track } from '@/shared/observability'
import { captureMessage } from '@/lib/sentry'
import { checkBookingIntent } from '@/shared/security/booking-intent'
import { endLabelFromMins } from '@/shared/time/operating-day'
import { holdAllowsRetry } from '@/lib/booking/hold'
import type { PayMethod } from '@/lib/booking/reserve-url'
import { createOnlineBooking } from '@/modules/bookings/booking.service'
import { findOwnLiveBookingOrNull } from '@/modules/bookings/booking.own-lookup'
import {
  BookingDateOutOfRangeError,
  BookingValidationError,
  CourtOfflineError,
  OnlineBookingNotAvailableError,
  PlayerBannedError,
  PriceUnavailableError,
  SlotTakenError,
  TooManyActiveHoldsError,
} from '@/modules/bookings/booking.errors'
import { createDepositPayment } from '@/modules/payments/payment.service'
import { resolveTenantGateway } from '@/modules/payments/mp-oauth'
import {
  getPlayerLastName,
  needsPlayerName,
  optionalPlayerPhone,
  playerNameSchema,
  updatePlayerName,
} from '@/modules/players/player-name'
import { canTakeOnlineBookings, publicBookingAdvanceDays } from '@/modules/tenants/tenant.lifecycle'
import type { TenantSettings } from '@/modules/tenants/tenant.types'
import { bookingMinAdvanceHours } from '@/modules/tenants/tenant.utils'

/** A dónde vuelve MercadoPago tras el pago. Sin esto, las pantallas web de `/reserva/[id]/*`. */
export type DepositReturnUrls = { success: string; failure: string; pending: string }

/**
 * Vínculo de intención (la reserva que se confirma sola al volver del ingreso). Solo lo manda la
 * web: la cookie y el campo del form son del navegador, así que el servicio recibe los valores ya
 * leídos y avisa por `spendIntentCookie` cuando la cookie se gastó. Sin `intent`, nada de esto corre.
 */
type BookingIntentInput = {
  /** Token del enlace del mail (campo `booking_intent` del form). */
  linkToken: string | null
  /** Valor de la cookie del ingreso con Google. */
  cookieToken: string | null
  /** El form trae el campo del vínculo, valga o no: un auto-envío siempre lo lleva. */
  fieldPresent: boolean
  /** Se llama (una vez, antes de crear la reserva) cuando hay cookie y su vínculo ya se usó. */
  spendIntentCookie: () => void
}

export type CreateBookingCheckoutInput = {
  slug: string
  playerId: string
  /** Email de la sesión: el vínculo firmado del mail va ligado a él. */
  playerEmail: string
  courtId: string
  /** `YYYY-MM-DD`, ya validada como día de calendario. */
  date: string
  /** `HH:MM`. */
  timeStart: string
  durationMinutes: number
  /** Lo que el jugador eligió de pago (ya parseado). Solo cash y transfer cuentan para el turno. */
  pay: PayMethod | null
  /**
   * Nombre cargado en la pantalla, SIN validar (el form puede venir manipulado). Solo se mira si
   * el jugador todavía no tiene apellido.
   */
  nameInput: { firstName: unknown; lastName: unknown; phone: unknown }
  /** Base de las URLs que MercadoPago llama de vuelta (`NEXT_PUBLIC_APP_URL`). */
  appUrl: string
  returnUrls?: DepositReturnUrls
  intent?: BookingIntentInput
}

export type CreateBookingCheckoutResult =
  | { ok: true; kind: 'confirmed'; bookingId: string }
  /** Con seña pedida pero sin MercadoPago conectado: la reserva queda esperando, sin checkout. */
  | { ok: true; kind: 'pending'; bookingId: string }
  | { ok: true; kind: 'checkout'; bookingId: string; initPoint: string }
  /** El turno ocupado era del propio jugador (doble envío, recarga): su reserva, idempotente. */
  | { ok: true; kind: 'own_booking'; bookingId: string; status: 'confirmed' | 'pending_payment' }
  | {
      ok: false
      reason:
        | 'tenant_not_found'
        | 'online_booking_closed'
        | 'name_invalid'
        | 'phone_invalid'
        | 'name_not_saved'
        /** Un auto-envío con seña nunca se manda solo: se degrada a confirmar a mano. */
        | 'intent_with_deposit'
        | 'unavailable'
        | 'too_soon'
        | 'date_out_of_range'
        | 'too_many_holds'
    }
  | {
      ok: false
      reason: 'slot_taken'
      /** Venía con un vínculo válido para confirmar y alguien se adelantó. */
      takenOnReturn: boolean
    }
  | { ok: false; reason: 'banned'; until: Date | null }

/** Fin del turno: el que termina en la medianoche calendario se guarda `24:00`. */
function addMins(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(':').map(Number)
  const total = h! * 60 + (m ?? 0) + mins
  return endLabelFromMins(total)
}

/**
 * Crea la reserva online del jugador y, si pide seña, abre el checkout de MercadoPago.
 *
 * Sin `redirect`, cookies, headers ni FormData: lo que la web traduce a redirects y lo que la API
 * móvil traducirá a JSON sale todo del resultado. Lo que lanza son errores inesperados; los de
 * negocio vuelven como `{ ok: false, reason }`. MercadoPago se llama DESPUÉS de commitear la
 * reserva (nunca adentro de la transacción) y el catch está afuera del contexto transaccional.
 */
export async function createBookingWithCheckout(
  input: CreateBookingCheckoutInput,
): Promise<CreateBookingCheckoutResult> {
  const { slug, playerId, courtId, date, timeStart, durationMinutes } = input

  const db = getDb()
  const tRows = await db
    .select({
      id: tenants.id,
      status: tenants.status,
      settings: tenants.settings,
      mpAccessToken: tenants.mpAccessToken,
      mpDisconnectedAt: tenants.mpDisconnectedAt,
    })
    .from(tenants)
    .where(eq(tenants.slug, slug))
    .limit(1)
  const tenant = tRows[0]
  if (!tenant) return { ok: false, reason: 'tenant_not_found' }

  // El portal público sigue abierto durante la baja voluntaria hasta el fin del
  // período ya pagado (docs/producto/plan-y-suscripcion.md, "acceso jugador: completo hasta fin período"),
  // así que este guard NO puede decidir por `status` a secas. Se lee el período
  // sólo cuando el estado lo pide y se resuelve con la MISMA función que usan
  // las pages — el camino de escritura no confía en lo que decidió la page.
  const canceledPeriodEnd =
    tenant.status === 'canceled'
      ? await withTenantContext(tenant.id, async (tx) =>
          tx
            .select({ currentPeriodEnd: tenantSubscriptions.currentPeriodEnd })
            .from(tenantSubscriptions)
            .where(eq(tenantSubscriptions.tenantId, tenant.id))
            .limit(1)
            .then((r) => r[0]?.currentPeriodEnd ?? null),
        )
      : null
  if (!canTakeOnlineBookings(tenant.status, canceledPeriodEnd)) {
    return { ok: false, reason: 'online_booking_closed' }
  }

  // Nombre de verdad, una sola vez: quien no tiene apellido (el ingreso con mail inventaba el nombre
  // con el correo) lo carga en esta pantalla antes de reservar. El servidor lo exige aunque el form
  // no traiga los campos. El nombre nunca viaja en la URL del rebote: solo el código.
  const askedName = needsPlayerName(await getPlayerLastName(playerId))
  if (askedName) {
    const name = playerNameSchema.safeParse({
      firstName: input.nameInput.firstName,
      lastName: input.nameInput.lastName,
    })
    const phoneParsed = optionalPlayerPhone.safeParse(input.nameInput.phone)
    if (!name.success) return { ok: false, reason: 'name_invalid' }
    if (!phoneParsed.success) return { ok: false, reason: 'phone_invalid' }
    const saved = await updatePlayerName(playerId, {
      ...name.data,
      phone: phoneParsed.data ?? null,
    })
    if (!saved) return { ok: false, reason: 'name_not_saved' }
  }

  const settings = tenant.settings as TenantSettings
  const timeEnd = addMins(timeStart, durationMinutes)

  // Método de pago presencial elegido por el jugador. Solo aplica sin seña
  // (con seña el flujo MP setea payment_method='mercadopago' vía webhook P10)
  // y solo si el complejo lo acepta — re-validamos server-side: el form puede
  // venir manipulado.
  // 🔴 F-003 (QA de producción 2026-08-17): un complejo con "requerir seña"
  // prendido y MercadoPago SIN conectar no puede crear la preferencia de pago, así
  // que el booking nacía `pending_payment` y **expiraba solo por hold**: el jugador
  // creía que había reservado y el complejo perdía el turno sin enterarse.
  //
  // Acá la reserva se confirma SIN seña (decisión del dueño, 2026-08-18): el
  // complejo se queda con el turno y cobra en el mostrador, que es estrictamente
  // mejor que perder al cliente en silencio. El estado ya no se puede volver a
  // crear —la Server Action de Políticas de Reserva lo rechaza y el default de la
  // columna nace en `false` (migr. 077)—, así que llegar acá significa que quedó un
  // tenant inconsistente de antes: se reporta para poder encontrarlo.
  //
  // Mismo criterio mientras MercadoPago está marcado como desconectado (migr.
  // 100, decisión 2026-10-22): hay token, pero MP ya no lo acepta y pedir la
  // seña es mandar al jugador a una página de error. Ese caso no se reporta: el
  // dueño ya tiene el aviso en Hoy.
  const depositUnpayable =
    settings.requires_deposit && (!tenant.mpAccessToken || !!tenant.mpDisconnectedAt)
  if (settings.requires_deposit && !tenant.mpAccessToken) {
    captureMessage('checkout: requires_deposit sin MercadoPago conectado', 'warning')
  }
  const withDeposit =
    settings.requires_deposit && !depositUnpayable && settings.deposit_percentage > 0
  const paymentMethod: 'cash' | 'transfer' | undefined = withDeposit
    ? undefined
    : input.pay === 'cash' && (settings.accepts_cash ?? true)
      ? 'cash'
      : input.pay === 'transfer' && (settings.accepts_transfer ?? true)
        ? 'transfer'
        : undefined

  // Vínculo de intención: el de este envío viene en el form (enlace del mail) y/o en la cookie
  // (Google). Se RE-verifica acá contra lo que se va a reservar y la sesión; la page ya lo miró,
  // pero el camino de escritura no confía en lo que decidió ella. Válido y sin seña = la reserva
  // se confirmó sola. Con seña o inválido sigue IGUAL que un envío manual (el jugador puede estar
  // tocando el botón él mismo): solo se deja la señal. La cookie se gasta al usarla.
  const intentInput = input.intent
  // Un auto-envío SIEMPRE lleva el campo oculto del vínculo (con la cookie de Google, el marcador),
  // y con seña nunca se manda solo: el jugador toca "Pagar la seña", y ese form no lleva el campo.
  // Se mira la PRESENCIA del campo, no su validez, para no trabar ese toque legítimo. Defensa en
  // profundidad: la page ya no arma el auto-envío con seña.
  if (intentInput && withDeposit && intentInput.fieldPresent) {
    if (intentInput.cookieToken) intentInput.spendIntentCookie()
    track.funnel('checkout.intent_degraded', { tenantId: tenant.id, reason: 'deposit' })
    return { ok: false, reason: 'intent_with_deposit' }
  }
  const intent = intentInput
    ? checkBookingIntent(
        {
          linkToken: intentInput.linkToken,
          cookieToken: intentInput.cookieToken,
          email: input.playerEmail,
        },
        {
          slug,
          court: courtId,
          date,
          time: timeStart,
          dur: durationMinutes as 60 | 120,
          pay: input.pay,
        },
      )
    : null
  if (intentInput?.cookieToken) intentInput.spendIntentCookie()
  // Con el nombre pedido la pantalla no se confirmó sola: el envío fue manual aunque la cookie valga.
  const intentValid = intent?.ok === true && !withDeposit && !askedName
  if (intent && !intentValid) {
    track.funnel('checkout.intent_degraded', {
      tenantId: tenant.id,
      reason: intent.ok ? 'deposit' : intent.reason,
    })
  }

  try {
    const booking = await withPlayerContext(playerId, async (tx) => {
      await tx.execute(sql`SELECT set_config('app.current_tenant_id', ${tenant.id}, true)`)
      return createOnlineBooking(
        tenant.id,
        {
          playerId,
          courtId,
          date,
          timeStart,
          timeEnd,
          // `&& !depositUnpayable` y no `withDeposit` a secas: `withDeposit`
          // suma la condición `deposit_percentage > 0`, que este parámetro nunca
          // tuvo. Se cambia solo lo que el hallazgo pide.
          requiresDeposit: settings.requires_deposit && !depositUnpayable,
          depositPercentage: settings.deposit_percentage,
          // Recortado por el fin del período pago si el complejo está dado
          // de baja: no puede vender turnos que caen después del corte, con la
          // seña ya cobrada y él sin acceso para atenderlos.
          maxAdvanceDays: publicBookingAdvanceDays(
            settings.booking_advance_days ?? 6,
            tenant.status,
            canceledPeriodEnd,
          ),
          minLeadMinutes: bookingMinAdvanceHours(settings) * 60,
          ...(paymentMethod ? { paymentMethod } : {}),
        },
        tx,
      )
    })
    if (intentValid) track.funnel('checkout.intent_confirmed', { tenantId: tenant.id })

    if (booking.status === 'confirmed')
      return { ok: true, kind: 'confirmed', bookingId: booking.id }
    if (!tenant.mpAccessToken) return { ok: true, kind: 'pending', bookingId: booking.id }
    const gateway = resolveTenantGateway(tenant.id, tenant.mpAccessToken)
    const pref = await createDepositPayment(
      booking.id,
      gateway,
      tenant.id,
      input.appUrl,
      input.returnUrls,
    )
    return { ok: true, kind: 'checkout', bookingId: booking.id, initPoint: pref.initPoint }
  } catch (err) {
    if (err instanceof BookingValidationError) return { ok: false, reason: 'unavailable' }
    if (err instanceof BookingDateOutOfRangeError) {
      return { ok: false, reason: err.reason === 'lead_time' ? 'too_soon' : 'date_out_of_range' }
    }
    // El turno ocupado puede ser el PROPIO: el doble envío o la recarga chocan con la reserva que
    // acaba de crear el primer envío, y decirle "ya no está disponible" a quien lo acaba de
    // reservar es mentirle. Si es suyo, se devuelve su reserva (idempotente). Si es de otra persona:
    // `takenOnReturn` distingue al que entró con un vínculo válido para confirmar y se le adelantaron.
    if (err instanceof SlotTakenError) {
      const own = await findOwnLiveBookingOrNull(playerId, { courtId, date, timeStart })
      if (own) return { ok: true, kind: 'own_booking', bookingId: own.id, status: own.status }
      return { ok: false, reason: 'slot_taken', takenOnReturn: intentValid }
    }
    if (err instanceof PlayerBannedError)
      return { ok: false, reason: 'banned', until: err.until ?? null }
    if (err instanceof TooManyActiveHoldsError) return { ok: false, reason: 'too_many_holds' }
    // Plan no activo (trial_expired): la ficha ya muestra WhatsApp/Llamar.
    if (err instanceof OnlineBookingNotAvailableError) {
      return { ok: false, reason: 'online_booking_closed' }
    }
    if (err instanceof CourtOfflineError || err instanceof PriceUnavailableError) {
      return { ok: false, reason: 'unavailable' }
    }
    throw err
  }
}

export type RetryDepositResult =
  | { ok: true; initPoint: string }
  | {
      ok: false
      reason:
        /** No existe o no es de este jugador (misma respuesta: no se revela cuál). */
        | 'not_found'
        /** Ya no está pendiente (llegó el webhook mientras el jugador miraba la pantalla de error). */
        | 'already_resolved'
        /** Al hold le queda tan poco que una preferencia nueva entraría tarde. */
        | 'hold_expiring'
        /** Sin MercadoPago utilizable (no conectado o marcado como desconectado). */
        | 'mp_unavailable'
    }

/**
 * Reintenta el pago de la seña de una reserva propia en `pending_payment`. Reusa la preferencia
 * vigente (`createDepositPayment`) y no la duplica. MercadoPago se llama fuera de toda transacción.
 */
export async function retryDepositCheckout(input: {
  bookingId: string
  playerId: string
  appUrl: string
  returnUrls?: DepositReturnUrls
}): Promise<RetryDepositResult> {
  const { bookingId, playerId } = input

  // Load booking player-scoped to verify ownership
  const bookingRow = await withPlayerContext(playerId, async (tx) => {
    const rows = (await tx.execute(sql`
      SELECT b.status, b.player_id AS "playerId", b.tenant_id AS "tenantId",
             b.created_at AS "createdAt"
      FROM bookings b
      WHERE b.id = ${bookingId} LIMIT 1
    `)) as unknown as Array<{
      status: string
      playerId: string | null
      tenantId: string
      createdAt: string
    }>
    return rows[0] ?? null
  })

  if (!bookingRow || bookingRow.playerId !== playerId) return { ok: false, reason: 'not_found' }

  if (bookingRow.status !== 'pending_payment') return { ok: false, reason: 'already_resolved' }

  // La página de error se cargó con hold de sobra y el jugador tocó tarde (sin cuenta regresiva
  // no ve cuánto queda): la preferencia nueva se comería el margen del webhook o sobreviviría al
  // hold, y el pago entraría tarde. Vuelve al error, que ya muestra que el turno no está guardado.
  if (!holdAllowsRetry(bookingRow.createdAt, Date.now())) {
    return { ok: false, reason: 'hold_expiring' }
  }

  const tenantId = bookingRow.tenantId

  const db = getDb()
  const tRows = await db
    .select({
      mpAccessToken: tenants.mpAccessToken,
      mpDisconnectedAt: tenants.mpDisconnectedAt,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1)

  const mpAccessToken = tRows[0]?.mpAccessToken ?? null
  // Sin token, o con MP marcado como desconectado (migr. 100): la preferencia
  // fallaría. El jugador queda en la pantalla de espera.
  if (!mpAccessToken || tRows[0]?.mpDisconnectedAt) return { ok: false, reason: 'mp_unavailable' }

  const gateway = resolveTenantGateway(tenantId, mpAccessToken)
  // createDepositPayment reusa la preferencia pendiente vigente (no crea otra):
  // dos preferencias vivas serían dos pagos posibles de la misma seña.
  const pref = await createDepositPayment(
    bookingId,
    gateway,
    tenantId,
    input.appUrl,
    input.returnUrls,
  )
  return { ok: true, initPoint: pref.initPoint }
}
