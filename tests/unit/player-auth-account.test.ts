import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deletePlayerAuthAccount } from '@/modules/players/player-auth-account'

const admin = vi.hoisted(() => ({ getUserById: vi.fn(), deleteUser: vi.fn() }))
const captureException = vi.hoisted(() => vi.fn())

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ auth: { admin } }) }))
vi.mock('@/lib/sentry', () => ({ captureException }))

const found = (appMeta: Record<string, unknown>) => ({
  data: { user: { app_metadata: appMeta } },
  error: null,
})

describe('deletePlayerAuthAccount', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    admin.getUserById.mockResolvedValue(found({ is_player: true }))
    admin.deleteUser.mockResolvedValue({ error: null })
  })

  it('borra la cuenta de acceso del jugador', async () => {
    expect(await deletePlayerAuthAccount('auth-1')).toBe(true)
    expect(admin.deleteUser).toHaveBeenCalledWith('auth-1')
  })

  it.each([{ staff_user_id: 's' }, { tenant_id: 't' }, { is_system_admin: true }])(
    'no borra una cuenta con la que se entra a un panel: %o',
    async (claims) => {
      admin.getUserById.mockResolvedValue(found({ is_player: true, ...claims }))

      expect(await deletePlayerAuthAccount('auth-1')).toBe(true)
      expect(admin.deleteUser).not.toHaveBeenCalled()
      expect(captureException).toHaveBeenCalled()
    },
  )

  it('si ya no existe, está hecho', async () => {
    admin.getUserById.mockResolvedValue({ data: { user: null }, error: { status: 404 } })

    expect(await deletePlayerAuthAccount('auth-1')).toBe(true)
    expect(admin.deleteUser).not.toHaveBeenCalled()
  })

  it('si no se puede borrar, avisa y deja reintentar', async () => {
    admin.deleteUser.mockResolvedValue({ error: { status: 500 } })

    expect(await deletePlayerAuthAccount('auth-1')).toBe(false)
    expect(captureException).toHaveBeenCalled()
  })
})
