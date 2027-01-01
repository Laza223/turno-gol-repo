import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return { ...actual, cache: actual.cache ?? (<T>(fn: T): T => fn) }
})

const h = vi.hoisted(() => ({
  getUser: vi.fn(),
  warn: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: h.getUser } }),
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { warn: h.warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}))

import { extractRealAuthUser } from '@/modules/auth/auth.middleware'

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('extractRealAuthUser timeout', () => {
  it('falla cerrado (null) y loguea warn si getUser() no responde en 5s', async () => {
    vi.useFakeTimers()
    h.getUser.mockReturnValue(new Promise(() => {}))

    const pending = extractRealAuthUser()
    await vi.advanceTimersByTimeAsync(5_100)
    const user = await pending

    expect(user).toBeNull()
    expect(h.warn).toHaveBeenCalledWith(
      'auth.get_user_failed',
      expect.objectContaining({ module: 'auth', error: 'Auth getUser timeout' }),
    )
  })

  it('falla cerrado (null) si getUser() lanza excepción', async () => {
    h.getUser.mockRejectedValue(new Error('network reset'))

    const user = await extractRealAuthUser()
    expect(user).toBeNull()
    expect(h.warn).toHaveBeenCalledWith(
      'auth.get_user_failed',
      expect.objectContaining({ module: 'auth', error: 'network reset' }),
    )
  })
})
