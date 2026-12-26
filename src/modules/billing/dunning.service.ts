import { sql } from 'drizzle-orm'
import { withTenantContext, type DbTx } from '@/shared/db/client'
import { enqueueTenantOwnerNotification } from '@/modules/notifications/notification.service'
import { captureMessage } from '@/lib/sentry'
import type { PaymentGateway } from '@/modules/payments/mp-gateway'
import { isMpAlreadyCancelledPreapprovalError } from '@/modules/payments/mp-token-refresh'
import { markReferralRewardEarned } from '@/modules/referrals/referral-reward.service'
import {
  transitionActiveToPastDue,
  transitionPastDueToActive,
  transitionToActiveFromAny,
  transitionTrialingToActive,
} from './lifecycle.service'
import type { BillingCycle, SubscriptionStatus } from './billing.types'
import { suspensionDateOf } from './dunning-dates'

/**
 * Webhook-driven dunning. Handles MP `subscription_authorized_payment` events
 * (the recurring charge result, child of a preapproval).
 *
 * Idempotency: each function INSERTs `processed_webhooks` ON CONFLICT DO NOTHING.
 * If the same `mpEventId` is replayed, the call is a no-op (returns true).
 *
 * Source-state branching: the same webhook may arrive while the sub is in any
 * of {trialing, active, past_due, suspended, blocked, churned}. The function
 * picks the appropriate lifecycle transition (or no-op for spurious events).
 */

type SubRow = {
  status: SubscriptionStatus
  billing_cycle: BillingCycle
  current_period_end: Date | string
  mp_subscription_id: string | null
  plan_name: string
}

function toDate(v: Date | string): Date {
  return v instanceof Date ? v : new Date(v)
}

type TenantOwnerInfo = {
  tenantName: string
  ownerName: string | null
}

async function lockWebhook(
  mpEventId: string,
  eventType: string,
  rawPayload: unknown,
  tx: DbTx,
): Promise<boolean> {
  // `payload` va como OBJETO crudo, NO `JSON.stringify(...)`: el serializer del
  // OID jsonb 3802 (restaurado a JSON.stringify en client.ts) lo serializa una
  // sola vez. Con `JSON.stringify` previo quedaba double-encoded (jsonb_typeof
  // 'string', `payload->>` = NULL). Ver [[audit-logs-metadata-double-encoded]].
  const lock = await tx.execute(sql`
    INSERT INTO processed_webhooks (mp_event_id, event_type, payload)
    VALUES (${mpEventId}, ${eventType}, ${rawPayload}::jsonb)
    ON CONFLICT (mp_event_id) DO NOTHING
    RETURNING id
  `)
  return (lock as unknown as Array<{ id: string }>).length > 0
}

/**
 * Fase 2 (🔴 TOCTOU webhook↔reactivate): antes lockeaba nada (`loadSub` plano)
 * — un `onPaymentApproved`/`onPaymentRejected` concurrente con un
 * `reactivate()`/`subscribe()`/`cancel()` (que sí lockean via
 * `billing.service.ts:loadSubForUpdate`) podía leer un `mp_subscription_id`
 * STALE y decidir `preapprovalIdMatches`/la transición de la FSM sobre un
 * valor que otra tx estaba a punto de pisar — activando (o no) la
 * suscripción sobre un preapproval que ya no es el vigente.
 *
 * `FOR UPDATE OF ts` (no `FOR UPDATE` pelado): el SELECT hace JOIN con
 * `plans`, tabla GLOBAL sin tenant_id compartida por todos los tenants del
 * mismo plan. Un `FOR UPDATE` sin `OF` lockearía también la fila de `plans`
 * — serializaría tenants no relacionados entre sí (y arriesgaría deadlock
 * con cualquier otra tx que toque `plans` en otro orden). `OF ts` restringe
 * el lock a `tenant_subscriptions`, la única tabla que este handler escribe.
 *
 * `LIMIT 1` + `FOR UPDATE OF ts`: `tenant_id` es único en `tenant_subscriptions`
 * y el JOIN con `plans` es 1:1 (una sola fila candidata) — a diferencia de
 * `billing.service.ts:loadSubForUpdate` (que saca el `LIMIT` por prudencia),
 * acá no hay ambigüedad sobre qué fila lockear.
 */
async function loadSub(tenantId: string, tx: DbTx): Promise<SubRow | null> {
  const rows = await tx.execute(sql`
    SELECT ts.status, ts.billing_cycle, ts.current_period_end,
           ts.mp_subscription_id, p.name AS plan_name
    FROM tenant_subscriptions ts
    JOIN plans p ON p.id = ts.plan_id
    WHERE ts.tenant_id = ${tenantId}
    LIMIT 1
    FOR UPDATE OF ts
  `)
  const row = (rows as unknown as Array<SubRow>)[0]
  return row ?? null
}

async function loadTenantInfo(tenantId: string, tx: DbTx): Promise<TenantOwnerInfo | null> {
  const rows = await tx.execute(sql`
    SELECT t.name AS "tenantName",
           (
             SELECT su.first_name
             FROM tenant_staff_members tsm
             JOIN staff_users su ON su.id = tsm.staff_user_id
             WHERE tsm.tenant_id = t.id AND tsm.is_active = true AND tsm.role = 'admin'
             ORDER BY tsm.created_at
             LIMIT 1
           ) AS "ownerName"
    FROM tenants t
    WHERE t.id = ${tenantId}
    LIMIT 1
  `)
  const row = (rows as unknown as Array<TenantOwnerInfo>)[0]
  return row ?? null
}

function extendPeriod(currentEnd: Date, cycle: BillingCycle): Date {
  const d = new Date(currentEnd)
  if (cycle === 'monthly') {
    d.setUTCMonth(d.getUTCMonth() + 1)
  } else {
    d.setUTCFullYear(d.getUTCFullYear() + 1)
  }
  return d
}

function formatDate(d: Date): string {
  const dd = String(d.getUTCDate()).padStart(2, '0')
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}/${d.getUTCFullYear()}`
}

/**
 * Fix 2b (R2 🔴 — "un pago en vuelo no deshace una baja voluntaria"):
 * `preapprovalId` es el preapproval que MP asocia al pago aprobado
 * (`point_of_interaction.linked_to` en la respuesta de `getPaymentStatus`
 * — ver `mp-gateway.implementation.ts`); `currentMpSubscriptionId` es
 * `tenant_subscriptions.mp_subscription_id` HOY.
 *
 * `undefined` = el caller no conoce/no verificó el preapproval del pago
 * (callers preexistentes que llaman esta función directo, sin pasar por
 * `mp-webhook.handler.ts` — tests de FSM/idempotencia, o una respuesta real
 * de MP que no trae el campo) → confiamos en la máquina de estados como
 * antes de este fix (retrocompatible, nunca rompe un caller que no optó por
 * el chequeo).
 *
 * `null` o un id distinto de `currentMpSubscriptionId` = el caller SÍ
 * verificó y no matchea (incluye el caso central: `cancel()` puso
 * `mp_subscription_id = NULL` — Fix 2a — así que CUALQUIER preapproval en el
 * pago es, por definición, uno viejo) → no confiar, no reactivar.
 *
 * Fix "checkout viejo pagado" (billing.service.ts: `subscribe()`/`reactivate()`
 * dejan un `mp_subscription_id` pendiente-nunca-cobrado VIVO en vez de
 * cancelarlo — ver `isPendingNeverCharged`): si alguien vuelve atrás en el
 * navegador y paga ese link viejo, este mismatch es el que lo detecta. El
 * cobro ya entró y no se reactiva (mismo criterio de siempre), pero además se
 * cancela el preapproval huérfano para que no siga cobrando meses sin que la
 * DB lo referencie — ver `cancelOrphanPreapproval`.
 */
function preapprovalIdMatches(
  currentMpSubscriptionId: string | null,
  preapprovalId: string | null | undefined,
): boolean {
  if (preapprovalId === undefined) return true
  return preapprovalId !== null && preapprovalId === currentMpSubscriptionId
}

const ORPHAN_CHARGE_ALERT =
  'subscription_authorized_payment approved for a preapproval that does not match the tenant current subscription — either an in-flight payment after a voluntary cancel, or someone paying an old pending checkout link; the charge itself is not refunded automatically'

/**
 * Cancela en MP el preapproval de un cobro aprobado que no es el vigente
 * (checkout viejo pagado, o pago en vuelo tras una baja). Va ANTES de la tx que
 * aplica el cobro y sin ninguna abierta mientras MP contesta. Devuelve si
 * canceló; si el cobro es del preapproval vigente, o ya se aplicó, no toca nada.
 *
 * La lectura lockea la fila, así que espera a un `subscribe()`/`reactivate()` en
 * curso. Soltar el lock antes de cancelar es seguro: un preapproval que dejó de
 * ser el vigente no vuelve a serlo (solo se guardan ids nuevos, el mismo o NULL).
 *
 * Tolera "ya estaba cancelado en MP" (lo normal tras una baja, y en un
 * reintento). Cualquier otro error propaga: el evento todavía no se registró y
 * pg-boss reintenta.
 */
export async function cancelOrphanPreapproval(
  input: { tenantId: string; mpPaymentId: string; preapprovalId: string; chargeKey: string },
  gateway: Pick<PaymentGateway, 'cancelPreapproval'>,
): Promise<boolean> {
  const { tenantId, mpPaymentId, preapprovalId, chargeKey } = input

  const sub = await withTenantContext(tenantId, async (tx) => {
    // Un cobro ya aplicado no se toca: pudo entrar por la otra notificación
    // cuando ese preapproval todavía era el vigente.
    const applied = await tx.execute(
      sql`SELECT 1 FROM processed_webhooks WHERE mp_event_id = ${chargeKey} LIMIT 1`,
    )
    if ((applied as unknown as unknown[]).length > 0) return null
    return loadSub(tenantId, tx)
  })
  if (!sub || preapprovalIdMatches(sub.mp_subscription_id, preapprovalId)) return false

  try {
    await gateway.cancelPreapproval(preapprovalId)
  } catch (err) {
    if (!isMpAlreadyCancelledPreapprovalError(err)) {
      // 🔴 Sin este aviso, si pg-boss agota los reintentos queda un cobro para
      // devolver a mano y ninguna alerta. Solo el mensaje del error: el objeto
      // completo podría traer headers o tokens del SDK de MP.
      captureMessage(ORPHAN_CHARGE_ALERT, {
        level: 'error',
        extra: {
          tenantId,
          mpPaymentId,
          preapprovalId,
          currentMpSubscriptionId: sub.mp_subscription_id,
          canceledOrphan: false,
          error: err instanceof Error ? err.message : String(err),
        },
      })
      throw err
    }
  }
  return true
}

/**
 * Recurring charge rejected. Drives `active → past_due`. Subsequent rejections
 * while in dunning are no-ops on state but bump `last_payment_failed_at`.
 */
export async function onPaymentRejected(
  tenantId: string,
  mpEventId: string,
  eventType: string,
  rawPayload: unknown,
  failedAt: Date,
  tx: DbTx,
  preapprovalId?: string | null,
): Promise<{ alreadyProcessed: boolean }> {
  const fresh = await lockWebhook(mpEventId, eventType, rawPayload, tx)
  if (!fresh) return { alreadyProcessed: true }

  // Fase 2 (🔴 TOCTOU): `loadSub` ahora lockea (`FOR UPDATE OF ts`) — si un
  // `reactivate()`/`subscribe()`/`cancel()` concurrente tiene la fila
  // lockeada, este SELECT espera y lee el estado FRESCO al desbloquearse, en
  // vez de decidir la rama de abajo sobre un `status` que la otra tx está
  // por pisar.
  const sub = await loadSub(tenantId, tx)
  if (!sub) return { alreadyProcessed: false }

  // Un rechazo (o el `cancelled` de la baja) de un débito que ya no es el
  // vigente no dice nada del plan actual. Desde el 2026-12-19 se puede pagar
  // con otra tarjeta en `past_due`: `reactivate()` cancela el débito viejo,
  // y un aviso tardío de ese débito llegaba cuando el complejo ya había vuelto
  // a `active` con el nuevo, lo metía de nuevo en mora y le mandaba otro
  // "No se pudo cobrar". Mismo criterio que `preapprovalIdMatches` en el cobro
  // aprobado. Sin `preapprovalId` (callers que no lo conocen) se confía en la
  // máquina de estados como antes.
  if (preapprovalId && sub.mp_subscription_id && preapprovalId !== sub.mp_subscription_id) {
    return { alreadyProcessed: false }
  }

  if (sub.status === 'active') {
    await transitionActiveToPastDue(tenantId, failedAt, tx)
  } else if (sub.status === 'past_due' || sub.status === 'suspended' || sub.status === 'blocked') {
    // Guard de status en el WHERE (defensa en profundidad): con el `FOR
    // UPDATE OF ts` de arriba ya no hay ventana entre la lectura y este
    // UPDATE, pero repetir la condición que decidió esta rama deja el UPDATE
    // consistente con lo que se leyó.
    //
    // Sin mail: es un reintento de Mercado Pago dentro de una mora que ya
    // avisó. Antes cada reintento (hasta 4 en unos 10 días) repetía el mismo
    // mail con una fecha de reintento que inventábamos nosotros.
    await tx.execute(sql`
      UPDATE tenant_subscriptions
      SET last_payment_failed_at = ${failedAt.toISOString()}::timestamptz,
          updated_at = NOW()
      WHERE tenant_id = ${tenantId}
        AND status IN ('past_due', 'suspended', 'blocked')
    `)
    return { alreadyProcessed: false }
  } else {
    // trialing/canceled/churned — spurious recurring rejection. Record but
    // don't change state.
    return { alreadyProcessed: false }
  }

  // Un solo mail por mora: sale en el pase `active → past_due`. La clave lleva
  // el inicio de la mora, así una mora nueva (otro mes) vuelve a avisar y un
  // webhook repetido de la misma no.
  const tenantInfo = await loadTenantInfo(tenantId, tx)
  if (tenantInfo) {
    await enqueueTenantOwnerNotification(
      {
        tenantId,
        templateName: 'dunning_payment_failed',
        triggerEvent: 'subscription_payment_rejected',
        eventKey: `dunning:${failedAt.toISOString()}:failed`,
        content: {
          ownerName: tenantInfo.ownerName ?? '',
          tenantName: tenantInfo.tenantName,
          suspendsOn: suspensionDateOf(failedAt),
        },
      },
      tx,
      { onlyRole: 'admin' },
    )
  }

  return { alreadyProcessed: false }
}

/**
 * Recurring charge approved. Drives state forward:
 *   - trialing  → active (first authorized_payment after subscribe)
 *   - past_due  → active (recovery)
 *   - suspended/blocked/churned/canceled → active (late recovery)
 *   - active    → no transition; just extend period + bump last_payment_at
 *
 * ENS-20: `canceled` solía ser no-op ("preapproval debería estar cancelada en
 * MP, ignorar") asumiendo que un tenant `canceled` nunca vuelve a generar un
 * `subscription_authorized_payment`. Falso desde que billing.service.reactivate()
 * permite pedir un preapproval NUEVO desde canceled/churned/suspended/blocked
 * (recovery por UI, /reactivar): ese pago SÍ dispara este webhook, y quedaba
 * ignorado — el tenant pagaba y seguía bloqueado. transitionToActiveFromAny ya
 * soporta las 5 fuentes (canceled/churned/blocked/past_due/suspended).
 *
 * Fix 2b (R2 🔴): antes de tocar la FSM, `preapprovalIdMatches` verifica que
 * el preapproval del PAGO sea el vigente en la fila — sin esto, un pago
 * aprobado "en vuelo" de un preapproval que el dueño YA canceló
 * voluntariamente (`cancel()`, Fix 2a, deja `mp_subscription_id = NULL`)
 * reactivaba la suscripción sola, sin su consentimiento (viola ENS-25/26,
 * Res. 424/2020). `mpPaymentId`/`preapprovalId` son parámetros nuevos y
 * OPCIONALES: `mp-webhook.handler.ts` (el único caller real) siempre los
 * pasa; callers preexistentes que no los conocen (tests de FSM/idempotencia)
 * siguen confiando en la máquina de estados como antes — ver
 * `preapprovalIdMatches`.
 *
 * `orphanCanceled` (OPCIONAL): lo que devolvió `cancelOrphanPreapproval`, que
 * `mp-webhook.handler.ts` corre antes de abrir esta tx. Acá no se llama a MP.
 * `undefined` = el caller no cancela (solo alerta); `false` con un cobro que no
 * matchea = el preapproval vigente cambió entre las dos lecturas y se tira para
 * reintentar, así el huérfano no queda cobrando.
 */
export async function onPaymentApproved(
  tenantId: string,
  mpEventId: string,
  eventType: string,
  rawPayload: unknown,
  paidAt: Date,
  tx: DbTx,
  mpPaymentId?: string,
  preapprovalId?: string | null,
  chargeKey?: string,
  orphanCanceled?: boolean,
): Promise<{ alreadyProcessed: boolean }> {
  const fresh = await lockWebhook(mpEventId, eventType, rawPayload, tx)
  if (!fresh) return { alreadyProcessed: true }

  // Guard por COBRO, no por notificación (D3 del diseño de
  // `reconcile-subscriptions`). `mpEventId` es el id de NOTIFICACIÓN de MP, así
  // que dos avisos distintos del MISMO cobro —o el reconciliador y el webhook
  // aplicando el mismo cobro por caminos separados— pasan los dos el lock de
  // arriba y extienden `current_period_end` dos veces: un ciclo regalado.
  //
  // `chargeKey` se construye sobre el id del PAGO, que los dos caminos ven
  // igual, y lo lockea con la misma tabla. Es OPCIONAL para no romper a los
  // callers que no lo conocen (tests de FSM/idempotencia): sin él, el
  // comportamiento es exactamente el de antes.
  //
  // Va DESPUÉS del lock de `mpEventId` a propósito: así el evento igual queda
  // registrado en `processed_webhooks` y el pre-check de `mp-webhook.handler`
  // sigue cortando las entregas repetidas sin volver a consultarle a MP.
  if (chargeKey) {
    const freshCharge = await lockWebhook(
      chargeKey,
      `${eventType}:charge`,
      { chargeKey, mpEventId, mpPaymentId: mpPaymentId ?? null },
      tx,
    )
    if (!freshCharge) return { alreadyProcessed: true }
  }

  // Fase 2 (🔴 TOCTOU, cierra el residual de Fix 2b): `loadSub` ahora lockea
  // (`FOR UPDATE OF ts`). Sin esto, un `reactivate()` concurrente (que ya
  // lockea via `loadSubForUpdate`) podía commitear un `mp_subscription_id`
  // NUEVO DESPUÉS de que este SELECT ya había leído el VIEJO (sin lock,
  // lectura sucia de facto por el orden de commits) — `preapprovalIdMatches`
  // decidía sobre ese valor stale y un pago del preapproval viejo "en vuelo"
  // podía reactivar el tenant aunque el vigente ya fuera otro. Con el lock
  // sostenido: si `reactivate()`/`subscribe()`/`cancel()` tiene la fila
  // tomada, este SELECT espera hasta el commit y lee el `mp_subscription_id`
  // FRESCO — `preapprovalIdMatches` compara contra el valor correcto.
  const sub = await loadSub(tenantId, tx)
  if (!sub) return { alreadyProcessed: false }

  if (!preapprovalIdMatches(sub.mp_subscription_id, preapprovalId)) {
    // Plata entró para una suscripción que ya no tiene ese preapproval como
    // vigente. Dos escenarios reales caen acá: baja voluntaria previa con un
    // pago "en vuelo" del preapproval viejo (`cancel()`, Fix 2a, deja
    // `mp_subscription_id = NULL`), o alguien pagando un checkout viejo que
    // `subscribe()`/`reactivate()` dejó pending-sin-cobrar A PROPÓSITO (Fix
    // "no cancelar un checkout que nunca se pagó", billing.service.ts) en vez
    // de cancelarlo. En NINGÚN caso reactivamos ni mandamos
    // `subscription_renewed` — el webhook igual se marca procesado (no
    // reintenta infinito, `lockWebhook` ya insertó el evento). El cobro que
    // ya entró no se reembolsa por API (TurnoGol no reembolsa por API):
    // queda para que el complejo lo devuelva a mano desde el panel de MP.
    if (preapprovalId && orphanCanceled === false) {
      throw new Error(
        `el preapproval vigente del complejo ${tenantId} cambió mientras se aplicaba el cobro; se reintenta`,
      )
    }

    captureMessage(ORPHAN_CHARGE_ALERT, {
      level: 'warning',
      extra: {
        tenantId,
        mpPaymentId: mpPaymentId ?? null,
        preapprovalId: preapprovalId ?? null,
        currentMpSubscriptionId: sub.mp_subscription_id,
        canceledOrphan: orphanCanceled ?? false,
      },
    })
    return { alreadyProcessed: false }
  }

  // Renovación (`active`, `past_due`): el ciclo se suma desde el fin guardado,
  // que sigue la cadencia de cobro de MP aunque el pago llegue unos días tarde.
  //
  // Primer cobro o vuelta (el resto de los estados): si el fin guardado ya
  // pasó, se cuenta desde el pago. Sin esto el período vencía antes de
  // cobrarse. Pasa siempre en el primer cobro de un complejo al que soporte le
  // extendió la prueba: `extendTrial` mueve `tenants.trial_ends_at` pero no
  // `current_period_end`, que queda en la fecha del alta (caso real: con el
  // primer cobro dos meses después, quedaba "pagado hasta" antes de cobrarse). Igual
  // con un `blocked`/`suspended` que paga semanas después. Un `canceled` que
  // reactiva con días pagos por delante sigue sumando desde ese fin.
  const currentEnd = toDate(sub.current_period_end)
  const isRenewal = sub.status === 'active' || sub.status === 'past_due'
  const periodBase = isRenewal || currentEnd > paidAt ? currentEnd : paidAt
  const newPeriodEnd = extendPeriod(periodBase, sub.billing_cycle)

  let template: 'subscription_activated' | 'subscription_renewed' | null = null

  if (sub.status === 'trialing') {
    await transitionTrialingToActive(tenantId, paidAt, newPeriodEnd, tx)
    template = 'subscription_activated'
  } else if (sub.status === 'past_due') {
    await transitionPastDueToActive(tenantId, paidAt, newPeriodEnd, tx)
    template = 'subscription_renewed'
  } else if (
    sub.status === 'suspended' ||
    sub.status === 'blocked' ||
    sub.status === 'churned' ||
    sub.status === 'canceled' ||
    // `trial_expired` que paga (un checkout pendiente que MP cobró tarde, o el
    // que activa el plan desde /reactivar) vuelve a `active`. `free` es el alias
    // viejo: se borra con el PR que migra las filas.
    sub.status === 'trial_expired' ||
    sub.status === 'free'
  ) {
    await transitionToActiveFromAny(tenantId, paidAt, newPeriodEnd, tx)
    template = 'subscription_renewed'
  } else if (sub.status === 'active') {
    // active — no transition, solo extiende el período.
    await tx.execute(sql`
      UPDATE tenant_subscriptions
      SET current_period_end = ${newPeriodEnd.toISOString()}::timestamptz,
          last_payment_at = ${paidAt.toISOString()}::timestamptz,
          updated_at = NOW()
      WHERE tenant_id = ${tenantId} AND status = 'active'
    `)
    template = 'subscription_renewed'
  } else {
    // Un estado que esta cadena no conoce: antes caía en la rama de `active` y
    // el UPDATE no tocaba ninguna fila, con el cobro hecho y el complejo sin
    // activar (así pasaba con `free`). Que
    // falle fuerte: el webhook reintenta y el reconciliador lo levanta.
    throw new Error(`onPaymentApproved: estado de suscripción inesperado '${sub.status}'`)
  }

  // Si este complejo llegó por un referido, su primer cobro real le gana el
  // mes a quien lo trajo (R3). En savepoint: nunca revierte este cobro.
  // "Primer cobro" = el primero aprobado desde que tiene referidor: un complejo
  // al que soporte le asignó referidor ya pagando lo gana en la renovación.
  // No se usa `last_payment_at` porque soporte lo escribe sin pago
  // (`transitionToActiveFromAny`). Igual lo aprueba el founder (R4).
  await markReferralRewardEarned(tenantId, tx)

  const tenantInfo = await loadTenantInfo(tenantId, tx)
  if (tenantInfo && template) {
    await enqueueTenantOwnerNotification(
      {
        tenantId,
        templateName: template,
        triggerEvent: 'subscription_payment_approved',
        content: {
          ownerName: tenantInfo.ownerName ?? '',
          tenantName: tenantInfo.tenantName,
          planName: sub.plan_name,
          periodEnd: formatDate(newPeriodEnd),
        },
      },
      tx,
      { onlyRole: 'admin' },
    )
  }

  return { alreadyProcessed: false }
}
