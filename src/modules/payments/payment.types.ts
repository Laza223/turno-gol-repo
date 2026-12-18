import { isUuid } from '@/shared/validation/primitives'

export type PreferenceResult = {
  preferenceId: string
  initPoint: string
  sandboxInitPoint: string
}

export type MpPaymentStatus =
  | 'pending'
  | 'in_process'
  | 'approved'
  | 'rejected'
  | 'refunded'
  | 'charged_back'
  | 'cancelled'

export type GatewayPaymentInfo = {
  mpPaymentId: string
  status: MpPaymentStatus
  /** Centavos ARS. */
  amount: number
  /** Booking id. */
  externalReference: string
  paymentMethodId: string
  /**
   * Billing Fix 2b (R2 🔴): preapproval de origen para un cobro recurrente
   * (`subscription_authorized_payment`) — MP lo trae en
   * `point_of_interaction.linked_to` (ver `mp-gateway.implementation.ts`).
   * `undefined` = el campo no vino (pagos de booking-deposit normales, sin
   * preapproval detrás, o callers/mocks preexistentes que no lo conocen) —
   * distinto de `null` explícito. Opcional a propósito: agregar un campo
   * requerido acá rompería los ~15 archivos de test que construyen
   * `GatewayPaymentInfo` sin conocerlo.
   */
  preapprovalId?: string | null
  /**
   * `date_created` crudo de MP (ISO-8601 con offset). Lo pueblan
   * `searchPaymentsByReference` (historial de facturación SaaS y rescate del
   * pago anual de Plus) y `getPaymentStatus` (el webhook de Plus lo compara
   * contra `plus_prorate_quoted_at`: un pago anterior a la cotización no la
   * acredita). Opcional/string crudo: las señas no lo usan.
   */
  dateCreated?: string
}

/**
 * Estado real de una suscripción en MercadoPago (`GET /preapproval/{id}`).
 * Montos en centavos ARS, como en todo el resto del sistema.
 *
 * Lo consume `reconcile-subscriptions.worker.ts`: `trialing → active` solo pasa
 * cuando llega el aviso del cobro, así que si el aviso se pierde hace falta
 * poder preguntarle a MP directamente en vez de esperarlo.
 *
 * `status` sale tal cual de MP. `'unknown'` cubre un valor que MP agregue más
 * adelante y este código no conozca: se trata como "no tocar y alertar", nunca
 * como "está pagando".
 */
export type GatewaySubscriptionState = {
  preapprovalId: string
  status: 'pending' | 'authorized' | 'paused' | 'cancelled' | 'unknown'
  /** `createPreapproval` lo setea al tenantId. Sirve de cross-check. */
  externalReference: string | null
  nextPaymentDate: Date | null
  /**
   * Cobros efectivos. **Cuidado**: MP omite `summarized` ENTERO en un
   * preapproval que nunca cobró (no manda `charged_quantity: 0`) — medido
   * contra la cuenta viva el 2026-08-20 sobre 3 preapprovals reales sin
   * cobros. El parser normaliza esa ausencia a 0.
   */
  chargedQuantity: number
  lastChargedDate: Date | null
  lastChargedAmountCents: number | null
  /**
   * Reuso de checkout pendiente (billing.service.ts:reusablePendingCheckout):
   * el link vivo del preapproval, ya sin `&activation=true`
   * (`stripActivationFlag`, esa URL da 404). Opcional/`null` porque los
   * fixtures de `decideSubscriptionReconcile`/reconcile-subscriptions no lo
   * conocen y no les concierne.
   */
  initPoint?: string | null
  /** Centavos ARS del `auto_recurring.transaction_amount` vigente. */
  amountCents?: number | null
  /** `auto_recurring.frequency` (12 = anual, 1 = mensual en este repo). */
  frequency?: number | null
  /** `auto_recurring.frequency_type` ('months', único valor que usa el repo). */
  frequencyType?: string | null
  /** `auto_recurring.start_date`: cuándo sale el primer cobro grabado en MP. */
  startDate?: Date | null
  /** Texto que MP le muestra al pagador; en TurnoGol identifica plan y ciclo. */
  reason?: string | null
}

export type CreatePreferenceInput = {
  bookingId: string
  /** Centavos ARS. */
  amount: number
  description: string
  successUrl: string
  failureUrl: string
  pendingUrl: string
  notificationUrl: string
  /** Booking.created_at + 15min (or 48h for in_process). */
  expiresAt: Date
}

export type WebhookEvent = {
  /** Event id from MP — top-level `id` in the IPN body. Idempotency key. */
  mpEventId: string
  /** 'payment' | 'subscription' | 'refund' | ... */
  eventType: string
  /** MP payment id (`data.id` in the body). */
  mpPaymentId: string
  /** Raw body for audit/debugging — stored in `processed_webhooks.payload`. */
  rawPayload: unknown
}

/**
 * La devolución que el complejo quedó debiendo, ya registrada en `payments`.
 *
 * Hubo una fase 2 que liquidaba esto contra la API de MercadoPago; se eliminó
 * cuando el reembolso automático se descartó como producto (PR #203): MP deriva
 * los permisos del PRODUCTO de la aplicación y ninguna concede
 * `payments:refunds`, así que ese camino devolvía 403 siempre. Hoy la fila
 * queda `pending` y la salda el complejo desde `/caja/devoluciones`, o se salda
 * sola por webhook si devuelve desde el panel de MercadoPago.
 *
 * Vive acá y no en `payment.service.ts` porque `WebhookOutcome` lo expone: el
 * tipo tiene que ser importable sin arrastrar el service entero (y sin ciclo,
 * el service importa de este archivo).
 */
export type PreparedRefund = {
  refundPaymentId: string
  /** Centavos. Lo usa el mail al jugador para decirle cuánto le tienen que devolver. */
  refundAmount: number
}

export type WebhookOutcome =
  | { alreadyProcessed: true }
  | {
      alreadyProcessed: false
      result: 'confirmed' | 'in_process' | 'rejected' | 'refunded'
      /**
       * Notification IDs enqueued inside the webhook tx (e.g. late-payment admin
       * alert, Hallazgo 3). The caller dispatches the emails AFTER commit.
       */
      notificationIds?: string[]
      /**
       * R1-B (rechazo review de ENS-16): solo tiene sentido cuando
       * `result==='confirmed'`. `result==='confirmed'` únicamente dice que MP
       * aprobó el PAGO — no dice si transitionFromPendingPayment ganó la
       * transición del booking (el guard `WHERE status='pending_payment'`
       * puede fallar sobre un booking ya post-terminal). `won` es la ÚNICA
       * fuente de verdad de "esta corrida confirmó la reserva"; consumidores
       * que gatean un side-effect en eso (push de admin, etc.) DEBEN chequear
       * `won === true`, no `result`.
       */
      won?: boolean
      /**
       * Devolución de un pago tardío (decisión del dueño 2026-08-19): MP aprobó
       * DESPUÉS de que la reserva expirara, así que no hay turno que confirmar
       * y hay que devolverle la plata al jugador.
       *
       * Está presente = quedó REGISTRADA la obligación en la misma tx, no que
       * la plata haya vuelto. Los callers lo usan solo para contar y para
       * decidir la copy del mail; la devolución la hace el complejo desde
       * `/caja/devoluciones` (hubo una fase que la pedía por API y se eliminó,
       * devolvía 403 siempre).
       */
      preparedRefund?: PreparedRefund
      /**
       * `true` = segunda seña sobre una reserva ya confirmada (P2). Hay
       * `preparedRefund` pero el turno NO se perdió: los callers no le avisan
       * al jugador "tu turno se liberó" (texto del pago tardío, falso acá).
       */
      duplicate?: boolean
    }

// ─── SaaS recurring billing (P18) ──────────────────────────────

export type CreatePreapprovalInput = {
  /** TurnoGol tenant id; goes into MP `external_reference`. */
  tenantId: string
  payerEmail: string
  /** Centavos ARS. */
  amount: number
  frequency: 'monthly' | 'annual'
  /** Plan id (for audit trail; not required by MP). */
  planId: string
  /** Free-text shown to payer in the MP UI. */
  reason: string
  returnUrl: string
  /** MP webhook URL (`/api/webhooks/mercadopago?tenant=<id>`). */
  notificationUrl: string
  /**
   * Fix trial-first-charge: cuándo debe salir el PRIMER cobro
   * (`auto_recurring.start_date` en MP — ver `mp-gateway.implementation.ts`).
   * `undefined` = cobrar de inmediato (comportamiento actual): el trial ya
   * terminó, o no aplica (ej. `reactivate()`, que nunca lo pasa). Cuando
   * está presente SIEMPRE debe venir de `tenants.trial_ends_at` — NUNCA de
   * `tenant_subscriptions.current_period_end` (se desincroniza cuando
   * soporte extiende el trial a mano).
   *
   * Opcional a propósito (no requerido): la decisión de "¿ya pasó el trial?"
   * es del caller (`billing.service.subscribe()`, que tiene el reloj de
   * negocio vía su parámetro `now`), no del gateway — este solo lo reenvía
   * si vino.
   */
  firstChargeAt?: Date
}

export type PreapprovalResult = {
  preapprovalId: string
  initPoint: string
}

export type CreateSaasUpgradePreferenceInput = {
  tenantId: string
  targetPlanId: string
  /** Centavos ARS — the proration charge. */
  amount: number
  description: string
  returnUrl: string
  notificationUrl: string
  expiresAt: Date
}

/**
 * external_reference format for upgrade preferences:
 *   `saas-upgrade:<tenantId>:<targetPlanId>`
 * Used by the MP webhook dispatcher to route the resulting payment back to
 * `billing.handleUpgradePayment`.
 */
const SAAS_UPGRADE_REF_PREFIX = 'saas-upgrade:'

export function buildSaasUpgradeRef(tenantId: string, targetPlanId: string): string {
  return `${SAAS_UPGRADE_REF_PREFIX}${tenantId}:${targetPlanId}`
}

export function parseSaasUpgradeRef(
  externalReference: string,
): { tenantId: string; targetPlanId: string } | null {
  if (!externalReference.startsWith(SAAS_UPGRADE_REF_PREFIX)) return null
  const [, tenantId, targetPlanId] = externalReference.split(':')
  if (!tenantId || !targetPlanId) return null
  return { tenantId, targetPlanId }
}

export type CreateSaasPlusPreferenceInput = {
  tenantId: string
  /** Centavos ARS: la cotizacion congelada de los meses de Plus que faltan del anual. */
  amount: number
  description: string
  returnUrl: string
  notificationUrl: string
  expiresAt: Date
}

/**
 * external_reference del pago unico del alta de Plus en un anual ya pago (P7):
 *   `saas-plus:<tenantId>`
 * No choca con el debito del plan (`external_reference = tenantId`) ni con el
 * prorrateo de upgrade (`saas-upgrade:`), asi que el pago nunca pasa por
 * `onPaymentApproved` (que cancelaria el preapproval vigente).
 */
const SAAS_PLUS_REF_PREFIX = 'saas-plus:'

export function buildSaasPlusRef(tenantId: string): string {
  return `${SAAS_PLUS_REF_PREFIX}${tenantId}`
}

export function parseSaasPlusRef(externalReference: string): { tenantId: string } | null {
  if (!externalReference.startsWith(SAAS_PLUS_REF_PREFIX)) return null
  const tenantId = externalReference.slice(SAAS_PLUS_REF_PREFIX.length)
  return isUuid(tenantId) ? { tenantId } : null
}
