import { beforeEach, describe, expect, it, vi } from 'vitest'

// ENS-20 (b, c, d): un pago aprobado durante el ciclo de dunning debe
// reactivar el tenant sea cual sea el estado en que esté atascado, no solo
// past_due. Antes del fix, `canceled` quedaba explícitamente excluido
// (no-op, "preapproval debería estar cancelada en MP, ignorar") — pero
// billing.service.reactivate() YA permite pedir un preapproval NUEVO desde
// canceled/churned/suspended/blocked (ver ENS-20): el webhook de ESE pago
// nuevo llegaba y onPaymentApproved lo ignoraba en silencio, dejando al
// tenant pago-pero-nunca-reactivado.
//
// Fix 2b (R2 🔴 — "un pago en vuelo no deshace una baja voluntaria"): el
// bloque de abajo ("Fix 2b — matching de preapproval") cubre el caso
// contrario: un pago aprobado de un preapproval que NO matchea la
// suscripción actual (típicamente porque `cancel()` la limpió a NULL, Fix
// 2a) NO debe reactivar. `preapprovalId`/`mpPaymentId` son parámetros nuevos
// y OPCIONALES — `undefined` (caller no los conoce, ej. estos primeros tests
// y todo caller preexistente) sigue confiando en la máquina de estados como
// antes; solo un valor explícito que NO matchea bloquea.

vi.mock('@/modules/billing/lifecycle.service', () => ({
  transitionTrialingToActive: vi.fn(),
  transitionPastDueToActive: vi.fn(),
  transitionToActiveFromAny: vi.fn(),
}))
vi.mock('@/modules/notifications/notification.service', () => ({
  enqueueTenantOwnerNotification: vi.fn(),
}))
vi.mock('@/lib/sentry', () => ({ captureMessage: vi.fn() }))
// La tx corta de `cancelOrphanPreapproval`: se anota si sigue abierta.
const db = vi.hoisted(() => ({ tx: undefined as unknown, abierta: false }))
vi.mock('@/shared/db/client', () => ({
  withTenantContext: async (_id: string, fn: (tx: unknown) => Promise<unknown>) => {
    db.abierta = true
    try {
      return await fn(db.tx)
    } finally {
      db.abierta = false
    }
  },
}))
// El premio de referidos tiene su propia suite (referrals-b3); acá solo importa el cobro.
vi.mock('@/modules/referrals/referral-reward.service', () => ({
  markReferralRewardEarned: vi.fn(),
}))

import { cancelOrphanPreapproval, onPaymentApproved } from '@/modules/billing/dunning.service'
import {
  transitionPastDueToActive,
  transitionToActiveFromAny,
  transitionTrialingToActive,
} from '@/modules/billing/lifecycle.service'
import { enqueueTenantOwnerNotification } from '@/modules/notifications/notification.service'
import { captureMessage } from '@/lib/sentry'
import { MockGateway } from '@/modules/payments/mp-gateway.mock'
import { MpGatewayError } from '@/modules/payments/payment.errors'
import type { DbTx } from '@/shared/db/client'

const TENANT_ID = 'tenant-1'
const PAID_AT = new Date('2027-04-20T00:00:00Z')

function makeTx(status: string, mpSubscriptionId: string | null = 'mp-1') {
  const subRow = {
    status,
    billing_cycle: 'monthly',
    current_period_end: '2027-05-01T00:00:00Z',
    mp_subscription_id: mpSubscriptionId,
    plan_name: 'Predio',
  }
  const tenantInfoRow = { tenantName: 'Club Norte', ownerName: 'Marcelo' }
  const execute = vi
    .fn()
    .mockResolvedValueOnce([{ id: 'lock-1' }]) // lockWebhook: evento fresco (INSERT ... RETURNING id)
    .mockResolvedValueOnce([subRow]) // loadSub
    .mockResolvedValueOnce([tenantInfoRow]) // loadTenantInfo
  return { execute } as unknown as DbTx
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('onPaymentApproved — recovery desde estados de dunning (ENS-20)', () => {
  it.each(['suspended', 'blocked', 'churned', 'canceled', 'trial_expired', 'free'])(
    '%s → active vía transitionToActiveFromAny (nunca no-op), con el preapproval del pago matcheando el vigente',
    async (status) => {
      const tx = makeTx(status, 'mp-1')
      const result = await onPaymentApproved(
        TENANT_ID,
        `mp-evt-${status}`,
        'subscription_authorized_payment',
        { test: 1 },
        PAID_AT,
        tx,
        `mp-pay-${status}`,
        'mp-1', // matchea sub.mp_subscription_id
      )

      expect(result.alreadyProcessed).toBe(false)
      expect(transitionToActiveFromAny).toHaveBeenCalledTimes(1)
      expect(transitionToActiveFromAny).toHaveBeenCalledWith(
        TENANT_ID,
        PAID_AT,
        expect.any(Date),
        tx,
      )
      expect(transitionPastDueToActive).not.toHaveBeenCalled()
      expect(transitionTrialingToActive).not.toHaveBeenCalled()
      expect(enqueueTenantOwnerNotification).toHaveBeenCalledTimes(1)
      expect(enqueueTenantOwnerNotification).toHaveBeenCalledWith(
        expect.objectContaining({ templateName: 'subscription_renewed' }),
        tx,
        { onlyRole: 'admin' },
      )
      expect(captureMessage).not.toHaveBeenCalled()
    },
  )

  it('past_due sigue yendo por transitionPastDueToActive (dispatch sin cambios), preapproval matcheando', async () => {
    const tx = makeTx('past_due', 'mp-1')
    await onPaymentApproved(
      TENANT_ID,
      'mp-evt-past-due',
      'subscription_authorized_payment',
      { test: 1 },
      PAID_AT,
      tx,
      'mp-pay-past-due',
      'mp-1',
    )
    expect(transitionPastDueToActive).toHaveBeenCalledTimes(1)
    expect(transitionToActiveFromAny).not.toHaveBeenCalled()
    expect(captureMessage).not.toHaveBeenCalled()
  })
})

// ─── Fix 2b — matching de preapproval (R2 🔴) ───────────────────────────────

describe('onPaymentApproved — Fix 2b: solo reactiva si el preapproval del pago matchea el vigente (R2 🔴)', () => {
  it('(iii) canceled con mp_subscription_id NULL (baja voluntaria, Fix 2a) + pago de un preapproval viejo en vuelo → NO reactiva, alerta, sin mail', async () => {
    const tx = makeTx('canceled', null)

    const result = await onPaymentApproved(
      TENANT_ID,
      'mp-evt-orphan',
      'subscription_authorized_payment',
      { test: 1 },
      PAID_AT,
      tx,
      'mp-pay-orphan',
      'mp-old-canceled', // el preapproval YA cancelado, en vuelo
    )

    expect(result.alreadyProcessed).toBe(false)
    expect(transitionToActiveFromAny).not.toHaveBeenCalled()
    expect(transitionPastDueToActive).not.toHaveBeenCalled()
    expect(transitionTrialingToActive).not.toHaveBeenCalled()
    expect(enqueueTenantOwnerNotification).not.toHaveBeenCalled() // sin mail subscription_renewed
    expect(captureMessage).toHaveBeenCalledTimes(1)
    expect(captureMessage).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        level: 'warning',
        extra: expect.objectContaining({
          tenantId: TENANT_ID,
          mpPaymentId: 'mp-pay-orphan',
          preapprovalId: 'mp-old-canceled',
        }),
      }),
    )
  })

  it('mismatch en past_due (preapproval distinto al vigente, no null) → NO reactiva', async () => {
    const tx = makeTx('past_due', 'mp-current')

    await onPaymentApproved(
      TENANT_ID,
      'mp-evt-mismatch-pd',
      'subscription_authorized_payment',
      { test: 1 },
      PAID_AT,
      tx,
      'mp-pay-mismatch',
      'mp-different',
    )

    expect(transitionPastDueToActive).not.toHaveBeenCalled()
    expect(enqueueTenantOwnerNotification).not.toHaveBeenCalled()
    expect(captureMessage).toHaveBeenCalledTimes(1)
  })

  it('active con preapproval que no matchea → NO extiende el período (defensa en profundidad, misma clase)', async () => {
    const tx = makeTx('active', 'mp-current')

    await onPaymentApproved(
      TENANT_ID,
      'mp-evt-mismatch-active',
      'subscription_authorized_payment',
      { test: 1 },
      PAID_AT,
      tx,
      'mp-pay-mismatch-active',
      'mp-different',
    )

    expect(enqueueTenantOwnerNotification).not.toHaveBeenCalled()
    expect(captureMessage).toHaveBeenCalledTimes(1)
    // El mismatch corta ANTES de loadTenantInfo y del UPDATE que extiende
    // current_period_end: solo lockWebhook + loadSub corrieron.
    expect((tx.execute as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2)
  })

  it('preapprovalId NO provisto (undefined, caller que no lo conoce) → compat retro: confía en la máquina de estados', async () => {
    const tx = makeTx('suspended', 'mp-1')

    const result = await onPaymentApproved(
      TENANT_ID,
      'mp-evt-legacy-caller',
      'subscription_authorized_payment',
      { test: 1 },
      PAID_AT,
      tx,
      // sin mpPaymentId ni preapprovalId — firma vieja de 6 args
    )

    expect(result.alreadyProcessed).toBe(false)
    expect(transitionToActiveFromAny).toHaveBeenCalledTimes(1)
    expect(captureMessage).not.toHaveBeenCalled()
  })

  it('preapprovalId explícitamente null (MP no lo devolvió) + mp_subscription_id también NULL → NO reactiva (ambigüedad = no confiar)', async () => {
    const tx = makeTx('canceled', null)

    await onPaymentApproved(
      TENANT_ID,
      'mp-evt-both-null',
      'subscription_authorized_payment',
      { test: 1 },
      PAID_AT,
      tx,
      'mp-pay-both-null',
      null,
    )

    expect(transitionToActiveFromAny).not.toHaveBeenCalled()
    expect(captureMessage).toHaveBeenCalledTimes(1)
  })
})

// ─── Fix "checkout viejo pagado": cancelación del preapproval huérfano ─────
//
// Alguien vuelve atrás en el navegador (el checkout se abre con
// `window.location.assign`) y paga un link viejo que `subscribe()`/
// `reactivate()` dejó `pending`-sin-cancelar a propósito (Fix "no cancelar un
// checkout que nunca se pagó"). El mismatch de arriba sigue sin reactivar; acá
// se cancela además el huérfano en MP, antes de la tx que aplica el cobro, para
// que no siga cobrando meses sin referencia en la DB.

describe('cancelOrphanPreapproval — cancela el huérfano sin transacción abierta', () => {
  const INPUT = {
    tenantId: TENANT_ID,
    mpPaymentId: 'mp-pay-orphan',
    preapprovalId: 'mp-old-pending-checkout',
    chargeKey: 'sub-charge:mp-pay-orphan',
  }

  /** La tx corta: primero busca el cobro ya aplicado, después lee la suscripción. */
  function lectura(mpSubscriptionId: string | null, yaAplicado = false) {
    const execute = vi
      .fn()
      .mockResolvedValueOnce(yaAplicado ? [{ '?column?': 1 }] : [])
      .mockResolvedValueOnce([{ mp_subscription_id: mpSubscriptionId }])
    db.tx = { execute }
  }

  function gatewayQueMira() {
    const llamadas: Array<{ id: string; conTxAbierta: boolean }> = []
    return {
      llamadas,
      cancelPreapproval: vi.fn(async (id: string) => {
        llamadas.push({ id, conTxAbierta: db.abierta })
      }),
    }
  }

  it.each([['mp-current'], [null]])(
    'vigente %s: cancela el preapproval del cobro, ya fuera de la tx',
    async (vigente) => {
      lectura(vigente)
      const gateway = gatewayQueMira()

      await expect(cancelOrphanPreapproval(INPUT, gateway)).resolves.toBe(true)

      expect(gateway.llamadas).toEqual([{ id: 'mp-old-pending-checkout', conTxAbierta: false }])
    },
  )

  it('el cobro es del preapproval vigente → no cancela nada', async () => {
    lectura('mp-old-pending-checkout')
    const gateway = gatewayQueMira()

    await expect(cancelOrphanPreapproval(INPUT, gateway)).resolves.toBe(false)

    expect(gateway.cancelPreapproval).not.toHaveBeenCalled()
  })

  it('el cobro ya se aplicó por la otra notificación → no cancela nada', async () => {
    lectura('mp-current', true)
    const gateway = gatewayQueMira()

    await expect(cancelOrphanPreapproval(INPUT, gateway)).resolves.toBe(false)

    expect(gateway.cancelPreapproval).not.toHaveBeenCalled()
  })

  it('cancelar devuelve "ya estaba cancelado en MP" → tolera', async () => {
    lectura(null)
    const gateway = new MockGateway()
    gateway.cancelPreapprovalError = new MpGatewayError(
      'Failed to cancel MP preapproval mp-old-pending-checkout',
      { message: 'You can not modify a cancelled preapproval.', status: 400 },
    )

    await expect(cancelOrphanPreapproval(INPUT, gateway)).resolves.toBe(true)

    expect(captureMessage).not.toHaveBeenCalled()
  })

  it('cancelar tira otro error → propaga Y alerta con level error (no queda tapado)', async () => {
    lectura('mp-current')
    const gateway = new MockGateway()
    gateway.cancelPreapprovalError = new Error('MP 500')

    await expect(cancelOrphanPreapproval(INPUT, gateway)).rejects.toThrow('MP 500')

    // Si pg-boss agota los reintentos, este `error` (no `warning`) es la única
    // alerta de que quedó un cobro sin cancelar y sin devolver a mano.
    expect(captureMessage).toHaveBeenCalledTimes(1)
    expect(captureMessage).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        level: 'error',
        extra: expect.objectContaining({
          tenantId: TENANT_ID,
          preapprovalId: 'mp-old-pending-checkout',
          canceledOrphan: false,
          error: 'MP 500',
        }),
      }),
    )
  })
})

describe('onPaymentApproved — cobro que no es del vigente, según lo que pasó antes', () => {
  const aplicar = (tx: DbTx, preapprovalId: string | null, orphanCanceled?: boolean) =>
    onPaymentApproved(
      TENANT_ID,
      'mp-evt-orphan',
      'subscription_authorized_payment',
      { test: 1 },
      PAID_AT,
      tx,
      'mp-pay-orphan',
      preapprovalId,
      undefined,
      orphanCanceled,
    )

  it('ya cancelado → no activa y lo deja anotado en el aviso', async () => {
    await aplicar(makeTx('past_due', 'mp-current'), 'mp-old', true)

    expect(transitionPastDueToActive).not.toHaveBeenCalled()
    expect(captureMessage).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ extra: expect.objectContaining({ canceledOrphan: true }) }),
    )
  })

  it('el vigente cambió entre el chequeo y la tx → tira para reintentar, no lo marca hecho', async () => {
    await expect(aplicar(makeTx('past_due', 'mp-current'), 'mp-old', false)).rejects.toThrow(
      /se reintenta/,
    )

    expect(captureMessage).not.toHaveBeenCalled()
  })

  it('sin preapproval en el cobro no hay nada que cancelar ni que reintentar', async () => {
    await aplicar(makeTx('canceled', null), null, false)

    expect(captureMessage).toHaveBeenCalledTimes(1)
  })
})
