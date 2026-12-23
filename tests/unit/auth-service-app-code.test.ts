import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ signInWithOtp: vi.fn(), track: vi.fn(), capture: vi.fn() }))

vi.mock('@/shared/db/client', () => ({ getWorkerSql: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/supabase/stateless', () => ({
  createStatelessClient: () => ({ auth: { signInWithOtp: mocks.signInWithOtp } }),
}))
vi.mock('@/lib/sentry', () => ({ captureException: mocks.capture }))
vi.mock('@/shared/observability', () => ({ track: { auth: mocks.track } }))

import { sendPlayerAppCode } from '@/modules/auth/auth.service'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.signInWithOtp.mockResolvedValue({ error: null })
})

describe('sendPlayerAppCode', () => {
  it('pide el código con las opciones exactas', async () => {
    expect(await sendPlayerAppCode('ana@example.com')).toEqual({ ok: true })
    expect(mocks.signInWithOtp).toHaveBeenCalledWith({
      email: 'ana@example.com',
      options: {
        emailRedirectTo: 'turnogol://ingreso',
        shouldCreateUser: true,
        data: { is_player: true },
      },
    })
    expect(mocks.track).toHaveBeenCalledWith('magiclink.sent', { flow: 'app' })
  })

  it('el límite de envío por dirección cuenta como enviado', async () => {
    mocks.signInWithOtp.mockResolvedValue({
      error: {
        code: 'over_email_send_rate_limit',
        message: 'For security purposes, you can only request this after 42 seconds.',
      },
    })
    expect(await sendPlayerAppCode('ana@example.com')).toEqual({ ok: true })
    expect(mocks.track).not.toHaveBeenCalled()
  })

  it('sin cupo de mails en el proyecto: falla y avisa, no dice que lo mandó', async () => {
    mocks.signInWithOtp.mockResolvedValue({
      error: { code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' },
    })
    expect((await sendPlayerAppCode('ana@example.com')).ok).toBe(false)
    expect(mocks.capture).toHaveBeenCalledTimes(1)
  })

  it('cualquier otro error falla', async () => {
    mocks.signInWithOtp.mockResolvedValue({
      error: { code: 'unexpected_failure', message: 'smtp' },
    })
    expect(await sendPlayerAppCode('ana@example.com')).toEqual({ ok: false, error: 'smtp' })
    expect(mocks.track).not.toHaveBeenCalled()
  })
})
