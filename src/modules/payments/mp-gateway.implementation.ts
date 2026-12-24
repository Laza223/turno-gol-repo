import { Payment, PreApproval, Preference } from 'mercadopago'
import { mpClient, mpClientFromPlaintext } from '@/lib/mercadopago'
import { logger } from '@/shared/lib/logger'
import { MpGatewayError } from './payment.errors'
import { withTokenRefresh } from './mp-token-refresh'
import { centsToPesos, pesosToCents } from './money'
import type { PaymentGateway } from './mp-gateway'
import {
  buildSaasPlusRef,
  buildSaasUpgradeRef,
  type CreatePreapprovalInput,
  type CreatePreferenceInput,
  type CreateSaasPlusPreferenceInput,
  type CreateSaasUpgradePreferenceInput,
  type GatewayPaymentInfo,
  type GatewaySubscriptionState,
  type MpPaymentStatus,
  type PreapprovalResult,
  type PreferenceResult,
} from './payment.types'

const ALLOWED_STATUSES: ReadonlyArray<MpPaymentStatus> = [
  'pending',
  'in_process',
  'approved',
  'rejected',
  'refunded',
  'charged_back',
  'cancelled',
]

function mapStatus(raw: string | undefined): MpPaymentStatus {
  if (raw && (ALLOWED_STATUSES as ReadonlyArray<string>).includes(raw)) {
    return raw as MpPaymentStatus
  }
  return 'pending'
}

/**
 * MP manda las fechas en ISO-8601 con offset (`2026-08-20T10:49:04.486-04:00`).
 *
 * Un valor ausente o no parseable devuelve `null`, nunca un Invalid Date: un
 * Invalid Date se propagaría silencioso hasta un `current_period_end` corrupto
 * en la DB, y recién se notaría cuando a un complejo le venza la suscripción en
 * una fecha imposible.
 */
function parseMpDate(v: unknown): Date | null {
  if (typeof v !== 'string' || v === '') return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}

function normalizeUrl(url: string): string
function normalizeUrl(url: string | undefined): string | undefined {
  if (!url) return url
  return url.replace(/:\/\/localhost\b/i, '://127.0.0.1')
}

/**
 * El `init_point` que MP devuelve al crear un preapproval **sin plan** viene con
 * `?...&activation=true`, y esa URL responde "Esta página no existe" (404) en
 * `mercadopago.com.ar`. La MISMA URL sin ese parámetro abre el checkout normal
 * ("¿Cómo querés pagar?" + el detalle de la suscripción).
 *
 * Verificado a mano contra producción el 2026-09-16 con tres preapprovals
 * distintos (mensual y anual): con el parámetro, 404; sin él, checkout. Sin
 * este strip NINGÚN dueño puede activar ni reactivar su plan: el botón lo
 * manda a una página rota de MP y el circuito de cobro del SaaS queda muerto.
 */
export function stripActivationFlag(initPoint: string): string {
  return initPoint.replace(/([?&])activation=true(&|$)/, (_m, sep: string, tail: string) =>
    sep === '?' && tail === '&' ? '?' : tail === '&' ? sep : '',
  )
}

const MP_ID_RE = /^\d{1,32}$/

/** Máximo que acepta `/v1/payments/search` por página. */
const MP_SEARCH_PAGE_SIZE = 50
/** Freno: una referencia con más pagos que esto es una anomalía, no un historial. */
const MP_SEARCH_MAX_PAGES = 20
/** Con cuánta anticipación se fecha el vencimiento de un link que hay que cortar. */
const MP_EXPIRE_LEAD_MS = 30_000

/**
 * MP payment_type_id values that settle as `in_process` for 24-48h instead of
 * instantly (Rapipago/PagoFácil vouchers, ATM cash network, CBU transfer).
 * Excluded from booking-deposit preferences so v1 only accepts instant
 * payments (cards, account_money) — see createPreference below.
 */
const DEPOSIT_EXCLUDED_PAYMENT_TYPES = [{ id: 'ticket' }, { id: 'atm' }, { id: 'bank_transfer' }]

/**
 * Explicit per-call timeout for getPaymentStatus (deposit-confirmation polling).
 * The SDK client already defaults to 8s, but pinning it on the call keeps the
 * bound from silently changing if the client default is ever edited — a slow MP
 * must never stall the conversion path (docs/tecnico/observabilidad.md NFR: p95 < 500ms).
 *
 * Desde el SDK 3 el tope corta hasta que llegan los headers: el `clearTimeout`
 * corre apenas resuelve el `fetch`, y el body se lee sin tope. Un MP que manda
 * headers y se cuelga en el body queda esperando al `bodyTimeout` de undici o
 * a que Vercel corte la función. No se envuelve con un `withTimeout` propio:
 * cortar el método entero (hay métodos con GET + PUT) puede dar por fallida
 * una operación que MP sí aplicó.
 */
export const MP_GET_TIMEOUT_MS = 8000

export class MercadoPagoGateway implements PaymentGateway {
  private config: ReturnType<typeof mpClient>
  private readonly onUnauthorized?: () => Promise<string>

  /**
   * @param accessToken tenant's encrypted MP access token (default), o el token
   *   en claro si `options.plaintextToken` es true (ENS-22: el master del SaaS
   *   viene del env sin cifrar; mandarlo a decrypt rompía todo billing).
   * @param options.onUnauthorized optional refresh hook (Hallazgo 4). Returns a
   *   fresh **encrypted** access token; invoked once on a 401, then the failing
   *   request is retried. Omit it for callers without a refresh path (e.g. the
   *   SaaS master account in `billing.gateway`).
   */
  constructor(
    accessToken: string,
    options?: { onUnauthorized?: () => Promise<string>; plaintextToken?: boolean },
  ) {
    this.config = options?.plaintextToken
      ? mpClientFromPlaintext(accessToken)
      : mpClient(accessToken)
    this.onUnauthorized = options?.onUnauthorized
  }

  /**
   * Run an SDK call; on a 401 refresh the access token, rebuild the client and
   * retry once. The op re-reads `this.config` each invocation, so the retry
   * uses the refreshed credentials. No hook → plain pass-through.
   */
  private async withRefresh<T>(op: () => Promise<T>): Promise<T> {
    if (!this.onUnauthorized) return op()
    const refresh = this.onUnauthorized
    return withTokenRefresh(op, async () => {
      this.config = mpClient(await refresh())
    })
  }

  async createPreference(input: CreatePreferenceInput): Promise<PreferenceResult> {
    try {
      const res = await this.withRefresh(() =>
        new Preference(this.config).create({
          body: {
            items: [
              {
                id: input.bookingId,
                title: input.description,
                unit_price: centsToPesos(input.amount),
                quantity: 1,
                currency_id: 'ARS',
              },
            ],
            back_urls: {
              success: normalizeUrl(input.successUrl),
              failure: normalizeUrl(input.failureUrl),
              pending: normalizeUrl(input.pendingUrl),
            },
            auto_return: 'approved',
            external_reference: input.bookingId,
            notification_url: normalizeUrl(input.notificationUrl),
            expires: true,
            expiration_date_to: input.expiresAt.toISOString(),
            // Fable 5 P0: a booking deposit only has a 6min hold — deferred
            // methods (ticket=Rapipago/PagoFácil, atm, bank_transfer=CBU) settle
            // in 24-48h and land as `in_process`, long after the hold already
            // freed the slot. Excluding them here (not "managing a 48h window")
            // makes in_process rare instead of routine for this flow.
            payment_methods: {
              excluded_payment_types: DEPOSIT_EXCLUDED_PAYMENT_TYPES,
              // Seña en UNA cuota (decisión del dueño, 2026-08-18). Sin este
              // tope MP ofrece el máximo de cuotas disponibles, y MercadoPago
              // le libera la plata al complejo **al ritmo de las cuotas**: una
              // seña de un turno que se juega el jueves terminaba cobrándose
              // mes a mes durante un año. El costo financiero de las cuotas
              // tampoco tiene sentido sobre el 30% de una cancha.
              installments: 1,
            },
          },
        }),
      )

      if (!res.id || !res.init_point) {
        throw new MpGatewayError('MP returned an empty preference')
      }

      return {
        preferenceId: res.id,
        initPoint: res.init_point,
        sandboxInitPoint: res.sandbox_init_point ?? res.init_point,
      }
    } catch (err) {
      if (err instanceof MpGatewayError) throw err
      throw new MpGatewayError(`Failed to create MP preference for booking ${input.bookingId}`, err)
    }
  }

  /**
   * La documentación de MP solo describe la vigencia al CREAR la preferencia;
   * el PUT acepta los mismos campos. Se manda una fecha apenas futura porque
   * una ya pasada puede rechazarse.
   */
  async expirePreference(preferenceId: string): Promise<void> {
    try {
      const vigencia = {
        expires: true,
        expiration_date_to: new Date(Date.now() + MP_EXPIRE_LEAD_MS).toISOString(),
      }
      await this.withRefresh(() =>
        new Preference(this.config).update({
          id: preferenceId,
          // El SDK tipa el PUT con el body del alta (`items` obligatorio); la
          // API actualiza solo los campos que recibe.
          updatePreferenceRequest: vigencia as Parameters<
            Preference['update']
          >[0]['updatePreferenceRequest'],
        }),
      )
    } catch (err) {
      throw new MpGatewayError(`Failed to expire MP preference ${preferenceId}`, err)
    }
  }

  async getPaymentStatus(mpPaymentId: string): Promise<GatewayPaymentInfo> {
    if (!MP_ID_RE.test(mpPaymentId)) {
      throw new MpGatewayError(`invalid mpPaymentId: ${mpPaymentId}`)
    }
    try {
      const res = await this.withRefresh(() =>
        new Payment(this.config).get({
          id: mpPaymentId,
          requestOptions: { timeout: MP_GET_TIMEOUT_MS },
        }),
      )
      return {
        mpPaymentId: String(res.id ?? mpPaymentId),
        status: mapStatus(res.status),
        amount: pesosToCents(res.transaction_amount),
        externalReference: res.external_reference ?? '',
        paymentMethodId: res.payment_method_id ?? 'unknown',
        // Fix 2b (billing R2 🔴): para un cobro recurrente de suscripción
        // (`subscription_authorized_payment`), MP liga el pago a su
        // preapproval de origen en `point_of_interaction.transaction_data
        // .subscription_id` — VERIFICADO contra un pago real de sandbox
        // (operación 167921223525 del ensayo: trae subscription_id
        // `e00ea2c8…`, el mismo preapproval que canceló K5; `linked_to` NO
        // aparece en el payload real). Ausente (`undefined`) en pagos de
        // booking-deposit normales — dunning.service.ts distingue
        // "undefined = no lo sé" de "null/otro id = confirmé que no matchea".
        preapprovalId: res.point_of_interaction?.transaction_data?.subscription_id,
        // El pago unico de Plus (`saas-plus:`) solo se acredita si es posterior
        // a su cotizacion: el webhook necesita la fecha.
        ...(typeof res.date_created === 'string' && res.date_created !== ''
          ? { dateCreated: res.date_created }
          : {}),
      }
    } catch (err) {
      throw new MpGatewayError(`Failed to fetch MP payment ${mpPaymentId}`, err)
    }
  }

  /**
   * Todas las páginas: sin `limit`/`offset` MP devuelve solo las primeras 30, y
   * el historial de cobros de un complejo (un pago por mes, más los rechazados)
   * pasa ese número.
   */
  private async searchAllPages(externalReference: string): Promise<unknown[]> {
    const results: unknown[] = []
    for (let page = 0; page < MP_SEARCH_MAX_PAGES; page++) {
      const res = await this.withRefresh(() =>
        new Payment(this.config).search({
          options: {
            criteria: 'desc',
            sort: 'date_created',
            external_reference: externalReference,
            limit: MP_SEARCH_PAGE_SIZE,
            offset: results.length,
          },
        }),
      )
      const batch = res.results ?? []
      results.push(...batch)
      const total = res.paging?.total
      const hayMas =
        total === undefined ? batch.length === MP_SEARCH_PAGE_SIZE : results.length < total
      if (batch.length === 0 || !hayMas) return results
    }
    // Vienen ordenados del más nuevo al más viejo: lo que queda afuera es lo viejo.
    logger.warn('mp: la búsqueda de pagos llegó al tope de páginas', {
      module: 'mercadopago',
      externalReference,
      leidos: results.length,
    })
    return results
  }

  async searchPaymentsByReference(externalReference: string): Promise<GatewayPaymentInfo[]> {
    try {
      const results = (await this.searchAllPages(externalReference)) as Array<{
        id?: number
        status?: string
        transaction_amount?: number
        external_reference?: string
        payment_method_id?: string
        date_created?: string
        point_of_interaction?: { transaction_data?: { subscription_id?: unknown } }
      }>
      // Un pago que entra mientras se pagina corre las páginas y repite uno.
      const vistos = new Set<number>()
      const unicos = results.filter((r) => {
        if (r.id === undefined) return true
        if (vistos.has(r.id)) return false
        vistos.add(r.id)
        return true
      })
      return unicos.map((r) => {
        // `subscription_id` es el MISMO camino que ya usa `getPaymentStatus`
        // (verificado contra un cobro real). Acá se propaga para que
        // `reconcile-subscriptions.worker.ts` pueda distinguir cuál de los
        // pagos del complejo pertenece al preapproval vigente. Si MP no lo
        // manda en los resultados de búsqueda queda `undefined`, y el worker
        // degrada solo (sigue con su guard de marca de agua) en vez de
        // adivinar.
        const suscripcion = r.point_of_interaction?.transaction_data?.subscription_id
        return {
          mpPaymentId: String(r.id ?? ''),
          status: mapStatus(r.status),
          amount: pesosToCents(r.transaction_amount),
          externalReference: r.external_reference ?? externalReference,
          paymentMethodId: r.payment_method_id ?? 'unknown',
          ...(typeof suscripcion === 'string' && suscripcion !== ''
            ? { preapprovalId: suscripcion }
            : {}),
          ...(typeof r.date_created === 'string' && r.date_created !== ''
            ? { dateCreated: r.date_created }
            : {}),
        }
      })
    } catch (err) {
      throw new MpGatewayError(`Failed to search MP payments for ref ${externalReference}`, err)
    }
  }

  // ─── SaaS recurring billing (P18) ────────────────────────────────────────

  async createPreapproval(input: CreatePreapprovalInput): Promise<PreapprovalResult> {
    const preapproval = new PreApproval(this.config)
    try {
      const res = await preapproval.create({
        body: {
          payer_email: input.payerEmail,
          back_url: normalizeUrl(input.returnUrl),
          reason: input.reason,
          external_reference: input.tenantId,
          status: 'pending',
          auto_recurring: {
            // El SDK (`AutoRecurringRequest.frequency_type`) sólo documenta
            // `days` | `months` — `years` no es una unidad válida. Un plan
            // anual se modela como 12 unidades de `months`.
            frequency: input.frequency === 'annual' ? 12 : 1,
            frequency_type: 'months',
            transaction_amount: centsToPesos(input.amount),
            currency_id: 'ARS',
            // Fix trial-first-charge: `start_date` SÍ está tipado en
            // `AutoRecurringRequest` (a diferencia de `notification_url` más
            // abajo), así que no hace falta spread+cast. `input.firstChargeAt`
            // ausente = comportamiento actual (cobro inmediato); la decisión
            // de si el trial sigue vigente es de `billing.service.subscribe()`,
            // este método solo reenvía lo que llega.
            ...(input.firstChargeAt ? { start_date: input.firstChargeAt.toISOString() } : {}),
          },
          // `notification_url` NO está declarado en `PreApprovalRequest` del SDK
          // (sí en `PreferenceRequest`), pero la API REST de preapproval lo
          // acepta y el SDK reenvía el body tal cual — mismo hueco de tipos que
          // `point_of_interaction.transaction_data`. Va con spread + cast para
          // no ensuciar la firma entera con un `as`.
          //
          // Sin esto MP no notifica NINGÚN cobro recurrente del SaaS: el dueño
          // paga, `subscription_authorized_payment` nunca llega, y la
          // suscripción se queda en `trialing` (o entra a dunning y bloquea a
          // un complejo que ya pagó). El webhook global del panel de MP no
          // sirve como reemplazo: `api/webhooks/mercadopago/route.ts:22`
          // devuelve 400 si falta el `?tenant=` que sólo esta URL lleva.
          ...({ notification_url: normalizeUrl(input.notificationUrl) } as {
            notification_url: string
          }),
        },
      })
      if (!res.id || !res.init_point) {
        throw new MpGatewayError('MP returned an empty preapproval')
      }
      return {
        preapprovalId: String(res.id),
        initPoint: stripActivationFlag(res.init_point),
      }
    } catch (err) {
      if (err instanceof MpGatewayError) throw err
      throw new MpGatewayError(`Failed to create MP preapproval for tenant ${input.tenantId}`, err)
    }
  }

  async cancelPreapproval(preapprovalId: string): Promise<void> {
    const preapproval = new PreApproval(this.config)
    try {
      await preapproval.update({
        id: preapprovalId,
        body: { status: 'cancelled' },
      })
    } catch (err) {
      throw new MpGatewayError(`Failed to cancel MP preapproval ${preapprovalId}`, err)
    }
  }

  /**
   * GET contra la API de MP por REST, no por el SDK.
   *
   * `PreApproval.get()` existe, pero para los authorized_payments el SDK no
   * expone nada y quedaría media integración por SDK y media por fetch. Una
   * sola forma es más fácil de seguir.
   *
   * El token sale del config del SDK y no de un campo propio: guardarlo dos
   * veces daría dos fuentes de verdad, y `withRefresh` reconstruye `config`
   * al refrescar — un campo aparte quedaría con el token viejo.
   *
   * `null` = 404, o sea MP no reconoce el id. No es un fallo nuestro y
   * reintentar no lo va a cambiar, así que se distingue de un error real
   * (5xx, red), que sí sube como excepción para que el job reintente.
   */
  private async mpGet(path: string): Promise<Record<string, unknown> | null> {
    // Hardening (auditoría integral 2026-09-06): este `fetch` no tenía timeout,
    // a diferencia del resto del gateway. Lo llama el route handler del webhook
    // ANTES de encolar, así que un MercadoPago lento colgaba la función serverless
    // entera — y con ella el aviso de un pago ya cobrado. Mismo bound que el SDK.
    const res = await fetch(`https://api.mercadopago.com${path}`, {
      headers: { Authorization: `Bearer ${this.config.accessToken}` },
      signal: AbortSignal.timeout(MP_GET_TIMEOUT_MS),
    })
    if (res.status === 404) return null
    if (!res.ok) {
      throw new MpGatewayError(`MP ${path} respondió ${res.status}`)
    }
    return (await res.json()) as Record<string, unknown>
  }

  async resolveSubscriptionTenant(
    eventType: 'subscription_preapproval' | 'subscription_authorized_payment' | 'payment',
    dataId: string,
  ): Promise<string | null> {
    try {
      let preapprovalId = dataId

      if (eventType === 'payment') {
        // El cobro de una suscripción llega como `payment` común por el canal
        // global del panel. Se resuelve SÓLO si el pago está ligado a un
        // preapproval (`transaction_data.subscription_id`): una venta suelta de
        // la cuenta master —un QR, un Point— no es de ningún complejo, y una
        // seña vive en la cuenta del complejo, así que acá da 404. En los dos
        // casos `null`, que el caller ignora con 200.
        const pago = await this.mpGet(`/v1/payments/${encodeURIComponent(dataId)}`)
        if (!pago) return null
        const poi = pago.point_of_interaction as
          | { transaction_data?: { subscription_id?: unknown } }
          | undefined
        const suscripcion = poi?.transaction_data?.subscription_id
        if (typeof suscripcion !== 'string' || suscripcion === '') return null
        preapprovalId = suscripcion
      }

      if (eventType === 'subscription_authorized_payment') {
        // El `data.id` es el cobro mensual, no el preapproval: hay que saltar
        // al padre para llegar al external_reference.
        const cobro = await this.mpGet(`/authorized_payments/${encodeURIComponent(dataId)}`)
        if (!cobro) return null
        const padre = cobro.preapproval_id
        if (typeof padre !== 'string' || padre === '') return null
        preapprovalId = padre
      }

      const preapproval = await this.mpGet(`/preapproval/${encodeURIComponent(preapprovalId)}`)
      if (!preapproval) return null

      const ref = preapproval.external_reference
      return typeof ref === 'string' && ref !== '' ? ref : null
    } catch (err) {
      if (err instanceof MpGatewayError) throw err
      throw new MpGatewayError(`Failed to resolve tenant for ${eventType} ${dataId}`, err)
    }
  }

  async getSubscriptionChargeInfo(authorizedPaymentId: string): Promise<GatewayPaymentInfo> {
    // Un cobro de suscripción NO vive en `/v1/payments`. El `data.id` del
    // evento es la FACTURA del mes (`authorized_payment`), y el pago real es
    // otro número, adentro. Verificado contra producción el 2026-08-20 con el
    // cobro real de $100:
    //
    //   GET /v1/payments/7031112147          → 404
    //   GET /authorized_payments/7031112147  → 200, payment.id = 173841538187
    //
    // Con `getPaymentStatus` este camino tiraba 404 en cada intento y el job
    // moría con el cobro ya hecho: el complejo pagaba y la suscripción se
    // quedaba en `trialing` igual.
    const cobro = await this.mpGet(
      `/authorized_payments/${encodeURIComponent(authorizedPaymentId)}`,
    )
    if (!cobro) {
      throw new MpGatewayError(`MP no reconoce el cobro de suscripción ${authorizedPaymentId}`)
    }

    const pago = cobro.payment as { id?: number | string; status?: string } | undefined

    return {
      // El id del PAGO, no el de la factura: es el que `onPaymentApproved`
      // guarda y con el que después se puede rastrear la plata en MP.
      mpPaymentId: pago?.id === undefined ? '' : String(pago.id),
      // El estado lo manda el pago de adentro. El de la factura
      // (`scheduled`/`processed`/`recycling`) describe el ciclo de cobro, no
      // el resultado; sin pago todavía no hay resultado que aplicar, y
      // `pending` es justamente el no-op del handler.
      status: pago?.status === undefined ? 'pending' : mapStatus(pago.status),
      amount: pesosToCents(
        typeof cobro.transaction_amount === 'number' ? cobro.transaction_amount : 0,
      ),
      externalReference:
        typeof cobro.external_reference === 'string' ? cobro.external_reference : '',
      paymentMethodId:
        typeof cobro.payment_method_id === 'string' ? cobro.payment_method_id : 'unknown',
      // Directo del padre, sin tener que deducirlo de
      // `point_of_interaction.transaction_data.subscription_id` como en un
      // pago suelto. `onPaymentApproved` lo usa para verificar que el cobro
      // es del preapproval VIGENTE antes de activar nada.
      preapprovalId: typeof cobro.preapproval_id === 'string' ? cobro.preapproval_id : null,
    }
  }

  async getSubscriptionState(preapprovalId: string): Promise<GatewaySubscriptionState | null> {
    try {
      const raw = await this.mpGet(`/preapproval/${encodeURIComponent(preapprovalId)}`)
      if (!raw) return null

      // `summarized` viene AUSENTE ENTERO cuando el preapproval nunca cobró
      // —no llega como `{charged_quantity: 0}`—. Medido contra la cuenta viva
      // el 2026-08-20 sobre 3 preapprovals reales sin cobros. Si esto se leyera
      // mal, un complejo en prueba se activaría solo sin haber pagado nada.
      const sum = (raw.summarized ?? {}) as Record<string, unknown>
      const conocidos: readonly string[] = ['pending', 'authorized', 'paused', 'cancelled']
      // Ausente en un preapproval creado a mano sin auto_recurring (no debería
      // pasar en producción, pero un 200 sin el campo no debe explotar acá).
      const autoRecurring = raw.auto_recurring as
        | {
            transaction_amount?: unknown
            frequency?: unknown
            frequency_type?: unknown
            start_date?: unknown
          }
        | undefined

      return {
        preapprovalId,
        status: conocidos.includes(String(raw.status))
          ? (raw.status as GatewaySubscriptionState['status'])
          : 'unknown',
        externalReference:
          typeof raw.external_reference === 'string' && raw.external_reference !== ''
            ? raw.external_reference
            : null,
        nextPaymentDate: parseMpDate(raw.next_payment_date),
        chargedQuantity: typeof sum.charged_quantity === 'number' ? sum.charged_quantity : 0,
        lastChargedDate: parseMpDate(sum.last_charged_date),
        lastChargedAmountCents:
          typeof sum.last_charged_amount === 'number'
            ? pesosToCents(sum.last_charged_amount)
            : null,
        // Reuso de checkout pendiente (billing.service.ts): mismo strip que
        // `createPreapproval` — el `init_point` de un preapproval sin plan
        // viene con `&activation=true`, que da 404 en mercadopago.com.ar.
        initPoint: typeof raw.init_point === 'string' ? stripActivationFlag(raw.init_point) : null,
        amountCents:
          typeof autoRecurring?.transaction_amount === 'number'
            ? pesosToCents(autoRecurring.transaction_amount)
            : null,
        frequency: typeof autoRecurring?.frequency === 'number' ? autoRecurring.frequency : null,
        frequencyType:
          typeof autoRecurring?.frequency_type === 'string' ? autoRecurring.frequency_type : null,
        // `start_date` es la fecha del PRIMER cobro que quedó grabada al crear
        // el preapproval. Un checkout pendiente creado antes de que soporte
        // extendiera el trial la tiene vieja: reusarlo cobraría durante la
        // prueba. El reuso la compara contra `resolveFirstChargeAt`.
        startDate: parseMpDate(autoRecurring?.start_date),
        // Identidad del plan: el preapproval no lleva `plan_id`, así que el
        // único vínculo es este texto (`TurnoGol — <plan> (<ciclo>)`).
        reason: typeof raw.reason === 'string' ? raw.reason : null,
      }
    } catch (err) {
      if (err instanceof MpGatewayError) throw err
      throw new MpGatewayError(`Failed to fetch MP preapproval state ${preapprovalId}`, err)
    }
  }

  /**
   * PELIGRO DE PLATA — por qué esto lee antes de escribir.
   *
   * La API de preapproval de MercadoPago REEMPLAZA el objeto `auto_recurring`
   * entero con lo que se le manda. La versión anterior de este método mandaba
   * solo `transaction_amount` + `currency_id`, así que el PUT borraba
   * `frequency`, `frequency_type` y, sobre todo, `start_date`.
   *
   * Consecuencia concreta: un complejo en prueba tiene su preapproval creado
   * con `start_date` al final del trial (fix trial-first-charge). Ajustarle el
   * monto con el PUT viejo le borraba esa fecha y MP le cobraba EN EL ACTO,
   * en medio de la prueba gratis. Con precio por cancha esto dejó de ser
   * hipotético: cada vez que un complejo suma o saca una cancha se pasa por
   * acá.
   *
   * Por eso: GET primero, y se reenvía el `auto_recurring` completo con el
   * monto nuevo. Si el GET no trae la frecuencia, se aborta en vez de
   * adivinar — mandar una frecuencia inventada cambia cada cuánto se le cobra
   * al complejo.
   */
  async updatePreapprovalAmount(
    preapprovalId: string,
    amount: number,
    opts?: { reason?: string },
  ): Promise<void> {
    const preapproval = new PreApproval(this.config)
    try {
      const current = await preapproval.get({ id: preapprovalId })
      // Mismo hueco de tipos que en `getSubscriptionState`: el SDK no declara
      // `start_date`/`end_date` en `AutoRecurringResponse` aunque la API REST
      // los devuelve. Se lee con un cast acotado, no con `any`.
      const recurring = current?.auto_recurring as
        | {
            frequency?: unknown
            frequency_type?: unknown
            currency_id?: unknown
            start_date?: unknown
            end_date?: unknown
          }
        | undefined
      const frequency = typeof recurring?.frequency === 'number' ? recurring.frequency : null
      const frequencyType =
        typeof recurring?.frequency_type === 'string' ? recurring.frequency_type : null
      if (frequency === null || frequencyType === null) {
        throw new MpGatewayError(
          `MP preapproval ${preapprovalId} came back without auto_recurring.frequency; refusing to overwrite it`,
        )
      }
      const startDate = typeof recurring?.start_date === 'string' ? recurring.start_date : null
      const endDate = typeof recurring?.end_date === 'string' ? recurring.end_date : null

      // Checkout `pending` con `start_date` ya pasado (MP lo completa con la
      // fecha de creación): reenviarla da 400 "cannot be a past date" (prod,
      // 2026-10-23: prender Plus en El Vagón, checkout `pending` desde
      // 2026-09-07). Nadie lo autorizó, así que no hay débito que ajustar: si
      // el dueño activa, `subscribe()` arma uno nuevo con el monto del día.
      if (current?.status === 'pending' && startDate && Date.parse(startDate) <= Date.now()) return

      await preapproval.update({
        id: preapprovalId,
        body: {
          ...(opts?.reason ? { reason: opts.reason } : {}),
          // `frequency`/`start_date`/`end_date` no están todos declarados en
          // `AutoRecurringRequest`, pero la API REST los acepta y el SDK
          // reenvía el body tal cual — mismo patrón que `notification_url` en
          // `createPreapproval`.
          auto_recurring: {
            frequency,
            frequency_type: frequencyType,
            transaction_amount: centsToPesos(amount),
            currency_id: typeof recurring?.currency_id === 'string' ? recurring.currency_id : 'ARS',
            // `start_date` es lo que sostiene la prueba gratis. Se reenvía tal
            // cual vino; si MP no lo devuelve, tampoco se manda (el
            // preapproval no tenía fecha futura y cobra al autorizar).
            ...(startDate ? { start_date: startDate } : {}),
            ...(endDate ? { end_date: endDate } : {}),
          } as unknown as NonNullable<
            Parameters<PreApproval['update']>[0]['body']
          >['auto_recurring'],
        },
      })
    } catch (err) {
      if (err instanceof MpGatewayError) throw err
      throw new MpGatewayError(`Failed to update MP preapproval amount ${preapprovalId}`, err)
    }
  }

  async createSaasUpgradePreference(
    input: CreateSaasUpgradePreferenceInput,
  ): Promise<PreferenceResult> {
    const preference = new Preference(this.config)
    const externalRef = buildSaasUpgradeRef(input.tenantId, input.targetPlanId)
    try {
      const res = await preference.create({
        body: {
          items: [
            {
              id: externalRef,
              title: input.description,
              unit_price: centsToPesos(input.amount),
              quantity: 1,
              currency_id: 'ARS',
            },
          ],
          back_urls: {
            success: normalizeUrl(input.returnUrl),
            failure: normalizeUrl(input.returnUrl),
            pending: normalizeUrl(input.returnUrl),
          },
          auto_return: 'approved',
          external_reference: externalRef,
          notification_url: normalizeUrl(input.notificationUrl),
          expires: true,
          expiration_date_to: input.expiresAt.toISOString(),
        },
      })
      if (!res.id || !res.init_point) {
        throw new MpGatewayError('MP returned an empty saas-upgrade preference')
      }
      return {
        preferenceId: res.id,
        initPoint: res.init_point,
        sandboxInitPoint: res.sandbox_init_point ?? res.init_point,
      }
    } catch (err) {
      if (err instanceof MpGatewayError) throw err
      throw new MpGatewayError(
        `Failed to create MP saas-upgrade preference for tenant ${input.tenantId}`,
        err,
      )
    }
  }

  async createSaasPlusPreference(input: CreateSaasPlusPreferenceInput): Promise<PreferenceResult> {
    const preference = new Preference(this.config)
    const externalRef = buildSaasPlusRef(input.tenantId)
    try {
      const res = await preference.create({
        body: {
          items: [
            {
              id: externalRef,
              title: input.description,
              unit_price: centsToPesos(input.amount),
              quantity: 1,
              currency_id: 'ARS',
            },
          ],
          back_urls: {
            success: normalizeUrl(input.returnUrl),
            failure: normalizeUrl(input.returnUrl),
            pending: normalizeUrl(input.returnUrl),
          },
          auto_return: 'approved',
          external_reference: externalRef,
          notification_url: normalizeUrl(input.notificationUrl),
          expires: true,
          expiration_date_to: input.expiresAt.toISOString(),
        },
      })
      if (!res.id || !res.init_point) {
        throw new MpGatewayError('MP returned an empty saas-plus preference')
      }
      return {
        preferenceId: res.id,
        initPoint: res.init_point,
        sandboxInitPoint: res.sandbox_init_point ?? res.init_point,
      }
    } catch (err) {
      if (err instanceof MpGatewayError) throw err
      throw new MpGatewayError(
        `Failed to create MP saas-plus preference for tenant ${input.tenantId}`,
        err,
      )
    }
  }
}
