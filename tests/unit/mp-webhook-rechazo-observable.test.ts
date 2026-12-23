/**
 * Un webhook rechazado tiene que dejar rastro de POR QUÉ.
 *
 * Los tres rechazos del route (`invalid payload`, `invalid signature`,
 * `missing tenant`) se veían iguales en los logs de Vercel: una línea
 * `POST /api/webhooks/mercadopago 400` sin causa. Diagnosticar el cobro de
 * suscripciones costó reproducir el payload a mano contra producción dos veces
 * seguidas (#176 y #177), así que el rechazo mudo es en sí mismo el bug.
 *
 * Lo que se loguea es FORMA, no contenido: tipo de evento y formato del id.
 * Nunca el payload entero, y nada que identifique a una persona.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'

const SECRET = 'secreto-de-prueba'
const SECRET_CHECKOUT = 'secreto-de-prueba-checkout'
const warn = vi.fn()
const error = vi.fn()

vi.mock('@/modules/payments/mock-mp', () => ({
  MP_MOCK_ENABLED: false,
  // Lo usa `webhookPayloadSchema` para el doble candado de los ids MOCK-*.
  computeMpMockEnabled: () => false,
}))
vi.mock('@/modules/billing/billing.gateway', () => ({
  getBillingGateway: () => ({ resolveSubscriptionTenant: vi.fn() }),
}))
vi.mock('@/shared/jobs/boss', () => ({ getBoss: async () => ({ send: vi.fn() }) }))
// El mail del rechazo de firma tiene su archivo (mp-webhook-signature-alert.test.ts).
vi.mock('@/modules/super-admin/ops-alerts.service', () => ({
  sendOpsAlerts: vi.fn(),
  artHourKey: () => 'hora',
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { warn, error, info: vi.fn(), debug: vi.fn() },
}))

const URL_WEBHOOK = 'https://turnogol.app/api/webhooks/mercadopago'

function firmar(dataId: string): Record<string, string> {
  // Instante actual, no uno congelado: desde el hardening de la auditoría
  // integral del 2026-09-06 el manifiesto tiene ventana de antigüedad, y un
  // `ts` fijo de 2023 haría que estas firmas válidas se rechacen por viejas.
  const ts = String(Date.now())
  const v1 = createHmac('sha256', SECRET)
    .update(`id:${dataId.toLowerCase()};request-id:req-1;ts:${ts};`)
    .digest('hex')
  return {
    'x-signature': `ts=${ts},v1=${v1}`,
    'x-request-id': 'req-1',
    'content-type': 'application/json',
  }
}

async function postear(
  payload: unknown,
  headers: Record<string, string>,
  url = URL_WEBHOOK,
): Promise<Response> {
  const { POST } = await import('@/app/api/webhooks/mercadopago/route')
  const { NextRequest } = await import('next/server')
  return POST(new NextRequest(url, { method: 'POST', headers, body: JSON.stringify(payload) }))
}

/** El último `logger.warn`, ya desarmado en su objeto de contexto. */
function ultimoWarn(): Record<string, unknown> {
  expect(warn).toHaveBeenCalled()
  const call = warn.mock.calls.at(-1)
  return (call?.[1] ?? {}) as Record<string, unknown>
}

describe('webhook de MercadoPago — todo rechazo queda explicado en el log', () => {
  const env = process.env as Record<string, string | undefined>
  const secretOriginal = env['MP_WEBHOOK_SECRET']
  const checkoutOriginal = env['MP_WEBHOOK_SECRET_CHECKOUT']

  // El primer `import()` del route compila y evalúa su grafo entero (~2 s sin
  // carga, más de 10 s con la máquina ocupada): hecho dentro de un `it` se come
  // el `testTimeout` y el primer caso caía por timeout. Acá corre bajo el
  // `hookTimeout`, y los casos encuentran el módulo ya en caché.
  beforeAll(async () => {
    await import('@/app/api/webhooks/mercadopago/route')
    await import('next/server')
  })

  beforeEach(() => {
    // Sin `vi.resetModules()` a propósito: `verifyWebhookSignature` lee
    // `process.env.MP_WEBHOOK_SECRET` en cada llamada, así que cambiarlo acá
    // alcanza sin recompilar. Reseteando, cada caso recompilaba el grafo entero
    // del route (~2,5 s el primero) y el archivo se ponía rojo por timeout
    // cuando la suite completa competía por CPU — verde al correrlo solo.
    warn.mockReset()
    error.mockReset()
    env['MP_WEBHOOK_SECRET'] = SECRET
    // Estado conocido: los casos que necesitan la segunda clave la ponen ellos.
    delete env['MP_WEBHOOK_SECRET_CHECKOUT']
  })

  // Bajo `singleThread` el `process.env` es el MISMO para todos los archivos del
  // worker: sin esto, las dos claves quedaban puestas para todo lo que corriera
  // después, y qué archivo las veía dependía del orden de ejecución.
  afterEach(() => {
    if (secretOriginal === undefined) delete env['MP_WEBHOOK_SECRET']
    else env['MP_WEBHOOK_SECRET'] = secretOriginal

    if (checkoutOriginal === undefined) delete env['MP_WEBHOOK_SECRET_CHECKOUT']
    else env['MP_WEBHOOK_SECRET_CHECKOUT'] = checkoutOriginal
  })

  it('un payload que no pasa el schema dice qué tipo era y qué forma tenía el id', async () => {
    const res = await postear(
      // Un `payment` con hash: exactamente el caso que el #177 dejó rechazado a
      // propósito. Sin el log, este 400 es indistinguible de los otros dos.
      { id: 1, type: 'payment', data: { id: '5c6294a93fe04f309344f654479e633b' } },
      { 'content-type': 'application/json' },
    )

    expect(res.status).toBe(400)
    expect(ultimoWarn()).toMatchObject({
      motivo: 'invalid payload',
      status: 400,
      eventType: 'payment',
      formaDataId: 'hex(32)',
    })
  })

  it('una firma inválida se distingue de un payload inválido', async () => {
    const res = await postear(
      { id: 1, type: 'subscription_preapproval', data: { id: '123456' } },
      {
        'x-signature': 'ts=1,v1=firma-falsa',
        'x-request-id': 'req-1',
        'content-type': 'application/json',
      },
    )

    expect(res.status).toBe(401)
    expect(ultimoWarn()).toMatchObject({
      motivo: 'invalid signature',
      eventType: 'subscription_preapproval',
      formaDataId: 'numerico(6)',
    })
  })

  it('un evento sin complejo y sin forma de resolverlo se registra como tal', async () => {
    // `payment` y los dos de suscripción ya no caen acá: a esos se les pregunta
    // a MercadoPago de quién son. Queda el resto de los tipos que el canal
    // global del panel manda y que no sabemos atribuir a nadie.
    const res = await postear(
      { id: 1, type: 'chargebacks', data: { id: '123456789' } },
      firmar('123456789'),
    )

    expect(res.status).toBe(400)
    expect(ultimoWarn()).toMatchObject({ motivo: 'missing tenant', eventType: 'chargebacks' })
  })

  // ─── Una clave sin configurar es un error de configuración, no tráfico hostil ──
  //
  // El 2026-08-28 la sonda de firma dio 401 contra producción para la app de
  // Checkout Pro: sus avisos de seña se estaban descartando con el pago ya hecho
  // del otro lado. El único rastro era el `warn` de arriba, que no llega a Sentry
  // y no distingue "falta la clave" de "la firma no coincide". Como la clave de
  // Checkout Pro es `.optional()` en `env.ts` a propósito, el arranque tampoco
  // avisa: este es el único lugar donde la ausencia se puede notar.

  it('avisa como error cuando rechaza una firma y falta la clave de Checkout Pro', async () => {
    const res = await postear(
      { id: 1, type: 'payment', data: { id: '123456' } },
      {
        'x-signature': 'ts=1,v1=firma-falsa',
        'x-request-id': 'req-1',
        'content-type': 'application/json',
      },
    )

    expect(res.status).toBe(401)
    expect(error).toHaveBeenCalled()
    expect(error.mock.calls.at(-1)?.[1]).toMatchObject({
      suscripcionesConfigurada: true,
      checkoutConfigurada: false,
    })
  })

  it('con las dos claves puestas, una firma inválida NO se reporta como error', async () => {
    // Acá el 401 puede ser tráfico hostil y no hay nada que arreglar: si esto
    // fuera `error`, cualquiera que golpee el endpoint llenaría Sentry de ruido.
    env['MP_WEBHOOK_SECRET_CHECKOUT'] = SECRET_CHECKOUT

    const res = await postear(
      { id: 1, type: 'payment', data: { id: '123456' } },
      {
        'x-signature': 'ts=1,v1=firma-falsa',
        'x-request-id': 'req-1',
        'content-type': 'application/json',
      },
    )

    expect(res.status).toBe(401)
    expect(error).not.toHaveBeenCalled()
    expect(ultimoWarn()).toMatchObject({ motivo: 'invalid signature' })
  })

  it('no filtra el payload ni el id completo, solo su forma', async () => {
    const ID = '5c6294a93fe04f309344f654479e633b'
    await postear(
      { id: 1, type: 'payment', data: { id: ID } },
      { 'content-type': 'application/json' },
    )

    const contexto = JSON.stringify(ultimoWarn())
    expect(contexto).not.toContain(ID)
    expect(contexto).toContain('hex(32)')
  })

  it('un JSON ilegible no explota al intentar describirlo', async () => {
    const { POST } = await import('@/app/api/webhooks/mercadopago/route')
    const { NextRequest } = await import('next/server')
    const res = await POST(
      new NextRequest(URL_WEBHOOK, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: 'no soy json',
      }),
    )

    expect(res.status).toBe(400)
    expect(ultimoWarn()).toMatchObject({ motivo: 'invalid json' })
  })
})
