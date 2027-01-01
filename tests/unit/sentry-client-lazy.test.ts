import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  addBreadcrumb: vi.fn(),
  calls: 0,
}))

vi.mock('@sentry/nextjs', () => {
  h.calls++
  if (h.calls === 1) {
    throw new Error('ChunkLoadError: Loading chunk sentry failed')
  }
  return {
    captureException: h.captureException,
    captureMessage: h.captureMessage,
    addBreadcrumb: h.addBreadcrumb,
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.resetModules()
  h.calls = 0
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('sentry-client lazy loader', () => {
  it('atrapa ChunkLoadError sin unhandledRejection y reintenta en la llamada siguiente', async () => {
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', onUnhandled)

    try {
      const { captureClientException } = await import('@/lib/sentry-client')

      const firstErr = new Error('first error')
      captureClientException(firstErr)
      await new Promise((r) => setTimeout(r, 20))
      expect(unhandled).toHaveLength(0)
      expect(h.captureException).not.toHaveBeenCalled()

      const secondErr = new Error('second error')
      captureClientException(secondErr)
      await vi.waitFor(() => {
        expect(h.captureException).toHaveBeenCalledWith(secondErr)
      })
      expect(unhandled).toHaveLength(0)
      expect(h.calls).toBe(2)
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })
})
