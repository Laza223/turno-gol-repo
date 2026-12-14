import type * as ReactModule from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Caminos de entrada de un vendedor (diseño §3.2). Un vendedor no es staff: ningún
// camino lo puede provisionar como staff de un complejo ni mandarlo a /onboarding,
// donde podría crear un complejo real como dueño. Y nunca se reclasifica como jugador.

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactModule>()
  return { ...actual, cache: actual.cache ?? (<T>(fn: T): T => fn) }
})
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hasStaffOrAdminClaims, isPlayerAccount } from '@/modules/auth/account-kind'
import { extractAuthUser, extractRealAuthUser } from '@/modules/auth/auth.middleware'
import { provisionAndRouteStaff } from '@/modules/auth/auth.service'
import { resolveStaffPanelPath } from '@/modules/auth/staff-panel-path'

const SELLER_META = { is_seller: true, seller_id: 'seller-1' }

beforeEach(() => {
  vi.clearAllMocks()
})

function session(appMetadata: Record<string, unknown>, userMetadata: Record<string, unknown> = {}) {
  vi.mocked(createClient).mockResolvedValue({
    auth: {
      getUser: async () => ({
        data: {
          user: {
            id: 'auth-1',
            email: 'ana@vende.test',
            app_metadata: appMetadata,
            user_metadata: userMetadata,
          },
        },
        error: null,
      }),
    },
  } as never)
}

describe('identidad', () => {
  it('los claims de vendedor dan type seller, nunca staff', async () => {
    session(SELLER_META)
    expect(await extractRealAuthUser()).toEqual({
      type: 'seller',
      id: 'auth-1',
      email: 'ana@vende.test',
      sellerId: 'seller-1',
      forcePasswordChange: false,
    })
  })

  it('la identidad efectiva (impersonación) no lo convierte en staff', async () => {
    session(SELLER_META)
    expect(await extractAuthUser()).toMatchObject({ type: 'seller' })
  })

  it('con is_player en user_metadata (que edita el propio usuario) sigue siendo vendedor', async () => {
    session(SELLER_META, { is_player: true })
    expect(await extractRealAuthUser()).toMatchObject({ type: 'seller' })
    expect(isPlayerAccount({ app_metadata: SELLER_META, user_metadata: { is_player: true } })).toBe(
      false,
    )
  })

  it('cuenta como claims que bloquean el ingreso como jugador (account_conflict)', () => {
    expect(hasStaffOrAdminClaims({ is_seller: true })).toBe(true)
    expect(hasStaffOrAdminClaims({})).toBe(false)
  })

  it('el botón "ir a mi panel" lo lleva a /vendedor', () => {
    expect(
      resolveStaffPanelPath({
        type: 'seller',
        id: 'a',
        email: 'x',
        sellerId: 's',
        forcePasswordChange: false,
      }),
    ).toBe('/vendedor')
  })
})

describe('provisionAndRouteStaff (login, callback, Google con intención de dueño)', () => {
  it('a un vendedor lo manda a /vendedor sin tocar la base ni sus claims', async () => {
    const res = await provisionAndRouteStaff({
      id: 'auth-1',
      email: 'ana@vende.test',
      app_metadata: SELLER_META,
      user_metadata: {},
    } as never)
    expect(res).toEqual({ path: '/vendedor' })
    expect(createAdminClient).not.toHaveBeenCalled()
    expect(createClient).not.toHaveBeenCalled()
  })
})
