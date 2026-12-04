import { beforeEach, describe, expect, it, vi } from 'vitest'

// `markMpDisconnected`: el mail al dueño se encola EN la tx de la marca y se
// despacha una sola vez, DESPUÉS del commit, solo si esta llamada hizo la
// transición. El compare-and-set contra Postgres real está en
// `tests/integration/mp-disconnected-mark.test.ts`. Spec:
// `docs/superpowers/specs/2026-10-22-aviso-mp-desconectado-design.md`.

const h = vi.hoisted(() => ({
  withTenantContext: vi.fn(),
  insertSystemAuditLog: vi.fn(),
  enqueueTenantOwnerNotification: vi.fn(),
  dispatchEmail: vi.fn(),
  captureException: vi.fn(),
  /** Filas que devuelve el UPDATE: vacío = el CAS no pasó. */
  updatedRows: [] as Array<{ id: string }>,
  updateAt: 0,
  committed: false,
}))

vi.mock('@/shared/db/client', () => ({ withTenantContext: h.withTenantContext }))
vi.mock('@/shared/db/audit', () => ({ insertSystemAuditLog: h.insertSystemAuditLog }))
vi.mock('@/modules/notifications/notification.service', () => ({
  enqueueTenantOwnerNotification: h.enqueueTenantOwnerNotification,
  dispatchEmail: h.dispatchEmail,
}))
vi.mock('@/lib/sentry', () => ({ captureException: h.captureException }))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

import { markMpDisconnected } from '@/modules/payments/mp-connection.service'

const tx: Record<string, unknown> = {
  // Savepoint del mail: corre sobre la misma tx falsa.
  transaction: (cb: (sp: unknown) => unknown) => cb(tx),
  update: () => ({
    set: () => ({
      where: () => ({
        returning: async () => {
          h.updateAt = Date.now()
          return h.updatedRows
        },
      }),
    }),
  }),
}

const input = {
  tenantId: 'tenant-1',
  usedRefreshToken: 'encrypted-refresh',
  detectedBy: 'webhook' as const,
  mpError: 'invalid_grant' as const,
}

beforeEach(() => {
  vi.clearAllMocks()
  h.updatedRows = [{ id: 'tenant-1' }]
  h.committed = false
  h.withTenantContext.mockImplementation(async (_id: string, cb: (t: unknown) => unknown) => {
    const result = await cb(tx)
    h.committed = true
    return result
  })
  h.enqueueTenantOwnerNotification.mockImplementation(async () => {
    // El mail se encola adentro de la tx de la marca: todo o nada.
    expect(h.committed).toBe(false)
    return ['n-1']
  })
  h.dispatchEmail.mockImplementation(async () => {
    // El despacho nunca sale con la tx abierta.
    expect(h.committed).toBe(true)
  })
})

describe('markMpDisconnected', () => {
  it('con la transición hecha: audita, encola el mail al dueño en la tx y lo despacha después', async () => {
    await expect(markMpDisconnected(input)).resolves.toBe(true)

    expect(h.insertSystemAuditLog).toHaveBeenCalledTimes(1)
    expect(h.enqueueTenantOwnerNotification).toHaveBeenCalledTimes(1)
    expect(h.enqueueTenantOwnerNotification).toHaveBeenCalledWith(
      {
        tenantId: 'tenant-1',
        templateName: 'staff_alert',
        triggerEvent: 'mp.disconnected',
        content: {
          title: 'MercadoPago se desconectó',
          body: expect.any(String),
          url: '/dashboard',
        },
      },
      tx,
      { onlyRole: 'admin' },
    )
    expect(h.dispatchEmail).toHaveBeenCalledTimes(1)
    expect(h.dispatchEmail).toHaveBeenCalledWith('n-1')
  })

  it('si el CAS no pasa (ya marcado o token rotado): ni audit ni mail', async () => {
    h.updatedRows = []

    await expect(markMpDisconnected(input)).resolves.toBe(false)

    expect(h.insertSystemAuditLog).not.toHaveBeenCalled()
    expect(h.enqueueTenantOwnerNotification).not.toHaveBeenCalled()
    expect(h.dispatchEmail).not.toHaveBeenCalled()
  })

  it('espera antes del CAS, para que un refresh concurrente que ganó llegue a persistir', async () => {
    const start = Date.now()
    await markMpDisconnected(input)
    expect(h.updateAt - start).toBeGreaterThanOrEqual(900)
  })

  it('si falla la tx no tira (corre en un camino de error) y no despacha nada', async () => {
    h.withTenantContext.mockRejectedValue(new Error('connection reset'))

    await expect(markMpDisconnected(input)).resolves.toBe(false)

    expect(h.captureException).toHaveBeenCalledTimes(1)
    expect(h.dispatchEmail).not.toHaveBeenCalled()
  })

  it('si falla encolar el mail, la marca igual queda y no se despacha nada', async () => {
    h.enqueueTenantOwnerNotification.mockRejectedValue(new Error('insert failed'))

    await expect(markMpDisconnected(input)).resolves.toBe(true)

    expect(h.insertSystemAuditLog).toHaveBeenCalledTimes(1)
    expect(h.captureException).not.toHaveBeenCalled()
    expect(h.dispatchEmail).not.toHaveBeenCalled()
  })

  it('si falla el despacho, la marca igual quedó (el barrido de send-email levanta el mail)', async () => {
    h.dispatchEmail.mockRejectedValue(new Error('pg-boss caído'))

    await expect(markMpDisconnected(input)).resolves.toBe(true)
  })
})
