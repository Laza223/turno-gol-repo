import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sendWhatsappText } from '@/lib/kapso/client'

const fetchMock = vi.fn<typeof fetch>()

/** Kapso contesta 200 recién a los `ms`, salvo que antes corten el pedido. */
function respondsAfter(ms: number): typeof fetch {
  return (_url, init) =>
    new Promise<Response>((resolve, reject) => {
      const signal = init?.signal
      signal?.addEventListener('abort', () => reject(signal.reason as Error))
      setTimeout(
        () => resolve(new Response(JSON.stringify({ messages: [{ id: 'wamid.out' }] }))),
        ms,
      )
    })
}

const send = () => sendWhatsappText({ phoneNumberId: 'pn-1', to: '5491100000000', body: 'Hola' })

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('KAPSO_API_KEY', 'k-test')
  vi.stubGlobal('fetch', fetchMock)
  // El reloj falso no maneja `AbortSignal.timeout`: se rearma sobre `setTimeout`.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), ms)
    return controller.signal
  })
})
afterEach(() => {
  fetchMock.mockReset()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('envío de mensajes por Kapso', () => {
  it('da por enviado un mensaje que Kapso confirma a los 10,76 s', async () => {
    fetchMock.mockImplementation(respondsAfter(10_760))

    const result = expect(send()).resolves.toEqual({ waMessageId: 'wamid.out' })
    await vi.advanceTimersByTimeAsync(10_760)
    await result
  })

  it('corta si Kapso no contesta en 30 s', async () => {
    fetchMock.mockImplementation(respondsAfter(60_000))

    const result = expect(send()).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.advanceTimersByTimeAsync(30_000)
    await result
  })
})
