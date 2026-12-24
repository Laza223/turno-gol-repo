/**
 * Un aviso de MercadoPago con firma inválida (clave mal cargada) es plata cobrada
 * que acá no entra. Además del log, sale un mail a los super admins, con freno:
 * el endpoint es público y no puede convertirse en un generador de mails.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'
import { NextRequest } from 'next/server'

const sendOpsAlerts = vi.fn()

vi.mock('@/modules/super-admin/ops-alerts.service', () => ({
  sendOpsAlerts,
  artHourKey: () => '2027-03-01T10',
}))
vi.mock('@/shared/db/client', () => ({
  getDb: () => ({}),
  getWorkerDb: () => ({ pool: 'worker' }),
  getWorkerSql: () => ({}),
  withTenantContext: vi.fn(),
}))
vi.mock('@/modules/payments/mock-mp', () => ({
  MP_MOCK_ENABLED: false,
  computeMpMockEnabled: () => false,
}))
vi.mock('@/modules/billing/billing.gateway', () => ({
  getBillingGateway: () => ({ resolveSubscriptionTenant: vi.fn() }),
}))
vi.mock('@/shared/jobs/boss', () => ({ getBoss: async () => ({ send: vi.fn() }) }))
vi.mock('@/shared/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const FIRMA_MP = {
  'x-signature': 'ts=1,v1=firma-falsa',
  'x-request-id': 'req-1',
}

function post(headers: Record<string, string>): NextRequest {
  return new NextRequest('https://turnogol.app/api/webhooks/mercadopago?tenant=x', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ id: 1, type: 'payment', data: { id: '123456' } }),
  })
}

// El primer import() transforma el grafo del route: corre bajo el hookTimeout.
beforeAll(async () => {
  await import('@/app/api/webhooks/mercadopago/route')
}, 60_000)

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('MP_WEBHOOK_SECRET', 'secreto-suscripciones')
  vi.stubEnv('MP_WEBHOOK_SECRET_CHECKOUT', 'secreto-checkout')
  sendOpsAlerts.mockReset().mockResolvedValue([])
})

afterEach(() => {
  vi.unstubAllEnvs()
})

async function postear(headers: Record<string, string>): Promise<Response> {
  const { POST } = await import('@/app/api/webhooks/mercadopago/route')
  return POST(post(headers))
}

describe('webhook de MercadoPago: aviso por mail del rechazo de firma', () => {
  it('una firma que no valida manda el mail y sigue contestando 401', async () => {
    const res = await postear(FIRMA_MP)

    expect(res.status).toBe(401)
    expect(sendOpsAlerts).toHaveBeenCalledTimes(1)
    const [db, alerts] = sendOpsAlerts.mock.calls[0]!
    // `ops_alerts` y `system_admins` son solo del pool worker.
    expect(db).toEqual({ pool: 'worker' })
    expect(alerts).toHaveLength(1)
    expect(alerts[0].key).toBe('mp-firma-rechazada:2027-03-01T10')
    expect(alerts[0].lines.join(' ')).toContain('Revisá que MP_WEBHOOK_SECRET')
    // Ni la firma ni el id del aviso viajan en el mail.
    expect(JSON.stringify(alerts)).not.toContain('firma-falsa')
    expect(JSON.stringify(alerts)).not.toContain('123456')
  })

  it('nombra la clave que falta', async () => {
    vi.stubEnv('MP_WEBHOOK_SECRET_CHECKOUT', '')

    await postear(FIRMA_MP)

    expect(sendOpsAlerts.mock.calls[0]![1][0].lines.join(' ')).toContain(
      'Falta configurar MP_WEBHOOK_SECRET_CHECKOUT en Vercel.',
    )
  })

  it('muchos rechazos en el mismo minuto hacen un solo intento', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-03-01T13:00:05Z'))
    try {
      await postear(FIRMA_MP)
      await postear(FIRMA_MP)
      await postear(FIRMA_MP)
      expect(sendOpsAlerts).toHaveBeenCalledTimes(1)

      vi.setSystemTime(new Date('2027-03-01T13:01:05Z'))
      await postear(FIRMA_MP)
      expect(sendOpsAlerts).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['sin firma', { 'x-request-id': 'req-1' }],
    ['sin x-request-id', { 'x-signature': 'ts=1,v1=x' }],
    ['con una firma que no tiene la forma de MP', { ...FIRMA_MP, 'x-signature': 'cualquiera' }],
  ])('un POST %s (un escáner) no manda nada', async (_caso, headers) => {
    const res = await postear(headers as Record<string, string>)

    expect(res.status).toBe(401)
    expect(sendOpsAlerts).not.toHaveBeenCalled()
  })

  it('una firma válida pero vieja no manda el mail de las claves', async () => {
    const ts = Date.now() - 24 * 60 * 60 * 1000
    const v1 = createHmac('sha256', 'secreto-checkout')
      .update(`id:123456;request-id:req-1;ts:${ts};`)
      .digest('hex')

    const res = await postear({ 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'req-1' })

    expect(res.status).toBe(401)
    expect(sendOpsAlerts).not.toHaveBeenCalled()
  })

  it('si el aviso falla, el rechazo sigue siendo 401', async () => {
    sendOpsAlerts.mockRejectedValue(new Error('db caída'))

    const res = await postear(FIRMA_MP)

    expect(res.status).toBe(401)
  })
})
