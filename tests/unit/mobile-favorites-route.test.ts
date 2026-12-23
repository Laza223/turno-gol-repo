import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as SearchService from '@/modules/tenants/search.service'
import { publicTenantCard } from '@/test/fixtures/tenant'

const ID = '5b0f4f1e-6f3a-4a39-9a55-2f1d3c4b5a69'
const HIDDEN = '7c1f4f1e-6f3a-4a39-9a55-2f1d3c4b5a70'

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  search: vi.fn(),
  terms: vi.fn(),
  db: vi.fn(),
  // Base falsa: los favoritos guardados y si el complejo existe.
  saved: new Set<string>(),
  state: { tenantExists: true, pending: '' },
}))

vi.mock('@/lib/supabase/stateless', () => ({
  createStatelessClient: () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: 'auth-1', app_metadata: { is_player: true, player_id: 'p-mio' } } },
        error: null,
      }),
    },
  }),
}))
vi.mock('@/modules/players/terms-gate', () => ({ needsTermsAcceptance: mocks.terms }))
vi.mock('@/shared/rate-limit/route-guard', () => ({ guard: mocks.guard }))
vi.mock('@/modules/tenants/search.service', async (importOriginal) => ({
  ...(await importOriginal<typeof SearchService>()),
  searchPublicTenants: mocks.search,
}))
vi.mock('@/shared/db/client', () => {
  const rows = () => [...mocks.saved].map((tenantId) => ({ tenantId }))
  const tx = {
    select: () => ({
      from: () => ({
        // Existencia del complejo (PUT).
        where: () => ({
          limit: async () => (mocks.state.tenantExists ? [{ id: mocks.state.pending }] : []),
        }),
        // Listado de favoritos.
        innerJoin: () => ({ where: () => ({ orderBy: async () => rows() }) }),
      }),
    }),
    insert: () => ({
      values: (v: { tenantId: string }) => ({
        onConflictDoNothing: async () => void mocks.saved.add(v.tenantId),
      }),
    }),
    delete: () => ({ where: async () => void mocks.saved.delete(mocks.state.pending) }),
  }
  return {
    getDb: () => ({}),
    withPlayerContext: async (playerId: string, fn: (t: typeof tx) => unknown) => {
      mocks.db(playerId)
      return fn(tx)
    },
  }
})

import { GET } from '@/app/api/mobile/v1/favorites/route'
import { DELETE, PUT } from '@/app/api/mobile/v1/favorites/[complexId]/route'
import { favoriteResponseSchema, favoritesResponseSchema } from '@/shared/mobile-api/bookings'

const NO_STORE = 'private, no-store'
const req = (method: string, path = '') =>
  new NextRequest(`https://turnogol.test/api/mobile/v1/favorites${path}`, {
    method,
    headers: { authorization: 'Bearer aaa.bbb.ccc' },
  })
const write = (handler: typeof PUT, method: string, id = ID) => {
  mocks.state.pending = id
  return handler(req(method, `/${id}`), { params: Promise.resolve({ complexId: id }) })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.saved.clear()
  mocks.state.tenantExists = true
  mocks.guard.mockResolvedValue(null)
  mocks.terms.mockResolvedValue(false)
})

describe('GET favorites', () => {
  it('lista solo los que siguen publicados, sin montos si los ocultan', async () => {
    mocks.saved.add(ID).add(HIDDEN)
    mocks.search.mockResolvedValue({
      results: [publicTenantCard({ id: ID, slug: 'a', name: 'A', fromPriceCents: null })],
      total: 1,
    })
    const res = await GET(req('GET'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(NO_STORE)
    expect(mocks.db).toHaveBeenCalledWith('p-mio')
    const { favorites } = favoritesResponseSchema.parse(await res.json()).data
    expect(favorites.map((f) => f.complexId)).toEqual([ID])
    expect(favorites[0]!.fromPriceCents).toBeNull()
  })
})

describe('PUT y DELETE favorites/[complexId]', () => {
  it('repetir PUT no duplica ni falla; repetir DELETE tampoco', async () => {
    for (let i = 0; i < 2; i++) {
      const res = await write(PUT, 'PUT')
      expect(res.status).toBe(200)
      expect(res.headers.get('Cache-Control')).toBe(NO_STORE)
      expect(favoriteResponseSchema.parse(await res.json()).data).toEqual({
        complexId: ID,
        favorite: true,
      })
    }
    expect([...mocks.saved]).toEqual([ID])
    for (let i = 0; i < 2; i++) {
      const res = await write(DELETE, 'DELETE')
      expect(res.status).toBe(200)
      expect(favoriteResponseSchema.parse(await res.json()).data.favorite).toBe(false)
    }
    expect(mocks.saved.size).toBe(0)
  })

  it('complejo inexistente: 404 en PUT y 200 en DELETE', async () => {
    mocks.state.tenantExists = false
    expect((await write(PUT, 'PUT')).status).toBe(404)
    expect((await write(DELETE, 'DELETE')).status).toBe(200)
    expect(mocks.saved.size).toBe(0)
  })

  it('id inválido: 400 sin tocar la base', async () => {
    const res = await write(PUT, 'PUT', 'no-es-un-id')
    expect(res.status).toBe(400)
    expect(res.headers.get('Cache-Control')).toBe(NO_STORE)
    expect(mocks.db).not.toHaveBeenCalled()
  })

  it('sin términos aceptados: 403', async () => {
    mocks.terms.mockResolvedValue(true)
    expect((await write(PUT, 'PUT')).status).toBe(403)
    expect(mocks.db).not.toHaveBeenCalled()
  })
})

describe('límite de las rutas de favoritos', () => {
  it.each([
    ['GET', () => GET(req('GET'))],
    ['PUT', () => write(PUT, 'PUT')],
    ['DELETE', () => write(DELETE, 'DELETE')],
  ])('%s: 429 sin tocar la base', async (_n, call) => {
    mocks.guard.mockResolvedValue(new Response('{}', { status: 429 }))
    const res = await call()
    expect(res.status).toBe(429)
    expect(res.headers.get('Cache-Control')).toBe(NO_STORE)
    expect(mocks.db).not.toHaveBeenCalled()
  })
})
