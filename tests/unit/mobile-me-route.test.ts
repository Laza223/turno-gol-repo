import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getAppPlayer: vi.fn() }))

vi.mock('@/lib/supabase/stateless', () => ({
  createStatelessClient: () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: 'auth-1', app_metadata: { is_player: true, player_id: 'p-1' } } },
        error: null,
      }),
    },
  }),
}))
vi.mock('@/modules/players/terms-gate', () => ({ needsTermsAcceptance: async () => true }))
vi.mock('@/modules/players/app-player.service', () => ({ getAppPlayer: mocks.getAppPlayer }))

import { GET } from '@/app/api/mobile/v1/me/route'

const req = () =>
  new NextRequest('https://turnogol.test/api/mobile/v1/me', {
    headers: { authorization: 'Bearer aaa.bbb.ccc' },
  })

beforeEach(() => vi.clearAllMocks())

describe('GET /api/mobile/v1/me', () => {
  it('devuelve el jugador de la sesión, aun sin términos', async () => {
    const player = {
      id: '5b0f4f1e-6f3a-4a39-9a55-2f1d3c4b5a69',
      email: 'ana@example.com',
      firstName: 'Ana',
      lastName: '',
      phone: null,
      termsAccepted: false,
    }
    mocks.getAppPlayer.mockResolvedValue(player)
    const res = await GET(req())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ data: { player } })
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(mocks.getAppPlayer).toHaveBeenCalledWith('p-1')
  })

  it('jugador no encontrado: 404', async () => {
    mocks.getAppPlayer.mockResolvedValue(null)
    const res = await GET(req())
    expect(res.status).toBe(404)
  })
})
