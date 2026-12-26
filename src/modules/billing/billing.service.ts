import { sql } from 'drizzle-orm'
import type { DbTx } from '@/shared/db/client'
import type { PaymentGateway } from '@/modules/payments/mp-gateway'
import {
  buildSaasPlusRef,
  type CreatePreapprovalInput,
  type GatewaySubscriptionState,
  type PreapprovalResult,
} from '@/modules/payments/payment.types'
import {
  isMpInvalidPayerError,
  isMpAlreadyCancelledPreapprovalError,
} from '@/modules/payments/mp-token-refresh'
import { enqueueTenantOwnerNotification } from '@/modules/notifications/notification.service'
import { insertSystemAuditLog } from '@/shared/db/audit'
import { logger } from '@/shared/lib/logger'
import {
  DowngradeBlockedError,
  InvalidPayerEmailError,
  PlanNotFoundError,
  ReactivateNotAllowedError,
  SubscriptionNotFoundError,
} from './billing.errors'
import {
  PLUS_LIST_MONTHLY_CENTS,
  catalogPricing,
  canQuoteCourtCount,
  computeSubscriptionAmount,
  COURT_COUNT_QUOTE_PREFIX,
  CourtCountQuoteRequiredError,
  effectivePlusCents,
} from './pricing'
import { formatArtDate } from '@/shared/time/art-date'
import {
  resumeTrialAfterCancel,
  transitionToCanceled,
  transitionToExpired,
} from './lifecycle.service'
import { trialLeftAfterCancel } from './trial-resume'
import type {
  BillingCycle,
  CancelResult,
  ChangeBilledCourtsResult,
  InvoiceEntry,
  PlanSummary,
  SubscribeResult,
  SubscriptionState,
  SubscriptionStatus,
} from './billing.types'

/**
 * Orchestration layer between API endpoints and the gateway / lifecycle FSM.
 *
 * Each function is invoked inside `withTenantContext` (the tenant tx is opened
 * by the route wrapper). MP gateway calls happen INSIDE the tx; failures roll
 * back DB state along with the (idempotent) MP-side operations. MP itself is
 * idempotent for repeated `Preapproval.create` only at the HTTP retry layer —
 * we don't retry within a single business call.
 */

export type PlanRow = {
  id: string
  slug: string
  name: string
  /** @deprecated migr. 090/091 — sin techo. Siempre NULL en la fila activa. */
  max_courts: number | null
  /** @deprecated migr. 090/091 — valor de referencia, no fuente de cobro. */
  price_monthly: number
  /** @deprecated migr. 090/091 — valor de referencia, no fuente de cobro. */
  price_annual: number
  price_first_court_cents: number | null
  price_extra_court_cents: number | null
  annual_discount_bps: number | null
}

export type SubRow = {
  status: SubscriptionStatus
  plan_id: string
  plan_slug?: string
  billing_cycle: BillingCycle
  /** Canchas sobre las que esta calculado el cobro vigente (migr. 090). */
  billed_courts: number
  /** Migr. 102 — Plus va en el debito. Es lo unico que lo mete en el monto. */
  plus_enabled: boolean
  /** Precio especial de Plus por mes y complejo (la columna conserva el nombre viejo). NULL = lista. */
  plus_price_per_court_cents: number | null
  /** Baja agendada: el bot sigue hasta aca. */
  plus_access_until: Date | string | null
  /** Cotizacion anual congelada pendiente de pago (van las dos o ninguna). */
  plus_prorate_cents: number | null
  plus_prorate_months: number | null
  /** current_period_end contra el que se cotizo; si cambio (renovo), la cotizacion vencio. */
  plus_prorate_period_end: Date | string | null
  /** Cuando se cotizo: un pago anterior a este instante no la acredita. */
  plus_prorate_quoted_at: Date | string | null
  /** Canchas a las que pasa el cobro en `pending_change_at`. NULL = sin cambio. */
  pending_billed_courts: number | null
  current_period_start: Date | string
  current_period_end: Date | string
  mp_subscription_id: string | null
  mp_payer_email: string | null
  pending_plan_change: string | null
  pending_change_at: Date | string | null
  canceled_at: Date | string | null
  cancellation_reason: string | null
  scheduled_deletion_at: Date | string | null
  dunning_started_at: Date | string | null
  last_payment_failed_at: Date | string | null
  last_payment_at: Date | string | null
}

function toDate(v: Date | string): Date {
  return v instanceof Date ? v : new Date(v)
}

/**
 * La fila de precio vigente. Desde la migr. 091 `plans` tiene UNA sola fila
 * activa (`slug='turnogol'`), asi que el precio ya no se "elige": se resuelve
 * server-side. Sustituye al `planId` que antes viajaba en el request — un
 * `planId` que llega del cliente es superficie de manipulacion sobre plata.
 */
export async function loadActivePlan(tx: DbTx): Promise<PlanRow> {
  const rows = await tx.execute(sql`
    SELECT id, slug, name, max_courts, price_monthly, price_annual,
           price_first_court_cents, price_extra_court_cents, annual_discount_bps
    FROM plans
    WHERE is_active = true
    ORDER BY sort_order
    LIMIT 1
  `)
  const plan = (rows as unknown as Array<PlanRow>)[0]
  if (!plan) throw new PlanNotFoundError('active')
  return plan
}

/**
 * Parametros de precio de una fila de `plans`, validados.
 *
 * Las 3 columnas son nullable en el schema porque las filas legacy
 * (predio/complejo/estadio, `is_active=false` desde la 091) no las tienen. La
 * fila activa SI las tiene: si llegan en NULL, el catalogo esta roto y cobrar
 * un monto inventado seria peor que fallar.
 */
export async function loadSubscriptionPlan(planId: string, tx: DbTx): Promise<PlanRow> {
  const rows = await tx.execute(sql`
    SELECT id, slug, name, max_courts, price_monthly, price_annual,
           price_first_court_cents, price_extra_court_cents, annual_discount_bps
    FROM plans
    WHERE id = ${planId}
    LIMIT 1
  `)
  const plan = (rows as unknown as PlanRow[])[0]
  if (!plan) throw new PlanNotFoundError(planId)
  return plan
}

async function loadCheckoutPlan(sub: SubRow, tx: DbTx): Promise<PlanRow> {
  return sub.plan_slug?.startsWith(COURT_COUNT_QUOTE_PREFIX)
    ? loadSubscriptionPlan(sub.plan_id, tx)
    : loadActivePlan(tx)
}

export function pricingParamsOf(plan: PlanRow) {
  const pricing = catalogPricing({
    slug: plan.slug,
    priceFirstCourtCents: plan.price_first_court_cents,
    priceExtraCourtCents: plan.price_extra_court_cents,
    annualDiscountBps: plan.annual_discount_bps,
  })
  if (!pricing) throw new PlanNotFoundError(plan.id)
  return pricing
}

export function assertCatalogCourtCount(plan: PlanRow, billedCourts: number): void {
  if (!canQuoteCourtCount(billedCourts, pricingParamsOf(plan))) {
    throw new CourtCountQuoteRequiredError()
  }
}

/**
 * Monto que se le cobra a MercadoPago por ciclo, en centavos ARS.
 *
 * Reemplaza a `planAmount()`, que leia un precio fijo de la fila del plan.
 * Ahora el monto es funcion de `billed_courts`: la regla vive en
 * `./pricing.ts` y esta funcion solo le pasa los parametros del catalogo.
 *
 * `plusMonthlyCents` es OBLIGATORIO (0 = sin Plus): el debito lleva el plan
 * MAS Plus, y un caller que lo omita no compila en vez de cobrar de menos.
 * Se arma con `plusCentsOf(sub)`.
 */
export function subscriptionAmount(
  plan: PlanRow,
  billedCourts: number,
  cycle: BillingCycle,
  plusMonthlyCents: number,
): number {
  return computeSubscriptionAmount({
    billedCourts,
    cycle,
    plusMonthlyCents,
    ...pricingParamsOf(plan),
  })
}

/**
 * ¿La cotizacion anual de Plus sigue valiendo? Hay cotizacion Y se hizo contra el
 * periodo vigente: si el anual renovo (`current_period_end` cambio) la cotizacion
 * de "los N meses que faltan" ya no describe nada y hay que recotizar. Un solo
 * criterio para el boton de pago, el link, el panel y la acreditacion.
 */
export function isQuoteCurrent(sub: {
  plus_prorate_cents: number | null
  plus_prorate_period_end: Date | string | null
  current_period_end: Date | string
}): boolean {
  if (sub.plus_prorate_cents === null || sub.plus_prorate_period_end === null) return false
  return toDate(sub.plus_prorate_period_end).getTime() === toDate(sub.current_period_end).getTime()
}

/**
 * Plus por mes que lleva el debito de esta suscripcion. Sale SOLO de las
 * columnas de `tenant_subscriptions` (`plus_enabled` + precio especial), nunca
 * del override del flag `whatsapp_bot`.
 */
export function plusCentsOf(
  sub: Pick<SubRow, 'plus_enabled' | 'plus_price_per_court_cents'>,
): number {
  return effectivePlusCents(sub.plus_enabled, sub.plus_price_per_court_cents)
}

/**
 * Planes activos ordenados (selector de "Activar plan" — Fix 1b). Mismo
 * patrón que `loadPlan`: SQL crudo sobre la tx del caller. `plans` es tabla
 * global sin RLS, así que no depende de que `app.current_tenant_id` esté seteado.
 */
export async function listActivePlans(tx: DbTx, assignedPlanId?: string): Promise<PlanSummary[]> {
  const rows = await tx.execute(sql`
    SELECT id, slug, name, max_courts AS "maxCourts",
           price_monthly AS "priceMonthly", price_annual AS "priceAnnual",
           price_first_court_cents AS "priceFirstCourtCents",
           price_extra_court_cents AS "priceExtraCourtCents",
           annual_discount_bps AS "annualDiscountBps"
    FROM plans
    WHERE ${assignedPlanId ? sql`id = ${assignedPlanId}` : sql`is_active = true`}
    ORDER BY sort_order
  `)
  return rows as unknown as PlanSummary[]
}

export async function loadSub(tenantId: string, tx: DbTx): Promise<SubRow | null> {
  const rows = await tx.execute(sql`
    SELECT status, plan_id, (SELECT slug FROM plans WHERE id = tenant_subscriptions.plan_id) AS plan_slug,
           billing_cycle, billed_courts, pending_billed_courts,
           plus_enabled, plus_price_per_court_cents, plus_access_until,
           plus_prorate_cents, plus_prorate_months,
           plus_prorate_period_end, plus_prorate_quoted_at,
           current_period_start, current_period_end,
           mp_subscription_id, mp_payer_email, pending_plan_change, pending_change_at,
           canceled_at, cancellation_reason, scheduled_deletion_at,
           dunning_started_at, last_payment_failed_at, last_payment_at
    FROM tenant_subscriptions
    WHERE tenant_id = ${tenantId}
    LIMIT 1
  `)
  return (rows as unknown as Array<SubRow>)[0] ?? null
}

/**
 * B5 (🔴 huérfano MP↔DB): mismas columnas y forma de retorno que `loadSub`,
 * pero con `FOR UPDATE` — usada por `subscribe()`/`reactivate()`, que leen el
 * estado, tocan MP (efecto externo irreversible) y recién después escriben.
 * Sin lock, dos llamadas concurrentes sobre el mismo tenant (doble click, o
 * un re-subscribe durante el trial) leen ambas el mismo estado, crean CADA
 * UNA un preapproval en MP, y el UPDATE local solo guarda el último id — el
 * otro preapproval queda huérfano en MP, cobrando sin que la DB lo
 * referencie. El `FOR UPDATE` serializa: la segunda tx bloquea hasta que la
 * primera commitea, y ve el `mp_subscription_id` que la primera dejó. Sin
 * `LIMIT` (tenant_id es único y `FOR UPDATE` + `LIMIT` es frágil); el
 * `[0] ?? null` ya maneja "no hay fila". Mismo patrón que
 * `support.service.ts:loadSubForUpdate`. `loadSub` (lecturas read-only como
 * `getSubscriptionState`) queda intacto — no debe lockear.
 */
export async function loadSubForUpdate(tenantId: string, tx: DbTx): Promise<SubRow | null> {
  const rows = await tx.execute(sql`
    SELECT status, plan_id, (SELECT slug FROM plans WHERE id = tenant_subscriptions.plan_id) AS plan_slug,
           billing_cycle, billed_courts, pending_billed_courts,
           plus_enabled, plus_price_per_court_cents, plus_access_until,
           plus_prorate_cents, plus_prorate_months,
           plus_prorate_period_end, plus_prorate_quoted_at,
           current_period_start, current_period_end,
           mp_subscription_id, mp_payer_email, pending_plan_change, pending_change_at,
           canceled_at, cancellation_reason, scheduled_deletion_at,
           dunning_started_at, last_payment_failed_at, last_payment_at
    FROM tenant_subscriptions
    WHERE tenant_id = ${tenantId}
    FOR UPDATE
  `)
  return (rows as unknown as Array<SubRow>)[0] ?? null
}

/**
 * El dueño del complejo: a quién se le cobra la suscripción (cuando no declaró
 * un email de MercadoPago propio, migr. 078) y a quién le llegan los avisos de
 * facturación.
 *
 * Dos subqueries correlacionadas independientes, cada una con `LIMIT 1` y sin
 * `ORDER BY`, podían devolver el nombre de UN staff y el email de OTRO — y
 * ninguna filtraba por rol, así que el "dueño" podía terminar siendo el
 * encargado (`manager`). Un solo LATERAL con orden determinístico corrige las
 * dos cosas: gana el `admin` más antiguo. El fallback a cualquier staff activo
 * es deliberado — un complejo sin admin activo es un estado roto, pero perder
 * el aviso de facturación encima no ayuda a nadie.
 */
async function loadTenantOwner(
  tenantId: string,
  tx: DbTx,
): Promise<{
  tenantName: string
  ownerName: string | null
  ownerEmail: string | null
  /**
   * Fix trial-first-charge: se suma acá (en vez de una query nueva) para no
   * alterar la secuencia de `tx.execute` que ya cubren
   * `billing-subscribe-orphan-guard.test.ts` / `billing-payer-email.test.ts` /
   * `billing-invalid-payer.test.ts`. `Date | string` porque viene de SQL
   * crudo (mismo patrón que `SubRow.current_period_end`); `null` = tenant sin
   * trial (ya pasó a otro estado, o dato inconsistente).
   */
  trialEndsAt: Date | string | null
} | null> {
  const rows = await tx.execute(sql`
    SELECT t.name AS "tenantName",
           t.trial_ends_at AS "trialEndsAt",
           o."ownerName",
           o."ownerEmail"
    FROM tenants t
    LEFT JOIN LATERAL (
      SELECT su.first_name AS "ownerName", su.email AS "ownerEmail"
      FROM tenant_staff_members tsm
      JOIN staff_users su ON su.id = tsm.staff_user_id
      WHERE tsm.tenant_id = t.id AND tsm.is_active = true
      ORDER BY (tsm.role = 'admin') DESC, tsm.created_at
      LIMIT 1
    ) o ON true
    WHERE t.id = ${tenantId}
    LIMIT 1
  `)
  return (
    (
      rows as unknown as Array<{
        tenantName: string
        ownerName: string | null
        ownerEmail: string | null
        trialEndsAt: Date | string | null
      }>
    )[0] ?? null
  )
}

/**
 * Fix trial-first-charge: cuándo tiene que salir el PRIMER cobro de la
 * suscripción — `undefined` = ya (comportamiento actual), sea porque el
 * trial no existe (dato inconsistente) o porque ya venció. Nunca una fecha
 * pasada: MP no tiene un comportamiento documentado y confirmado para eso
 * (ver decisión), así que directamente no se manda el campo.
 */
function resolveFirstChargeAt(
  trialEndsAt: Date | string | null | undefined,
  now: Date,
): Date | undefined {
  if (!trialEndsAt) return undefined
  const d = toDate(trialEndsAt)
  return d > now ? d : undefined
}

/**
 * Con qué email se le pide el cobro a MercadoPago (migr. 078).
 *
 * MP exige que el `payer_email` del preapproval tenga una cuenta real ("Both
 * payer and collector must be real or test users"), pero NO exige que sea el
 * email con el que la persona entra a TurnoGol — eran dos cosas distintas
 * pegadas. El caso real que lo destapó (prod, 2026-08-19): la dueña había
 * probado TurnoGol como jugadora con el email de su cuenta de MercadoPago, así
 * que ese email ya estaba tomado en `auth.users` y no podía mudarlo a su
 * cuenta de staff — el mensaje de error le pedía exactamente lo que la app le
 * impedía hacer.
 *
 * `mp_payer_email` en NULL (el default de todos los complejos preexistentes)
 * conserva el comportamiento anterior: se cobra al email del dueño.
 */
function resolvePayerEmail(
  sub: Pick<SubRow, 'mp_payer_email'>,
  owner: { ownerEmail: string | null } | null,
): string | null {
  return sub.mp_payer_email ?? owner?.ownerEmail ?? null
}

/**
 * Canchas ONLINE del tenant — mismo criterio que `getCourtCountAndLimit`
 * (court.service.ts): una cancha apagada no genera reservas ni ingresos, así
 * que no debe contar contra el techo de ningún plan. Compartida por
 * `downgrade()` y `subscribe()` para que los dos gates midan exactamente lo
 * mismo (antes de este fix, `subscribe()` no tenía gate alguno).
 */
async function countOnlineCourts(tenantId: string, tx: DbTx): Promise<number> {
  const courtRows = await tx.execute(sql`
    SELECT COUNT(*)::int AS n
    FROM courts
    WHERE tenant_id = ${tenantId} AND status = 'online'
  `)
  return (courtRows as unknown as Array<{ n: number }>)[0]!.n
}

export function computeReturnUrl(): string {
  return `${process.env.APP_URL ?? 'http://localhost:3000'}/settings/facturacion`
}

/**
 * Webhook URL para TODO lo que se cobra por la cuenta MASTER de TurnoGol
 * (suscripción SaaS y proraeo de upgrade), a diferencia de las señas de
 * reserva, que se cobran por el MP del complejo (ADR-004).
 *
 * El `&source=saas` es el discriminador que el handler necesita para elegir
 * la cuenta correcta (TG-P1-MP-02). Sin él, un `payment` de proraeo entra por
 * la rama de seña y se consulta con el token del complejo contra un pago que
 * vive en la cuenta master: MP no lo encuentra y el upgrade nunca se aplica
 * aunque el dueño ya haya pagado. El tipo del evento NO alcanza como
 * discriminador: el proraeo llega como `payment`, igual que una seña.
 *
 * No se confía a ciegas: el handler exige que el `external_reference` del pago
 * efectivamente parsee como referencia de upgrade, y que el tenant que declara
 * la URL coincida con el embebido en esa referencia.
 */
export function computeNotificationUrl(tenantId: string): string {
  return `${process.env.APP_URL ?? 'http://localhost:3000'}/api/webhooks/mercadopago?tenant=${tenantId}&source=saas`
}

/**
 * ENS-23: subscribe() y reactivate() comparten esta llamada a MP. Si el
 * `payer_email` (email del dueño) no tiene cuenta de MercadoPago, MP la
 * rechaza con "Both payer and collector must be real or test users" — sin
 * este catch, un `MpGatewayError` técnico burbujeaba hasta un 500 críptico en
 * `ActivatePlanSection`. Cualquier OTRO error de MP (red, rate limit, etc.)
 * sigue burbujeando sin tocar.
 */
async function createPreapprovalOrThrowFriendly(
  gateway: PaymentGateway,
  input: CreatePreapprovalInput,
): Promise<PreapprovalResult> {
  try {
    return await gateway.createPreapproval(input)
  } catch (err) {
    if (isMpInvalidPayerError(err)) {
      throw new InvalidPayerEmailError(input.tenantId, input.payerEmail)
    }
    throw err
  }
}

/**
 * Si el `mp_subscription_id` que ya tiene el tenant sigue siendo un checkout
 * VIVO y utilizable para este mismo pedido (plan + ciclo), devuelve su
 * `initPoint` en vez de forzar a `subscribe()`/`reactivate()` a cancelarlo y
 * crear uno nuevo.
 *
 * Motivo (medido en producción, 2026-09-16): cada cancelPreapproval dispara un
 * mail de MP "se canceló tu suscripción" al dueño y a la cuenta pagadora. Un
 * dueño que toca "Activar"/"Reactivar" varias veces sin terminar el checkout
 * (mira el precio, vuelve, toca de nuevo) recibía un mail de cancelación por
 * cada intento, en medio de estar tratando de contratar.
 *
 * Reusa solo si TODO coincide con el pedido actual: el preapproval sigue
 * `pending` en MP, es del mismo tenant (`external_reference`), el monto y la
 * frecuencia son EXACTAMENTE los que mandaríamos hoy (`subscriptionAmount`
 * sobre las canchas y el ciclo pedidos) — otra cantidad de canchas u otro
 * ciclo no matchea y cae al camino de siempre. "Camino de siempre"
 * ya NO es cancelar + crear sin condiciones: cuando el plan/ciclo no matchea
 * pero el preapproval anterior sigue `pending` y nunca cobró, tampoco se
 * cancela (ver `isPendingNeverCharged`, más abajo) — mismo motivo, evitar un
 * mail de MP sobre algo que nunca pasó. El estado que consume esta función lo
 * lee `readSubscriptionState` (tolera cualquier falla → `null`); acá ya no se
 * hace ningún GET.
 */
/**
 * ¿El primer cobro grabado en el preapproval pendiente es el que mandaríamos
 * hoy? Un minuto de tolerancia: MP devuelve `start_date` con su propio offset
 * y redondeo, no el string exacto que se mandó.
 *
 * Cobro inmediato (`expected` ausente: reactivación, o trial vencido): MP
 * COMPLETA `start_date` con la fecha de creación aunque no se la mandemos
 * (medido en producción el 2026-09-16: `"2026-09-16T17:38:00.000-04:00"` en un
 * preapproval creado sin el campo). Por eso acá no se exige ausencia sino que
 * esa fecha no sea futura: pasada o de hace un rato también cobra al autorizar.
 * Exigir ausencia hacía que el reuso no se diera NUNCA en la vida real.
 */
function sameFirstCharge(fromMp: Date | null, expected: Date | undefined, now: Date): boolean {
  if (!expected) return !fromMp || fromMp.getTime() <= now.getTime() + 60_000
  if (!fromMp) return false
  return Math.abs(fromMp.getTime() - expected.getTime()) <= 60_000
}

/**
 * GET a MP tolerando cualquier error (MP caído, id que ya no existe): nunca
 * debe propagar y frenar subscribe/reactivate. Un solo golpe a MP por
 * llamada: el resultado alimenta tanto el chequeo de reuso
 * (`reusablePendingCheckout`) como el de "no cancelar un checkout que nunca
 * se pagó" (`isPendingNeverCharged`) — antes cada uno hacía su propio GET.
 */
async function readSubscriptionState(
  preapprovalId: string,
  gateway: PaymentGateway,
): Promise<GatewaySubscriptionState | null> {
  try {
    return await gateway.getSubscriptionState(preapprovalId)
  } catch {
    return null
  }
}

/**
 * ¿El estado ya leído de MP (`readSubscriptionState`, resuelto por el
 * caller) sirve TAL CUAL para el pedido actual (plan + ciclo)? `null` cuando
 * no: no se pudo leer, plan/ciclo/reason/monto distintos, ya no está
 * `pending`, es de otro tenant, o ya cobró algo.
 */
function reusablePendingCheckout(
  state: GatewaySubscriptionState | null,
  amount: number,
  billingCycle: BillingCycle,
  tenantId: string,
  expected: { reason: string; firstChargeAt: Date | undefined; now: Date },
): PreapprovalResult | null {
  if (!state) return null
  if (state.status !== 'pending') return null
  if (state.externalReference !== tenantId) return null

  if (state.amountCents !== amount) return null

  const expectedFrequency = billingCycle === 'annual' ? 12 : 1
  if (state.frequency !== expectedFrequency || state.frequencyType !== 'months') return null

  // El monto solo no alcanza: el preapproval no lleva la cantidad de canchas
  // en ningún campo estructurado. El `reason` ("TurnoGol — N canchas") es el
  // único vínculo, y además es exactamente lo que el pagador vio.
  if (state.reason !== expected.reason) return null

  // Fix trial-first-charge, parte 2: el `start_date` viejo del checkout
  // pendiente puede ser ANTERIOR al fin del trial de hoy — soporte pudo
  // extenderlo (`extendTrial`) después de aquel intento. Reusarlo cobraría
  // durante la prueba, que es justo lo que ese fix prohíbe.
  if (!sameFirstCharge(state.startDate ?? null, expected.firstChargeAt, expected.now)) return null

  // `pending` no debería tener cobros, pero si MP alguna vez devuelve esa
  // combinación, reusar sería mandar al dueño a pagar algo ya cobrado.
  if (state.chargedQuantity > 0) return null

  const initPoint = state.initPoint
  if (!initPoint) return null

  return { preapprovalId: state.preapprovalId, initPoint }
}

/**
 * "Checkout pendiente que nunca cobró" (medido en prod 2026-09-16): cancelarlo
 * solo para pedir uno nuevo dispara el mail "se canceló tu suscripción" de MP
 * sin que haya pasado nada — nadie pagó, nadie perdió acceso. `subscribe()`/
 * `reactivate()` lo dejan vivo en MP en vez de cancelarlo (huérfano
 * DELIBERADO, distinto del huérfano B5 de `loadSubForUpdate`: ese es
 * concurrencia no vista, este es un id que sí vemos y elegimos no tocar) y
 * registran el id en el audit (`leftPendingMpSubscriptionId`) para forense.
 * No exige que el plan/ciclo/monto matcheen el pedido actual — a diferencia
 * de `reusablePendingCheckout`, acá no importa si serviría para ESTE pedido,
 * solo si tocarlo sería gratuito para el dueño (nunca lo fue: sigue pending,
 * nadie pagó). El riesgo que esto abre —alguien paga ese link viejo más
 * tarde— lo cierra `dunning.service.ts:onPaymentApproved` cancelando el
 * huérfano si llega a cobrar.
 */
function isPendingNeverCharged(state: GatewaySubscriptionState | null, tenantId: string): boolean {
  return (
    state !== null &&
    state.status === 'pending' &&
    state.externalReference === tenantId &&
    state.chargedQuantity === 0
  )
}

/**
 * ¿El `mp_subscription_id` de un complejo en prueba NO es un débito vivo? O
 * sea: un checkout que el dueño nunca pagó, o uno que MP ya dio por cancelado.
 *
 * Tener un preapproval creado no es tener la tarjeta cargada. "Activar plan"
 * crea el preapproval ANTES del checkout, así que un dueño que abrió el link y
 * no pagó quedaba con el id guardado y la pantalla lo trataba como suscripto:
 * sin botón para pagar, y el aviso "ya hay una suscripción creada". Caso real:
 * un preapproval `pending` desde hacía semanas, sin cobros, y un dueño que así
 * no tenía forma de cargar la tarjeta antes de que venciera su prueba.
 *
 * Si MP no responde devuelve `false`: la pantalla se queda como estaba, sin
 * ofrecer un segundo checkout sobre un débito que podría estar vivo.
 */
export async function isTrialCheckoutUnpaid(
  tenantId: string,
  preapprovalId: string,
  gateway: PaymentGateway,
): Promise<boolean> {
  const state = await readSubscriptionState(preapprovalId, gateway)
  if (state === null || state.externalReference !== tenantId) return false
  return isPendingNeverCharged(state, tenantId) || state.status === 'cancelled'
}

/**
 * `billed_courts` nunca puede quedar por debajo de las canchas PRENDIDAS.
 *
 * Con bandas, el gate impedia elegir un plan cuyo techo fuera menor a las
 * canchas online. Con precio por cancha no hay techo, pero el piso sigue
 * existiendo por la misma razon de siempre (comentario de
 * `canchas/actions.ts:toggleStatus`): sin esto, apagar canchas, bajar la
 * cuota y volver a prenderlas deja al complejo operando de mas y pagando de
 * menos. El numero llega del cliente, asi que se valida server-side siempre.
 */
function assertBilledCourtsCoverOnline(
  tenantId: string,
  billedCourts: number,
  onlineCourts: number,
): void {
  if (!Number.isInteger(billedCourts) || billedCourts < 1) {
    throw new DowngradeBlockedError(tenantId, onlineCourts, billedCourts)
  }
  if (billedCourts < onlineCourts) {
    throw new DowngradeBlockedError(tenantId, onlineCourts, billedCourts)
  }
}

/**
 * Lo que el pagador ve en MercadoPago. Es ademas el unico vinculo entre un
 * preapproval y la cantidad de canchas que representa (MP no tiene un campo
 * estructurado para eso), asi que `reusablePendingCheckout` lo compara.
 */
export function billingReason(
  billedCourts: number,
  cycle: BillingCycle,
  plusMonthlyCents: number,
): string {
  const canchas = billedCourts === 1 ? '1 cancha' : `${billedCourts} canchas`
  // Sin Plus el texto queda IDENTICO al de antes: el reuso de checkouts
  // pendientes compara el `reason` con el que ya esta grabado en MP.
  const plus = plusMonthlyCents !== 0 ? ' + Asistente de WhatsApp' : ''
  return `TurnoGol — ${canchas}${plus} (${cycle === 'annual' ? 'anual' : 'mensual'})`
}

// ─── subscribe ──────────────────────────────────────────────────────────────

export async function subscribe(
  tenantId: string,
  billedCourts: number,
  billingCycle: BillingCycle,
  gateway: PaymentGateway,
  tx: DbTx,
  now: Date = new Date(),
): Promise<SubscribeResult> {
  // Fix D4-A1 (mismo patrón que mp-webhook.handler.ts, hallazgo 🟢10 auditoría
  // 2026-09-16): esta primera lectura es SIN lock (`loadSub`, no
  // `loadSubForUpdate`). El GET de `readSubscriptionState` de más abajo
  // puede tardar hasta 8s (24s si dispara refresh de token OAuth, ver
  // mp-oauth.ts) — antes corría sosteniendo el `FOR UPDATE`, bloqueando
  // cualquier otra tx sobre esta misma fila (otro subscribe/reactivate
  // concurrente, o el webhook procesando un cobro de este tenant) durante todo
  // ese tiempo. El camino de reuso no crea ni cancela nada en MP (ver el CAS
  // más abajo), así que no necesita el lock; el camino de cancelar+crear sí
  // (B5, huérfano MP↔DB) — por eso vuelve a leer CON lock recién antes de
  // tocar MP con un efecto que hay que serializar de verdad.
  const sub = await loadSub(tenantId, tx)
  if (!sub) throw new SubscriptionNotFoundError(tenantId)
  if (sub.status !== 'trialing') {
    throw new ReactivateNotAllowedError(tenantId, sub.status)
  }

  const plan = await loadCheckoutPlan(sub, tx)
  const planId = plan.id

  // El gate cambió de sentido con el precio por cancha (migr. 090/091): ya no
  // hay techo que respetar, pero sigue sin poder facturarse por MENOS canchas
  // de las que el complejo tiene prendidas — eso sería operar de más pagando
  // de menos, que es exactamente para lo que existía el gate viejo.
  // `billedCourts` llega del cliente, así que se valida server-side siempre.
  const courtCount = await countOnlineCourts(tenantId, tx)
  assertBilledCourtsCoverOnline(tenantId, billedCourts, courtCount)

  const owner = await loadTenantOwner(tenantId, tx)
  let payerEmail = resolvePayerEmail(sub, owner)
  if (!payerEmail) {
    throw new SubscriptionNotFoundError(tenantId)
  }

  const plusCents = plusCentsOf(sub)
  const amount = subscriptionAmount(plan, billedCourts, billingCycle, plusCents)
  const reason = billingReason(billedCourts, billingCycle, plusCents)
  // Fix trial-first-charge: elegir plan no puede sacar plata antes de que
  // termine la prueba. Se calcula ACÁ para que el reuso compare contra la
  // misma fecha que mandaría un preapproval nuevo.
  const firstChargeAt = resolveFirstChargeAt(owner?.trialEndsAt, now)

  // Fix "no cancelar un checkout que nunca se pagó" (medido en prod
  // 2026-09-16): un solo GET acá arriba — su resultado alimenta el chequeo de
  // reuso de ESTE pedido (`reusablePendingCheckout`) y, más abajo, el de "vale
  // la pena cancelar el `mp_subscription_id` previo" (`isPendingNeverCharged`).
  // `checkedPreapprovalId`/`checkedState` quedan en el scope de la función:
  // el bloque de cancelar+crear de más abajo (ya con el lock real) los compara
  // contra `lockedSub.mp_subscription_id` para saber si siguen describiendo el
  // mismo preapproval.
  let checkedPreapprovalId: string | null = null
  let checkedState: GatewaySubscriptionState | null = null
  if (sub.mp_subscription_id) {
    checkedPreapprovalId = sub.mp_subscription_id
    checkedState = await readSubscriptionState(checkedPreapprovalId, gateway)
    const reused = reusablePendingCheckout(checkedState, amount, billingCycle, tenantId, {
      reason,
      firstChargeAt,
      now,
    })
    if (reused) {
      // CAS: solo pisa plan/ciclo si `mp_subscription_id` sigue siendo el que
      // vimos en la lectura SIN lock de arriba. 0 filas = otra tx ganó la
      // carrera mientras esperábamos la respuesta de MP (canceló/reemplazó el
      // preapproval) — el `checkoutUrl` que reusaríamos ya no sirve, así que
      // NO se devuelve: cae al camino de abajo con estado fresco.
      const reuseUpdate = await tx.execute(sql`
        UPDATE tenant_subscriptions
        SET plan_id = ${planId},
            billing_cycle = ${billingCycle}::billing_cycle,
            billed_courts = ${billedCourts},
            pending_billed_courts = NULL,
            pending_change_at = NULL,
            updated_at = NOW()
        WHERE tenant_id = ${tenantId} AND mp_subscription_id = ${sub.mp_subscription_id}
          AND plan_id = ${sub.plan_id}
          AND plus_enabled = ${sub.plus_enabled}
          AND plus_price_per_court_cents IS NOT DISTINCT FROM ${sub.plus_price_per_court_cents}::int
        RETURNING tenant_id
      `)
      if ((reuseUpdate as unknown as Array<{ tenant_id: string }>).length > 0) {
        await insertSystemAuditLog(tx, {
          tenantId,
          action: 'subscription.checkout_reused',
          resourceType: 'tenant_subscription',
          resourceId: tenantId,
          metadata: { planId, billedCourts, billingCycle, mpSubscriptionId: reused.preapprovalId },
        })
        return { checkoutUrl: reused.initPoint, preapprovalId: reused.preapprovalId }
      }
    }
  }

  // B5 (🔴 huérfano MP↔DB): un `mp_subscription_id` previo significa que un
  // subscribe anterior (re-subscribe durante el trial, o el perdedor de una
  // carrera concurrente ahora serializada por el `FOR UPDATE` de
  // `loadSubForUpdate`) ya dejó un preapproval vivo en MP. Sin cancelarlo,
  // pedir uno nuevo lo pisa en la DB sin apagarlo — queda huérfano cobrando.
  // Si llegamos acá, `reusablePendingCheckout` ya descartó que el preapproval
  // previo sirva tal cual (Fix "reuso-checkout-pendiente"), o el CAS de arriba
  // detectó que ese descarte ya no aplica contra el estado actual.
  //
  // Recién ACÁ se pide el lock real: nada de lo de arriba hizo un efecto en MP
  // que haya que deshacer, así que no hacía falta serializarlo.
  const lockedSub = await loadSubForUpdate(tenantId, tx)
  if (!lockedSub) throw new SubscriptionNotFoundError(tenantId)
  // Otra activación puede haber guardado el mismo catálogo mientras esperábamos
  // el lock. Una cotización distinta sí invalida el cálculo de este pedido.
  if (lockedSub.plan_id !== sub.plan_id && lockedSub.plan_id !== planId) {
    throw new ReactivateNotAllowedError(tenantId, 'pricing_changed')
  }
  if (lockedSub.status !== 'trialing') {
    throw new ReactivateNotAllowedError(tenantId, lockedSub.status)
  }
  // `mp_payer_email` pudo cambiar entre la lectura sin lock y acá.
  payerEmail = resolvePayerEmail(lockedSub, owner)
  if (!payerEmail) {
    throw new SubscriptionNotFoundError(tenantId)
  }
  // Plus tambien pudo cambiar en el medio (el interruptor de super-admin): el
  // monto que se manda a MP sale de la fila lockeada, no de la lectura de arriba.
  const lockedPlusCents = plusCentsOf(lockedSub)
  const createAmount = subscriptionAmount(plan, billedCourts, billingCycle, lockedPlusCents)
  const createReason = billingReason(billedCourts, billingCycle, lockedPlusCents)

  // Fix "no cancelar un checkout que nunca se pagó": si el preapproval que hay
  // que reemplazar es EXACTAMENTE el que se leyó sin lock (nadie ganó una
  // carrera en el medio) y ese estado es un `pending` sin cobros de este
  // tenant, cancelarlo no evita nada real — solo dispara el mail de MP. Se
  // deja vivo y se registra para forense (`leftPendingMpSubscriptionId` en el
  // audit de abajo); el riesgo de que alguien lo pague después lo cierra
  // `dunning.service.ts:onPaymentApproved`. Cualquier otro caso —el GET falló,
  // ya cobró, es de otro tenant, ya no está `pending`, o el id cambió entre
  // las dos lecturas— cancela EXACTAMENTE como antes, tolerando "ya estaba
  // cancelado en MP" (`isMpAlreadyCancelledPreapprovalError`); cualquier otro
  // error aborta el subscribe entero.
  let leftPendingMpSubscriptionId: string | undefined
  if (lockedSub.mp_subscription_id) {
    if (
      lockedSub.mp_subscription_id === checkedPreapprovalId &&
      isPendingNeverCharged(checkedState, tenantId)
    ) {
      leftPendingMpSubscriptionId = lockedSub.mp_subscription_id
    } else {
      try {
        await gateway.cancelPreapproval(lockedSub.mp_subscription_id)
      } catch (err) {
        if (!isMpAlreadyCancelledPreapprovalError(err)) throw err
      }
    }
  }

  const preapproval = await createPreapprovalOrThrowFriendly(gateway, {
    tenantId,
    payerEmail,
    amount: createAmount,
    frequency: billingCycle,
    planId,
    reason: createReason,
    returnUrl: computeReturnUrl(),
    notificationUrl: computeNotificationUrl(tenantId),
    // Fix trial-first-charge: elegir plan no puede sacar plata antes de que
    // termine la prueba (decisión del dueño). `undefined` = trial vencido o
    // inconsistente → cobra de inmediato, igual que antes de este fix.
    firstChargeAt,
  })

  await tx.execute(sql`
    UPDATE tenant_subscriptions
    SET plan_id = ${planId},
        billing_cycle = ${billingCycle}::billing_cycle,
        billed_courts = ${billedCourts},
        pending_billed_courts = NULL,
        pending_change_at = NULL,
        mp_subscription_id = ${preapproval.preapprovalId},
        updated_at = NOW()
    WHERE tenant_id = ${tenantId}
  `)

  await insertSystemAuditLog(tx, {
    tenantId,
    action: 'subscription.subscribe_initiated',
    resourceType: 'tenant_subscription',
    resourceId: tenantId,
    metadata: {
      planId,
      billedCourts,
      billingCycle,
      mpSubscriptionId: preapproval.preapprovalId,
      ...(leftPendingMpSubscriptionId ? { leftPendingMpSubscriptionId } : {}),
    },
  })

  return {
    checkoutUrl: preapproval.initPoint,
    preapprovalId: preapproval.preapprovalId,
  }
}

// ─── cambiar la cantidad de canchas facturadas ──────────────────────────────

/**
 * Sube o baja las canchas por las que se cobra. Reemplaza a `upgrade()` y
 * `downgrade()`, que existían porque el precio venía en bandas discretas.
 *
 * Con precio por cancha (decisión 2026-09-17, P4) **ningún cambio se cobra
 * prorrateado en el medio del período**: lo que queda del mes en curso va sin
 * cargo y la cuota nueva arranca en el próximo cobro, en los dos sentidos. Por
 * eso desapareció toda la maquinaria de proraeo: no hay Preference de cobro
 * único, no hay webhook de upgrade acreditado, no hay pago que pueda quedar
 * huérfano si el CAS no matchea.
 *
 * Dos caminos según el estado:
 *
 * - `trialing`: todavía no se cobró un peso, así que el cambio se aplica YA.
 *   Si el complejo ya pasó por el checkout (tiene `mp_subscription_id`), hay
 *   que ajustar el monto del preapproval — sin tocar su `start_date`, que es
 *   lo que mantiene la prueba intacta (ver `updatePreapprovalAmount`).
 * - `active`: se agenda para `current_period_end` y lo aplica el sweep diario
 *   (`dunning-retry.worker.ts`), que es el único lugar donde el monto de MP se
 *   mueve para una suscripción que ya cobra.
 *
 * Un cambio pendiente se pisa sin drama: no tiene plata asociada, así que la
 * última decisión del dueño es la que vale.
 */
export async function changeBilledCourts(
  tenantId: string,
  targetBilledCourts: number,
  gateway: PaymentGateway,
  tx: DbTx,
): Promise<ChangeBilledCourtsResult> {
  // B5 (huérfano MP↔DB): lectura lockeada, igual que `cancel()`/`subscribe()`.
  const sub = await loadSubForUpdate(tenantId, tx)
  if (!sub) throw new SubscriptionNotFoundError(tenantId)
  if (sub.status !== 'active' && sub.status !== 'trialing') {
    throw new ReactivateNotAllowedError(tenantId, sub.status)
  }

  const onlineCourts = await countOnlineCourts(tenantId, tx)
  assertBilledCourtsCoverOnline(tenantId, targetBilledCourts, onlineCourts)

  const plan = await loadSubscriptionPlan(sub.plan_id, tx)
  if (sub.status !== 'trialing' || sub.mp_subscription_id) {
    assertCatalogCourtCount(plan, targetBilledCourts)
  }
  const appliesAt = toDate(sub.current_period_end)

  // ── Trial: se aplica ya, no hay cobro de por medio ───────────────────────
  if (sub.status === 'trialing') {
    const updated = await tx.execute(sql`
      UPDATE tenant_subscriptions
      SET billed_courts = ${targetBilledCourts},
          pending_billed_courts = NULL,
          pending_change_at = NULL,
          updated_at = NOW()
      WHERE tenant_id = ${tenantId} AND status = 'trialing'
      RETURNING mp_subscription_id
    `)
    const row = (updated as unknown as Array<{ mp_subscription_id: string | null }>)[0]
    if (!row) throw new SubscriptionNotFoundError(tenantId)

    await insertSystemAuditLog(tx, {
      tenantId,
      action: 'subscription.billed_courts_changed',
      resourceType: 'tenant_subscription',
      resourceId: tenantId,
      metadata: {
        from: sub.billed_courts,
        to: targetBilledCourts,
        appliedImmediately: true,
        reason: 'trialing',
      },
    })

    // MP último: si falla, la tx entera rollbackea y la DB no queda diciendo
    // una cosa mientras el preapproval dice otra. `updatePreapprovalAmount`
    // preserva `start_date`, así que el primer cobro sigue cayendo al final de
    // la prueba.
    if (row.mp_subscription_id) {
      // Plus sale de la fila lockeada de arriba (`loadSubForUpdate`).
      const plusCents = plusCentsOf(sub)
      await gateway.updatePreapprovalAmount(
        row.mp_subscription_id,
        subscriptionAmount(plan, targetBilledCourts, sub.billing_cycle, plusCents),
        { reason: billingReason(targetBilledCourts, sub.billing_cycle, plusCents) },
      )
    }

    return {
      applied: true,
      appliesAt: null,
      billedCourts: targetBilledCourts,
      previousBilledCourts: sub.billed_courts,
    }
  }

  // ── Activa: se agenda para el cierre del período ──────────────────────────
  // Volver a la cantidad actual = cancelar el cambio pendiente.
  const pending = targetBilledCourts === sub.billed_courts ? null : targetBilledCourts

  await tx.execute(sql`
    UPDATE tenant_subscriptions
    SET pending_billed_courts = ${pending},
        pending_change_at = CASE WHEN ${pending}::int IS NULL THEN NULL ELSE current_period_end END,
        pending_plan_change = NULL,
        updated_at = NOW()
    WHERE tenant_id = ${tenantId} AND status = 'active'
  `)

  await insertSystemAuditLog(tx, {
    tenantId,
    action: 'subscription.billed_courts_scheduled',
    resourceType: 'tenant_subscription',
    resourceId: tenantId,
    metadata: {
      from: sub.billed_courts,
      to: targetBilledCourts,
      appliesAt: appliesAt.toISOString(),
      canceled: pending === null,
    },
  })

  return {
    applied: false,
    appliesAt,
    billedCourts: targetBilledCourts,
    previousBilledCourts: sub.billed_courts,
  }
}

// ─── cancel (voluntary) ─────────────────────────────────────────────────────

export async function cancel(
  tenantId: string,
  reason: string,
  gateway: PaymentGateway,
  tx: DbTx,
): Promise<CancelResult> {
  // B5 (🔴 huérfano MP↔DB, causa raíz): `loadSub` (SIN lock) dejaba leer acá
  // un `mp_subscription_id` STALE — si un `subscribe()`/`reactivate()`
  // concurrente (que SÍ locquea con `loadSubForUpdate`) escribía un
  // preapproval nuevo entre esta lectura y el UPDATE de limpieza de abajo, el
  // `canceledMpSubscriptionId` capturado acá quedaba apuntando al preapproval
  // VIEJO; `cancelPreapproval` cancelaba el viejo (ya cancelado por el otro
  // lado) y el UPDATE de limpieza pisaba `mp_subscription_id` a NULL sin
  // cancelar el NUEVO — huérfano vivo en MP, cobrando sin referencia en la
  // DB. `loadSubForUpdate` serializa: esta tx sostiene el lock desde acá
  // hasta el commit, así que `sub.mp_subscription_id` (y todo lo que se
  // deriva de él, incluido `transitionToCanceled` más abajo) siempre refleja
  // el último estado escrito, gane quien gane la carrera.
  const sub = await loadSubForUpdate(tenantId, tx)
  if (!sub) throw new SubscriptionNotFoundError(tenantId)

  const canceledMpSubscriptionId = sub.mp_subscription_id

  // B1 (🔴 divergencia MP↔DB): la FSM corre PRIMERO, antes de tocar MP. Si el
  // tenant está en un estado no cancelable (ej. `blocked` — el sweep de
  // dunning no limpia `mp_subscription_id`), `transitionToCanceled` tira acá
  // y `cancelPreapproval` NUNCA se llama: MP queda intacto, sin divergencia.
  // Si el estado sí es cancelable pero el gateway falla más abajo, la
  // atomicidad ("todo o nada") ya no depende del orden de llamadas sino del
  // rollback de la tx del caller: este UPDATE se deshace junto con todo lo
  // demás.
  const { accessUntil, accessEnded } = await transitionToCanceled(tenantId, reason, tx)

  if (canceledMpSubscriptionId) {
    // Mismo riesgo menor que `reactivate()` (R5 lo señaló, ver Fix 1 más
    // abajo): improbable acá (nadie más cancela el preapproval de este
    // tenant entre lecturas), pero tolerar "ya estaba cancelado en MP" tiene
    // costo cero y evita que una baja voluntaria reintentada por el dueño
    // (ej. doble click, timeout de red en el primer intento que sí llegó a
    // MP) quede trabada en el mismo error 400 que R2-2.
    try {
      await gateway.cancelPreapproval(canceledMpSubscriptionId)
    } catch (err) {
      if (!isMpAlreadyCancelledPreapprovalError(err)) throw err
    }

    // Fix 2a (R2 🔴, mitad 1 de "un pago en vuelo no deshace una baja
    // voluntaria"): sin esto, un pago del preapproval VIEJO (cancelado
    // arriba, pero autorizado por MP antes del cancel — "en vuelo") que
    // llega tarde vía webhook encontraría `mp_subscription_id` todavía
    // apuntando a él y `onPaymentApproved` (dunning.service.ts, Fix 2b) lo
    // tomaría como "la suscripción actual" y reactivaría solo, sin que el
    // dueño lo haya pedido (viola ENS-25/26, Res. 424/2020).
    // `transitionToCanceled` (lifecycle.service.ts) ya audita
    // 'tenant.canceled' con {reason}; ese archivo queda fuera del alcance de
    // este fix, así que este es un UPDATE + audit log SEGUNDO y dedicado —
    // misma tx que `transitionToCanceled` arriba (todo-o-nada por rollback).
    // El `WHERE status = 'canceled'` sigue siendo correcto: para cuando se
    // llega acá, `transitionToCanceled` ya dejó el status en 'canceled'.
    // Preserva el id cancelado en el audit trail antes de borrarlo.
    await tx.execute(sql`
      UPDATE tenant_subscriptions
      SET mp_subscription_id = NULL, updated_at = NOW()
      WHERE tenant_id = ${tenantId} AND status = 'canceled'
    `)
    await insertSystemAuditLog(tx, {
      tenantId,
      action: 'subscription.mp_preapproval_cleared',
      resourceType: 'tenant_subscription',
      resourceId: tenantId,
      metadata: { canceledMpSubscriptionId },
    })
  }

  // P5: "si se da de baja el plan, Plus se va con él". Misma tx que la FSM de
  // arriba. NO apaga el bot ya: sigue hasta el fin del período pago
  // (`plus_access_until`), y lo apaga el barrido diario (`expirePlusAccess`).
  // Tampoco llama a MP: el preapproval se cancela entero justo arriba.
  // `reactivate()` NO lo devuelve: lo vuelve a prender TurnoGol (P2).
  // Una cotización anual pendiente también se descarta (ya no hay plan pago al
  // que sumarle Plus); el precio especial se conserva solo si Plus estaba en el
  // débito.
  if (sub.plus_enabled || sub.plus_prorate_cents !== null) {
    await tx.execute(sql`
      UPDATE tenant_subscriptions
      SET plus_access_until = CASE WHEN plus_enabled THEN current_period_end ELSE plus_access_until END,
          plus_price_per_court_cents = CASE WHEN plus_enabled THEN plus_price_per_court_cents ELSE NULL END,
          plus_enabled = false,
          plus_prorate_cents = NULL,
          plus_prorate_months = NULL,
          plus_prorate_period_end = NULL,
          plus_prorate_quoted_at = NULL,
          updated_at = NOW()
      WHERE tenant_id = ${tenantId}
    `)
    await insertSystemAuditLog(tx, {
      tenantId,
      action: 'plus.end_scheduled',
      resourceType: 'tenant_subscription',
      resourceId: tenantId,
      metadata: {
        by: 'plan_canceled',
        wasBilled: sub.plus_enabled,
        accessUntil: sub.plus_enabled ? accessUntil.toISOString() : null,
      },
    })
  }

  // Sin acceso por delante (prueba vencida esperando el primer cobro, o mora):
  // pasa directo a plan no activo. Dejarlo `canceled` con el período vencido
  // escondía la ficha pública entera hasta el barrido del día siguiente.
  if (accessEnded) await transitionToExpired(tenantId, 'cancel_period_ended', tx)

  const owner = await loadTenantOwner(tenantId, tx)
  if (owner) {
    await enqueueTenantOwnerNotification(
      {
        tenantId,
        templateName: 'subscription_canceled',
        triggerEvent: 'subscription.cancel',
        content: {
          ownerName: owner.ownerName ?? '',
          tenantName: owner.tenantName,
          accessUntil: formatArtDate(accessUntil),
          accessEnded,
        },
      },
      tx,
      { onlyRole: 'admin' },
    )
  }

  return { accessUntil }
}

// ─── reactivate (canceled/churned/suspended/blocked, before deletion_at) ────

/**
 * `/reactivar` abierta en otra pestaña después de autorizar el débito: activar de
 * nuevo lo cancelaría en MP para crear uno sin autorizar. Si MP no responde
 * también se corta: puede estar vivo.
 */
async function assertNoLiveTrialDebit(
  tenantId: string,
  sub: Pick<SubRow, 'mp_subscription_id'>,
  gateway: PaymentGateway,
): Promise<void> {
  if (!sub.mp_subscription_id) return
  if (await isTrialCheckoutUnpaid(tenantId, sub.mp_subscription_id, gateway)) return
  throw new ReactivateNotAllowedError(tenantId, 'trialing_with_debit')
}

export async function reactivate(
  tenantId: string,
  billedCourts: number,
  billingCycle: BillingCycle,
  gateway: PaymentGateway,
  tx: DbTx,
  now: Date = new Date(),
): Promise<SubscribeResult> {
  // Fix D4-A1 — mismo criterio que `subscribe()` (ver ese comentario): esta
  // primera lectura es SIN lock. El GET de `readSubscriptionState` no debe
  // sostener el `FOR UPDATE` mientras espera a MP.
  const sub = await loadSub(tenantId, tx)
  if (!sub) throw new SubscriptionNotFoundError(tenantId)

  // Ya retomó la prueba y vuelve a tocar "Reactivar" (volvió atrás desde Mercado
  // Pago, u otra pestaña): es la misma activación, que reusa el checkout abierto.
  if (sub.status === 'trialing') {
    await assertNoLiveTrialDebit(tenantId, sub, gateway)
    return subscribe(tenantId, billedCourts, billingCycle, gateway, tx, now)
  }

  // ENS-20: se suman `suspended` y `blocked` — docs/producto/plan-y-suscripcion.md los clasifica como
  // "Reintento manual" y "Re-activación" respectivamente, así que necesitan el
  // mismo botón de "pagar ahora" que ya tenían canceled/churned.
  // `trial_expired` es el estado del que no paga, así que es el origen más común
  // de "activar el plan" (docs/producto/plan-y-suscripcion.md).
  // `free` es el alias viejo hasta migrar las filas.
  //
  // `past_due` (decisión del 2026-12-19: pagar con otra tarjeta desde el primer
  // rechazo). Antes quedaba afuera porque el débito viejo sigue vivo y Mercado
  // Pago lo reintenta solo. El riesgo de doble cobro está acotado por dos cosas
  // que ya existen: el bloque de abajo cancela el débito viejo en MP ANTES de
  // crear el nuevo (MP deja de reintentarlo), y si un reintento que ya estaba
  // en vuelo igual se aprueba, `onPaymentApproved` ve que no es el débito
  // vigente (`preapprovalIdMatches`), no reactiva por él, lo cancela y avisa
  // para devolverlo a mano. Lo que reactiva el plan es el cobro del débito
  // nuevo (`transitionToActiveFromAny` ya acepta `past_due`).
  const allowed: SubscriptionStatus[] = [
    'past_due',
    'canceled',
    'churned',
    'suspended',
    'blocked',
    'trial_expired',
    'free',
  ]
  if (!allowed.includes(sub.status)) {
    throw new ReactivateNotAllowedError(tenantId, sub.status)
  }
  if (sub.scheduled_deletion_at && toDate(sub.scheduled_deletion_at) <= now) {
    throw new ReactivateNotAllowedError(tenantId, `${sub.status}_past_deletion`)
  }

  const plan = await loadCheckoutPlan(sub, tx)
  const planId = plan.id
  const onlineCourts = await countOnlineCourts(tenantId, tx)
  assertBilledCourtsCoverOnline(tenantId, billedCourts, onlineCourts)

  const owner = await loadTenantOwner(tenantId, tx)
  // Se dio de baja en prueba y vuelve con días por delante: retoma la prueba y
  // activa como cualquier complejo en prueba, con el primer cobro al terminarla.
  // Diferir el cobro dejándolo `canceled` no alcanza: el barrido lo pasaría a
  // plan no activo justo antes de que MP cobre, sin los días de margen.
  if (
    trialLeftAfterCancel(
      { status: sub.status, lastPaymentAt: sub.last_payment_at },
      owner?.trialEndsAt,
      now,
    )
  ) {
    // Bajo lock: con dos pedidos a la vez, el segundo ya lo encuentra en
    // `trialing` y sigue de largo, en vez de fallar por una transición repetida.
    const fresh = await loadSubForUpdate(tenantId, tx)
    // Savepoint: la ruta atrapa los errores de `subscribe()` (mail pagador
    // inválido, cotización) y responde, así que la tx se commitea igual. Sin
    // esto, la baja quedaba deshecha sin que el dueño autorizara ningún débito.
    return tx.transaction(async (sp) => {
      if (fresh?.status === 'canceled') await resumeTrialAfterCancel(tenantId, sp)
      else if (fresh) await assertNoLiveTrialDebit(tenantId, fresh, gateway)
      return subscribe(tenantId, billedCourts, billingCycle, gateway, sp, now)
    })
  }
  let payerEmail = resolvePayerEmail(sub, owner)
  if (!payerEmail) throw new SubscriptionNotFoundError(tenantId)

  const plusCents = plusCentsOf(sub)
  const amount = subscriptionAmount(plan, billedCourts, billingCycle, plusCents)
  // Acá ya no queda prueba por delante (eso salió arriba): el cobro sale ya, sin
  // `firstChargeAt`. El reuso exige que el pendiente tampoco tenga
  // fecha futura grabada.
  const reason = `${billingReason(billedCourts, billingCycle, plusCents)} — reactivación`

  // Fix "no cancelar un checkout que nunca se pagó" — mismo criterio que
  // `subscribe()` (ver ese comentario): un solo GET, guardado para el chequeo
  // de "vale la pena cancelar" de más abajo.
  let checkedPreapprovalId: string | null = null
  let checkedState: GatewaySubscriptionState | null = null
  if (sub.mp_subscription_id) {
    checkedPreapprovalId = sub.mp_subscription_id
    checkedState = await readSubscriptionState(checkedPreapprovalId, gateway)
    const reused = reusablePendingCheckout(checkedState, amount, billingCycle, tenantId, {
      reason,
      firstChargeAt: undefined,
      now,
    })
    if (reused) {
      // CAS: mismo criterio que `subscribe()` — 0 filas significa que otra tx
      // ya reemplazó `mp_subscription_id` mientras esperábamos a MP.
      const reuseUpdate = await tx.execute(sql`
        UPDATE tenant_subscriptions
        SET plan_id = ${planId},
            billing_cycle = ${billingCycle}::billing_cycle,
            billed_courts = ${billedCourts},
            pending_plan_change = NULL,
            pending_billed_courts = NULL,
            pending_change_at = NULL,
            updated_at = NOW()
        WHERE tenant_id = ${tenantId} AND mp_subscription_id = ${sub.mp_subscription_id}
          AND plan_id = ${sub.plan_id}
          AND plus_enabled = ${sub.plus_enabled}
          AND plus_price_per_court_cents IS NOT DISTINCT FROM ${sub.plus_price_per_court_cents}::int
        RETURNING tenant_id
      `)
      if ((reuseUpdate as unknown as Array<{ tenant_id: string }>).length > 0) {
        await insertSystemAuditLog(tx, {
          tenantId,
          action: 'subscription.checkout_reused',
          resourceType: 'tenant_subscription',
          resourceId: tenantId,
          metadata: { planId, billedCourts, billingCycle, mpSubscriptionId: reused.preapprovalId },
        })
        return { checkoutUrl: reused.initPoint, preapprovalId: reused.preapprovalId }
      }
    }
  }

  // Recién ACÁ se pide el lock real (mismo criterio que `subscribe()`):
  // serializa el cancelar+crear de abajo contra cualquier otra tx concurrente.
  // Estado fresco: puede haber cambiado desde la lectura sin lock de arriba.
  const lockedSub = await loadSubForUpdate(tenantId, tx)
  if (!lockedSub) throw new SubscriptionNotFoundError(tenantId)
  if (lockedSub.plan_id !== sub.plan_id && lockedSub.plan_id !== planId) {
    throw new ReactivateNotAllowedError(tenantId, 'pricing_changed')
  }
  if (!allowed.includes(lockedSub.status)) {
    throw new ReactivateNotAllowedError(tenantId, lockedSub.status)
  }
  if (lockedSub.scheduled_deletion_at && toDate(lockedSub.scheduled_deletion_at) <= now) {
    throw new ReactivateNotAllowedError(tenantId, `${lockedSub.status}_past_deletion`)
  }
  // `mp_payer_email` pudo cambiar entre la lectura sin lock y acá.
  payerEmail = resolvePayerEmail(lockedSub, owner)
  if (!payerEmail) throw new SubscriptionNotFoundError(tenantId)
  // Mismo criterio que `subscribe()`: Plus se relee de la fila lockeada.
  const lockedPlusCents = plusCentsOf(lockedSub)
  const createAmount = subscriptionAmount(plan, billedCourts, billingCycle, lockedPlusCents)
  const createReason = `${billingReason(billedCourts, billingCycle, lockedPlusCents)} — reactivación`

  // Fix 1 (R2 🔴): el preapproval VIEJO puede seguir vivo en MP reintentando
  // — el sweep de dunning (dunning-retry.worker.ts) solo escala estado
  // local, JAMÁS llama a MP para cancelarlo (comentario en ese archivo: "MP
  // itself handles charge retries ... this sweep only escalates state").
  // Sin este cancel, pedir un preapproval nuevo pisa `mp_subscription_id` sin
  // apagar el viejo → dos preapprovals cobrando el mismo plan. Mismo patrón
  // que `cancel()` (arriba).
  //
  // "Ya estaba cancelado en MP" (Fix 1, R2-2 residual — reviewer R5, verificado
  // contra MP real por el orquestador 2026-07-14, ver ENSAYO_GENERAL.md): SÍ
  // lo distinguimos ahora. Escenario real: este mismo cancel corre, tiene
  // éxito en MP (efecto externo NO transaccional — no hay rollback posible),
  // pero `createPreapprovalOrThrowFriendly` de más abajo falla justo después
  // → el rollback local de la tx deja `mp_subscription_id` intacto, apuntando
  // a un preapproval que YA está `cancelled` en MP. El reintento del dueño
  // vuelve a pasar por acá y MP rechaza el segundo cancel con HTTP 400 "You
  // can not modify a cancelled preapproval." — sin esta tolerancia, el dueño
  // queda trabado para siempre en el único flujo cuya razón de ser es
  // dejarlo pagar. `isMpAlreadyCancelledPreapprovalError` matchea por mensaje
  // (mismo patrón que `isMpInvalidPayerError`, validado contra la respuesta
  // real de MP — no una suposición sobre el shape del SDK). El objetivo de
  // este cancel ("el viejo no está vivo") ya se cumplió, así que se tolera y
  // seguimos. Cualquier OTRO error sigue abortando la reactivación entera
  // (bias sin cambios: nunca crear el nuevo con el viejo posiblemente vivo).
  //
  // Con el Fix 2 (`cancel()` limpia `mp_subscription_id` al dar de baja
  // voluntariamente), el único camino real que llega acá con un id no nulo
  // es: reintentos automáticos de MP nunca cancelados (suspended/blocked/
  // churned vía dunning), datos legacy pre-fix, o el escenario de arriba
  // (rollback tras un cancel exitoso); una baja voluntaria previa normal ya
  // no deja nada que cancelar (ver test dedicado).
  //
  // Fix "no cancelar un checkout que nunca se pagó" (mismo criterio que
  // `subscribe()`): si ese id no nulo es justo el que se leyó sin lock y
  // sigue siendo un `pending` sin cobros de este tenant, no hay nada que
  // cancelar de verdad — se deja vivo y se registra para forense.
  let leftPendingMpSubscriptionId: string | undefined
  if (lockedSub.mp_subscription_id) {
    if (
      lockedSub.mp_subscription_id === checkedPreapprovalId &&
      isPendingNeverCharged(checkedState, tenantId)
    ) {
      leftPendingMpSubscriptionId = lockedSub.mp_subscription_id
    } else {
      try {
        await gateway.cancelPreapproval(lockedSub.mp_subscription_id)
      } catch (err) {
        if (!isMpAlreadyCancelledPreapprovalError(err)) throw err
      }
    }
  }

  const preapproval = await createPreapprovalOrThrowFriendly(gateway, {
    tenantId,
    payerEmail,
    amount: createAmount,
    frequency: billingCycle,
    planId,
    reason: createReason,
    returnUrl: computeReturnUrl(),
    notificationUrl: computeNotificationUrl(tenantId),
  })

  // Residual B5 (cambio de canchas pendiente stale): reactivar fija una
  // cantidad de canchas fresca (la que el dueño acaba de elegir); cualquier
  // `pending_billed_courts`/`pending_plan_change` que haya sobrevivido desde
  // antes del cancel (fix gemelo en `transitionToCanceled`, o legado pre-fix)
  // es stale y no debe reaplicarse tarde vía el sweep de dunning.
  await tx.execute(sql`
    UPDATE tenant_subscriptions
    SET plan_id = ${planId},
        billing_cycle = ${billingCycle}::billing_cycle,
        billed_courts = ${billedCourts},
        mp_subscription_id = ${preapproval.preapprovalId},
        pending_plan_change = NULL,
        pending_billed_courts = NULL,
        pending_change_at = NULL,
        updated_at = NOW()
    WHERE tenant_id = ${tenantId}
  `)

  await insertSystemAuditLog(tx, {
    tenantId,
    action: 'subscription.reactivate_initiated',
    resourceType: 'tenant_subscription',
    resourceId: tenantId,
    metadata: {
      planId,
      billedCourts,
      billingCycle,
      fromStatus: lockedSub.status,
      mpSubscriptionId: preapproval.preapprovalId,
      ...(leftPendingMpSubscriptionId ? { leftPendingMpSubscriptionId } : {}),
    },
  })

  return {
    checkoutUrl: preapproval.initPoint,
    preapprovalId: preapproval.preapprovalId,
  }
}

// ─── read: subscription state ───────────────────────────────────────────────

export async function getSubscriptionState(tenantId: string, tx: DbTx): Promise<SubscriptionState> {
  const rows = await tx.execute(sql`
    SELECT ts.tenant_id AS "tenantId",
           ts.status,
           ts.plan_id AS "planId",
           p.slug AS "planSlug",
           p.name AS "planName",
           ts.billing_cycle AS "billingCycle",
           ts.billed_courts AS "billedCourts",
           ts.pending_billed_courts AS "pendingBilledCourts",
           ts.current_period_start AS "currentPeriodStart",
           ts.current_period_end AS "currentPeriodEnd",
           ts.mp_subscription_id AS "mpSubscriptionId",
           ts.mp_payer_email AS "mpPayerEmail",
           ts.pending_plan_change AS "pendingPlanChange",
           ts.pending_change_at AS "pendingChangeAt",
           ts.canceled_at AS "canceledAt",
           ts.cancellation_reason AS "cancellationReason",
           ts.scheduled_deletion_at AS "scheduledDeletionAt",
           ts.dunning_started_at AS "dunningStartedAt",
           ts.last_payment_failed_at AS "lastPaymentFailedAt",
           ts.last_payment_at AS "lastPaymentAt",
           ts.plus_enabled AS "plusEnabled",
           ts.plus_price_per_court_cents AS "plusPricePerCourtCents",
           ts.plus_access_until AS "plusAccessUntil",
           ts.plus_prorate_cents AS "plusProrateCents",
           ts.plus_prorate_months AS "plusProrateMonths",
           ts.plus_prorate_period_end AS "plusProratePeriodEnd"
    FROM tenant_subscriptions ts
    JOIN plans p ON p.id = ts.plan_id
    WHERE ts.tenant_id = ${tenantId}
    LIMIT 1
  `)
  const raw = (
    rows as unknown as Array<
      Omit<SubscriptionState, 'plus'> & {
        plusEnabled: boolean
        plusPricePerCourtCents: number | null
        plusAccessUntil: Date | string | null
        plusProrateCents: number | null
        plusProrateMonths: number | null
        plusProratePeriodEnd: Date | string | null
      }
    >
  )[0]
  if (!raw) throw new SubscriptionNotFoundError(tenantId)
  const {
    plusEnabled,
    plusPricePerCourtCents,
    plusAccessUntil,
    plusProrateCents,
    plusProrateMonths,
    plusProratePeriodEnd,
    ...state
  } = raw
  return {
    ...state,
    plus: {
      enabled: plusEnabled,
      // Lo que cuesta Plus por mes para este complejo (especial o
      // lista), este prendido o no: la pantalla lo muestra en las dos.
      monthlyCents: plusPricePerCourtCents ?? PLUS_LIST_MONTHLY_CENTS,
      usesListPrice: plusPricePerCourtCents === null,
      accessUntil: plusAccessUntil ? toDate(plusAccessUntil) : null,
      quote:
        plusProrateCents !== null &&
        plusProrateMonths !== null &&
        // Una cotizacion de un periodo que ya renovo esta vencida: no hay boton.
        isQuoteCurrent({
          plus_prorate_cents: plusProrateCents,
          plus_prorate_period_end: plusProratePeriodEnd,
          current_period_end: state.currentPeriodEnd,
        })
          ? { months: plusProrateMonths, amountCents: plusProrateCents }
          : null,
    },
  }
}

// ─── payer email de MercadoPago (migr. 078) ─────────────────────────────────

export type BillingPayerEmail = {
  /** El que se le manda a MP hoy: el declarado si existe, si no el del dueño. */
  effective: string | null
  /** Lo que el dueño declaró explícitamente. NULL = todavía usa el del dueño. */
  override: string | null
  /** El email de login del dueño, para mostrar de dónde sale el default. */
  ownerEmail: string | null
}

export async function getBillingPayerEmail(tenantId: string, tx: DbTx): Promise<BillingPayerEmail> {
  const sub = await loadSub(tenantId, tx)
  const owner = await loadTenantOwner(tenantId, tx)
  const override = sub?.mp_payer_email ?? null
  return {
    effective: resolvePayerEmail({ mp_payer_email: override }, owner),
    override,
    ownerEmail: owner?.ownerEmail ?? null,
  }
}

/**
 * Declara (o borra, con `null`) el email de la cuenta de MercadoPago del
 * complejo. Devuelve el valor anterior para que la Server Action audite el
 * cambio: es el dato que decide a qué cuenta se le cobra la suscripción.
 *
 * No toca `mp_subscription_id`: un preapproval YA autorizado sigue cobrándole
 * a la cuenta que lo autorizó — MP no lo repunta solo. El email nuevo entra a
 * jugar en el próximo `subscribe()`/`reactivate()`, que es exactamente el
 * momento en que el dueño lo está cargando (el flujo que hoy rebota).
 */
export async function setBillingPayerEmail(
  tenantId: string,
  email: string | null,
  tx: DbTx,
): Promise<{ previous: string | null }> {
  // `RETURNING` devuelve los valores NUEVOS, así que el anterior sale del CTE
  // (idioma estándar de Postgres para "old value"). El `FOR UPDATE` serializa
  // dos ediciones concurrentes: sin él las dos leerían el mismo `previous` y
  // una auditoría mentiría sobre desde qué email se cambió.
  const rows = await tx.execute(sql`
    WITH prev AS (
      SELECT tenant_id, mp_payer_email
      FROM tenant_subscriptions
      WHERE tenant_id = ${tenantId}
      FOR UPDATE
    )
    UPDATE tenant_subscriptions ts
    SET mp_payer_email = ${email},
        updated_at = NOW()
    FROM prev
    WHERE ts.tenant_id = prev.tenant_id
    RETURNING prev.mp_payer_email AS "previous"
  `)
  const row = (rows as unknown as Array<{ previous: string | null }>)[0]
  if (!row) throw new SubscriptionNotFoundError(tenantId)
  return { previous: row.previous }
}

// ─── invoices (docs/tecnico/integraciones.md, GET /api/billing/invoices) ───────────────────────

/**
 * MP manda `date_created` en ISO-8601 con offset. `null` = ausente/no
 * parseable — mismo criterio que `parseMpDate` en `mp-gateway.implementation.ts`
 * (no vive acá para no importar ese archivo desde el módulo billing).
 */
function toInvoiceDate(v: string | undefined): Date | null {
  if (!v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Historial de cobros de la suscripción SaaS del tenant, leído EN VIVO de
 * MercadoPago — no hay tabla local (ver `InvoiceEntry`). Sin `tx`: no toca la
 * DB, solo el gateway master de billing.
 *
 * No lanza si el tenant nunca tuvo una suscripción o nunca pagó: MP
 * simplemente no devuelve resultados para esa referencia, y `[]` es la
 * respuesta correcta ("todavía no hay cobros"), no un error.
 */
export async function listInvoices(
  tenantId: string,
  gateway: PaymentGateway,
): Promise<InvoiceEntry[]> {
  const payments = await gateway.searchPaymentsByReference(tenantId)
  const entries: InvoiceEntry[] = payments.map((p) => ({
    mpPaymentId: p.mpPaymentId,
    status: p.status,
    amount: p.amount,
    date: toInvoiceDate(p.dateCreated),
    kind: 'subscription',
  }))

  // El pago único de Plus en un anual (P7) cuelga de otra referencia. Si esa
  // búsqueda falla, el historial del débito se muestra igual.
  try {
    const seen = new Set(entries.map((e) => e.mpPaymentId))
    const plusPayments = await gateway.searchPaymentsByReference(buildSaasPlusRef(tenantId))
    for (const p of plusPayments) {
      if (seen.has(p.mpPaymentId)) continue
      seen.add(p.mpPaymentId)
      entries.push({
        mpPaymentId: p.mpPaymentId,
        status: p.status,
        amount: p.amount,
        date: toInvoiceDate(p.dateCreated),
        kind: 'plus_prorate',
      })
    }
  } catch (err) {
    logger.warn('listInvoices: no se pudo leer el pago de Plus; se muestra solo el débito', {
      module: 'billing',
      tenantId,
      error: err instanceof Error ? err.message : String(err),
    })
    return entries
  }

  // Más nuevo primero (como lo devuelve MP); sin fecha, al final. Orden estable.
  return entries.sort(
    (a, b) =>
      (b.date?.getTime() ?? Number.MIN_SAFE_INTEGER) -
      (a.date?.getTime() ?? Number.MIN_SAFE_INTEGER),
  )
}
