// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { collectEarlyErrors, EARLY_ERRORS_MAX, flushEarlyErrors } from '@/lib/sentry-early-errors'

function throwOnWindow(error: Error): void {
  window.dispatchEvent(new ErrorEvent('error', { error, message: error.message }))
}

function rejectOnWindow(reason: unknown): void {
  const event = new Event('unhandledrejection')
  Object.assign(event, { reason })
  window.dispatchEvent(event)
}

describe('collectEarlyErrors', () => {
  it('junta error y unhandledrejection hasta que se vacía', () => {
    const early = collectEarlyErrors(window)
    const boom = new Error('boom')
    throwOnWindow(boom)
    rejectOnWindow('nope')

    expect(early.drain()).toEqual([
      { error: boom, kind: 'onerror' },
      { error: 'nope', kind: 'onunhandledrejection' },
    ])
  })

  it('deja de escuchar al vaciar: lo siguiente es del SDK, no se duplica', () => {
    const early = collectEarlyErrors(window)
    early.drain()
    throwOnWindow(new Error('despues'))
    expect(early.drain()).toEqual([])
  })

  it('si el evento no trae `error` usa el mensaje, y sin ninguno de los dos lo ignora', () => {
    const early = collectEarlyErrors(window)
    window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.' }))
    window.dispatchEvent(new ErrorEvent('error', {}))
    const [only, ...rest] = early.drain()
    expect(only.error).toBeInstanceOf(Error)
    expect((only.error as Error).message).toBe('Script error.')
    expect(rest).toEqual([])
  })

  it('no crece sin límite', () => {
    const early = collectEarlyErrors(window)
    for (let i = 0; i < EARLY_ERRORS_MAX + 25; i++) throwOnWindow(new Error(`e${i}`))
    expect(early.drain()).toHaveLength(EARLY_ERRORS_MAX)
  })
})

describe('flushEarlyErrors', () => {
  it('entrega cada error marcado como no manejado', () => {
    const capture = vi.fn()
    const err = new Error('x')
    flushEarlyErrors(
      [
        { error: err, kind: 'onerror' },
        { error: 'r', kind: 'onunhandledrejection' },
      ],
      capture,
    )
    expect(capture).toHaveBeenNthCalledWith(1, err, {
      mechanism: { handled: false, type: 'onerror' },
    })
    expect(capture).toHaveBeenNthCalledWith(2, 'r', {
      mechanism: { handled: false, type: 'onunhandledrejection' },
    })
  })
})

/**
 * La prueba de fondo: con el SDK real, un error lanzado ANTES de `Sentry.init` no
 * llega a `beforeSend` (lo que pasaba con el #418 de la home), y con el buffer sí.
 */
describe('error lanzado antes de Sentry.init (SDK real)', () => {
  const DSN = 'https://publickey@o0.ingest.sentry.io/0'

  // La primera carga del SDK tarda segundos con la máquina ocupada: en el hook corre contra
  // el `hookTimeout` y no contra el tiempo del test.
  beforeAll(async () => {
    await import('@sentry/nextjs')
  })

  afterEach(async () => {
    const Sentry = await import('@sentry/nextjs')
    await Sentry.close()
  })

  async function initConBeforeSend() {
    const Sentry = await import('@sentry/nextjs')
    const beforeSend = vi.fn(() => null) // null: nada sale de la prueba
    Sentry.init({ dsn: DSN, beforeSend })
    return { Sentry, beforeSend }
  }

  // `flush` espera a que el cliente termine de procesar todo lo capturado (beforeSend
  // incluido). Una espera fija (eran 20 ms) no alcanzaba con la máquina ocupada: el evento
  // seguía en proceso y el test fallaba sin que el código anduviera mal.
  it('sin buffer se pierde (el bug)', async () => {
    throwOnWindow(new Error('React error #418'))
    const { Sentry, beforeSend } = await initConBeforeSend()
    await Sentry.flush(5000)
    expect(beforeSend).not.toHaveBeenCalled()
  })

  it('con buffer llega a beforeSend después del init', async () => {
    const early = collectEarlyErrors(window)
    const err = new Error('React error #418')
    throwOnWindow(err)

    const { Sentry, beforeSend } = await initConBeforeSend()
    flushEarlyErrors(early.drain(), (e, hint) => Sentry.captureException(e, hint))
    await Sentry.flush(5000)

    expect(beforeSend).toHaveBeenCalledTimes(1)
    const [event, hint] = beforeSend.mock.calls[0] as unknown as [
      {
        exception?: {
          values?: Array<{ value?: string; mechanism?: { handled?: boolean; type?: string } }>
        }
      },
      { originalException?: unknown },
    ]
    expect(hint.originalException).toBe(err)
    expect(event.exception?.values?.[0]?.value).toBe('React error #418')
    expect(event.exception?.values?.[0]?.mechanism).toMatchObject({
      handled: false,
      type: 'onerror',
    })
  })
})

describe('cableado en instrumentation-client', () => {
  it('empieza a juntar antes de la carga diferida y entrega después de Sentry.init', () => {
    const src = readFileSync(resolve(process.cwd(), 'instrumentation-client.ts'), 'utf8')
    expect(src).toContain('collectEarlyErrors(window)')
    expect(src.indexOf('Sentry.init(')).toBeGreaterThan(-1)
    expect(src.indexOf('flushEarlyErrors(early.drain()')).toBeGreaterThan(
      src.indexOf('Sentry.init('),
    )
    // El SDK sigue cargando diferido: nada de import estático (presupuesto de LCP).
    expect(src).not.toMatch(/^import .* from '@sentry\//m)
  })
})
