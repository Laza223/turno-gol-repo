import { beforeEach, describe, expect, it, vi } from 'vitest'

// Guards del vendedor (diseño §3.4): flag `sellers` → claim de vendedor → fila activa
// con la misma cuenta de Auth. Y lo inverso: un vendedor no pasa el guard del super
// admin. La base, el flag y el límite de pedidos se mockean: acá se mide la lógica.

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
}))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractRealAuthUser: vi.fn() }))
vi.mock('@/modules/sellers/seller.flags', () => ({ isSellersEnabled: vi.fn() }))
vi.mock('@/modules/sellers/seller.service', () => ({ getSellerById: vi.fn() }))
vi.mock('@/shared/db/client', () => ({ withSystemAdminContext: vi.fn() }))
vi.mock('@/shared/rate-limit/apply', () => ({ enforce: vi.fn() }))

import { extractRealAuthUser } from '@/modules/auth/auth.middleware'
import { requireSystemAdmin, requireSystemAdminAction } from '@/modules/auth/system-admin.guards'
import { isSellersEnabled } from '@/modules/sellers/seller.flags'
import {
  requireSeller,
  requireSellerAction,
  sellerSalesActor,
} from '@/modules/sellers/seller.guards'
import { getSellerById } from '@/modules/sellers/seller.service'
import { withSystemAdminContext } from '@/shared/db/client'
import { enforce } from '@/shared/rate-limit/apply'

const SELLER_USER = {
  type: 'seller' as const,
  id: 'auth-seller-1',
  email: 'ana@vende.test',
  sellerId: 'seller-1',
  forcePasswordChange: false,
}

const ROW = {
  id: 'seller-1',
  email: 'ana@vende.test',
  firstName: 'Ana',
  lastName: 'Test',
  status: 'active' as const,
  authUserId: 'auth-seller-1',
  staffUserId: 'staff-sintetico-1',
}

const ENFORCE_OK = { ok: true, limit: 60, remaining: 59, reset: 0, unavailable: false }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(isSellersEnabled).mockResolvedValue(true)
  vi.mocked(extractRealAuthUser).mockResolvedValue(SELLER_USER)
  vi.mocked(getSellerById).mockResolvedValue(ROW)
  vi.mocked(enforce).mockResolvedValue(ENFORCE_OK)
})

describe('requireSeller (páginas de /vendedor)', () => {
  it('vendedor activo con el flag prendido: pasa, con su fila releída', async () => {
    await expect(requireSeller()).resolves.toEqual({ user: SELLER_USER, seller: ROW })
    expect(getSellerById).toHaveBeenCalledWith('seller-1')
  })

  it('flag apagado: afuera, sin leer la sesión ni la base', async () => {
    vi.mocked(isSellersEnabled).mockResolvedValue(false)
    await expect(requireSeller()).rejects.toThrow('REDIRECT:/login')
    expect(getSellerById).not.toHaveBeenCalled()
  })

  it.each([
    ['sin sesión', null],
    [
      'un dueño de complejo',
      { type: 'staff', id: 'a', email: 'x', staffUserId: 's', tenantId: 't', role: 'admin' },
    ],
    ['un super admin', { type: 'system_admin', id: 'a', email: 'x', systemAdminId: 'sa' }],
    ['un jugador', { type: 'player', id: 'a', email: 'x', playerId: 'p' }],
  ])('%s no entra', async (_label, user) => {
    vi.mocked(extractRealAuthUser).mockResolvedValue(user as never)
    await expect(requireSeller()).rejects.toThrow('REDIRECT:/login')
  })

  it('vendedor desactivado: afuera aunque el JWT siga vigente', async () => {
    vi.mocked(getSellerById).mockResolvedValue({ ...ROW, status: 'inactive' })
    await expect(requireSeller()).rejects.toThrow('REDIRECT:/login')
  })

  it('fila inexistente: afuera', async () => {
    vi.mocked(getSellerById).mockResolvedValue(null)
    await expect(requireSeller()).rejects.toThrow('REDIRECT:/login')
  })

  it('el seller_id del JWT apunta a la fila de OTRA cuenta de Auth: afuera', async () => {
    vi.mocked(getSellerById).mockResolvedValue({ ...ROW, authUserId: 'otra-cuenta' })
    await expect(requireSeller()).rejects.toThrow('REDIRECT:/login')
  })

  it('con la contraseña temporal del alta: primero la cambia', async () => {
    vi.mocked(extractRealAuthUser).mockResolvedValue({ ...SELLER_USER, forcePasswordChange: true })
    await expect(requireSeller()).rejects.toThrow('REDIRECT:/reset-password')
  })
})

describe('requireSellerAction (Server Actions de /vendedor)', () => {
  it('pasa y aplica el límite de pedidos por mail', async () => {
    const auth = await requireSellerAction()
    expect(auth.ok).toBe(true)
    expect(enforce).toHaveBeenCalledWith('sellerAction', 'ana@vende.test')
  })

  it('rechaza sin redirect cuando falla cualquier chequeo', async () => {
    vi.mocked(getSellerById).mockResolvedValue({ ...ROW, status: 'inactive' })
    await expect(requireSellerAction()).resolves.toEqual({ ok: false, error: 'No autorizado.' })
    expect(enforce).not.toHaveBeenCalled()
  })

  it('con la contraseña temporal todavía no puede operar', async () => {
    vi.mocked(extractRealAuthUser).mockResolvedValue({ ...SELLER_USER, forcePasswordChange: true })
    await expect(requireSellerAction()).resolves.toEqual({ ok: false, error: 'No autorizado.' })
  })

  it('límite de pedidos agotado', async () => {
    vi.mocked(enforce).mockResolvedValue({ ...ENFORCE_OK, ok: false })
    const auth = await requireSellerAction()
    expect(auth.ok).toBe(false)
  })

  it('el actor de la carga es el vendedor con su staff sintético', async () => {
    const auth = await requireSellerAction()
    if (!auth.ok) throw new Error('debía pasar')
    expect(sellerSalesActor(auth)).toEqual({
      kind: 'seller',
      sellerId: 'seller-1',
      staffUserId: 'staff-sintetico-1',
    })
  })
})

describe('un vendedor no entra a /super-admin', () => {
  it('requireSystemAdmin lo rebota a /login sin tocar la base', async () => {
    await expect(requireSystemAdmin()).rejects.toThrow('REDIRECT:/login')
    expect(withSystemAdminContext).not.toHaveBeenCalled()
  })

  it('requireSystemAdminAction lo rechaza', async () => {
    await expect(requireSystemAdminAction()).resolves.toEqual({
      ok: false,
      error: 'No autorizado.',
    })
  })
})
