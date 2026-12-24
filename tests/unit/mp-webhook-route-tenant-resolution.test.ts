/**
 * El webhook resuelve el complejo cuando MercadoPago no puede mandarlo en la URL.
 *
 * Contexto (verificado en producción el 2026-08-20): **MP no guarda
 * `notification_url` en un preapproval**. El `PUT` devuelve 200 y el campo
 * queda vacío, así que las notificaciones de suscripción llegan por el canal
 * global del panel — una URL fija, sin el `?tenant=` que TurnoGol sí puede
 * poner por operación en las preferencias de seña.
 *
 * Antes eso era un 400 y el cobro recurrente del SaaS no llegaba NUNCA: el
 * complejo pagaba, MP le cobraba todos los meses, y la suscripción se quedaba
 * en `trialing`. Los tests de abajo cubren el camino nuevo y, sobre todo, que
 * el viejo no se haya aflojado: un `payment` sin tenant sigue siendo 400, y una
 * firma inválida sigue cortando ANTES de gastar una llamada a MP.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'

const SECRET = 'secreto-de-prueba'
const TENANT = '11111111-2222-3333-4444-555555555555'

const resolveSubscriptionTenant = vi.fn()
const send = vi.fn()

vi.mock('@/modules/payments/mock-mp', () => ({ MP_MOCK_ENABLED: false }))
vi.mock('@/modules/billing/billing.gateway', () => ({
  getBillingGateway: () => ({ resolveSubscriptionTenant }),
}))
vi.mock('@/shared/jobs/boss', () => ({ getBoss: async () => ({ send }) }))
// El rechazo de firma avisa por mail (mp-webhook-signature-alert.test.ts): acá no.
vi.mock('@/modules/super-admin/ops-alerts.service', () => ({
  sendOpsAlerts: vi.fn(),
  artHourKey: () => 'hora',
}))

function firmar(dataId: string): Record<string, string> {
  // Instante actual, no uno congelado: desde el hardening de la auditoría
  // integral del 2026-09-06 el manifiesto tiene ventana de antigüedad.
  const ts = String(Date.now())
  const manifest = `id:${dataId.toLowerCase()};request-id:req-1;ts:${ts};`
  const v1 = createHmac('sha256', SECRET).update(manifest).digest('hex')
  return {
    'x-signature': `ts=${ts},v1=${v1}`,
    'x-request-id': 'req-1',
    'content-type': 'application/json',
  }
}

/**
 * El grafo del route se carga UNA vez, y en un hook.
 *
 * Importarlo adentro del primer `it` hacía que sus ~2 s de carga (drizzle,
 * schema, payment/billing/notification service) corrieran contra el
 * `testTimeout` de 10 s. Con la suite completa compitiendo por CPU eso se
 * pasaba y el archivo quedaba rojo 2 de cada 4 corridas sobre el mismo commit.
 * Acá se paga contra el `hookTimeout` de 30 s y una sola vez.
 */
let POST: (typeof import('@/app/api/webhooks/mercadopago/route'))['POST']
let NextRequest: (typeof import('next/server'))['NextRequest']

beforeAll(async () => {
  ;({ POST } = await import('@/app/api/webhooks/mercadopago/route'))
  ;({ NextRequest } = await import('next/server'))
})

function postear(
  url: string,
  payload: Record<string, unknown>,
  headers: Record<string, string>,
): Promise<Response> {
  return POST(new NextRequest(url, { method: 'POST', headers, body: JSON.stringify(payload) }))
}

const evento = (type: string, dataId: string) => ({ id: 99, type, data: { id: dataId } })
const SIN_TENANT = 'https://turnogol.app/api/webhooks/mercadopago'

describe('webhook de MercadoPago — resolución del complejo', () => {
  const env = process.env as Record<string, string | undefined>
  const secretOriginal = env['MP_WEBHOOK_SECRET']

  beforeEach(() => {
    // Sin `vi.resetModules()` a propósito: resetear obliga a re-ejecutar el grafo
    // entero del route (drizzle, schema, payment/billing/notification service) en
    // CADA caso. Con eso el archivo tardaba ~3 s aislado y se ponía rojo por
    // timeout cuando la suite completa competía por CPU — un flake que aparecía
    // 2 de cada 4 corridas sobre el mismo commit. No hace falta: lo único que
    // varía entre casos es `MP_WEBHOOK_SECRET`, y `verifyWebhookSignature` lo lee
    // de `process.env` en cada llamada. Mismo arreglo que ya tiene
    // `mp-webhook-rechazo-observable.test.ts`.
    resolveSubscriptionTenant.mockReset()
    send.mockReset()
    env['MP_WEBHOOK_SECRET'] = SECRET
  })

  afterEach(() => {
    if (secretOriginal === undefined) delete env['MP_WEBHOOK_SECRET']
    else env['MP_WEBHOOK_SECRET'] = secretOriginal
  })

  it('resuelve el complejo desde MercadoPago cuando la URL no lo trae', async () => {
    resolveSubscriptionTenant.mockResolvedValue(TENANT)

    const res = await postear(
      SIN_TENANT,
      evento('subscription_authorized_payment', '777'),
      firmar('777'),
    )

    expect(res.status).toBe(200)
    expect(resolveSubscriptionTenant).toHaveBeenCalledWith('subscription_authorized_payment', '777')
    // Lo que importa: el job se encola CON el complejo que dijo MercadoPago.
    expect(send).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ tenantId: TENANT }),
      expect.anything(),
    )
  })

  it('ignora con 200 —no reintenta— si MercadoPago no reconoce el evento', async () => {
    resolveSubscriptionTenant.mockResolvedValue(null)

    const res = await postear(SIN_TENANT, evento('subscription_preapproval', '404'), firmar('404'))

    // 200 a propósito: un preapproval sin `external_reference` (creado a mano en
    // el panel, por ejemplo) no se va a resolver nunca. Un 4xx/5xx haría que MP
    // lo reintente para siempre.
    expect(res.status).toBe(200)
    expect(send).not.toHaveBeenCalled()
  })

  it('devuelve 500 si la consulta a MercadoPago falla, para que reintente', async () => {
    resolveSubscriptionTenant.mockRejectedValue(new Error('MP 503'))

    const res = await postear(SIN_TENANT, evento('subscription_preapproval', '888'), firmar('888'))

    // Distinto del caso de arriba: acá NO sabemos de quién es el evento, así
    // que perderlo sería perder un cobro. 500 = MP reintenta.
    expect(res.status).toBe(500)
    expect(send).not.toHaveBeenCalled()
  })

  it('un `payment` sin tenant también se le pregunta a MercadoPago', async () => {
    // Medido en el historial de notificaciones de producción (2026-08-20): el
    // cobro de la suscripción llega como `payment`, no como evento de
    // suscripción. Si esto vuelve a ser un 400 automático, el SaaS deja de
    // cobrar y nadie se entera.
    resolveSubscriptionTenant.mockResolvedValue(TENANT)

    const res = await postear(SIN_TENANT, evento('payment', '555'), firmar('555'))

    expect(res.status).toBe(200)
    expect(resolveSubscriptionTenant).toHaveBeenCalledWith('payment', '555')
    expect(send).toHaveBeenCalledWith(
      expect.anything(),
      // `source: 'saas'` porque lo resolvió el token MASTER: la plata está en
      // la cuenta de TurnoGol, no en la del complejo.
      expect.objectContaining({ tenantId: TENANT, source: 'saas' }),
      expect.anything(),
    )
  })

  it('un `payment` que MercadoPago no liga a ninguna suscripción se ignora, no se aplica', async () => {
    // Una venta suelta de la cuenta master (un QR, un Point) no es de ningún
    // complejo. El gateway devuelve null y acá no se toca plata de nadie.
    resolveSubscriptionTenant.mockResolvedValue(null)

    const res = await postear(SIN_TENANT, evento('payment', '556'), firmar('556'))

    expect(res.status).toBe(200)
    expect(send).not.toHaveBeenCalled()
  })

  it('un tipo de evento fuera de los tres sigue siendo 400 sin tenant', async () => {
    const res = await postear(SIN_TENANT, evento('chargebacks', '557'), firmar('557'))

    expect(res.status).toBe(400)
    expect(resolveSubscriptionTenant).not.toHaveBeenCalled()
  })

  it('la firma se valida ANTES de consultar a MercadoPago', async () => {
    const res = await postear(SIN_TENANT, evento('subscription_preapproval', '999'), {
      'x-signature': 'ts=1,v1=firma-falsa',
      'x-request-id': 'req-1',
      'content-type': 'application/json',
    })

    expect(res.status).toBe(401)
    // Sin esto, cualquiera con la URL podría hacernos gastar llamadas a MP.
    expect(resolveSubscriptionTenant).not.toHaveBeenCalled()
  })

  it('cuando la URL trae el tenant, no consulta a MercadoPago', async () => {
    const res = await postear(
      `${SIN_TENANT}?tenant=${TENANT}`,
      evento('subscription_preapproval', '111'),
      firmar('111'),
    )

    expect(res.status).toBe(200)
    expect(resolveSubscriptionTenant).not.toHaveBeenCalled()
  })
})
