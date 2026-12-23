import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ accept: vi.fn(), getAppPlayer: vi.fn() }))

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
vi.mock('@/modules/players/terms-gate', () => ({ needsTermsAcceptance: async () => true }))
vi.mock('@/modules/players/player.service', () => ({ acceptPlayerTerms: mocks.accept }))
vi.mock('@/modules/players/app-player.service', () => ({ getAppPlayer: mocks.getAppPlayer }))

import { POST } from '@/app/api/mobile/v1/terms/route'
import { CURRENT_TERMS_VERSION } from '@/shared/terms'

const req = (body: string) =>
  new NextRequest('https://turnogol.test/api/mobile/v1/terms', {
    method: 'POST',
    headers: { authorization: 'Bearer aaa.bbb.ccc' },
    body,
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.accept.mockResolvedValue(true)
  mocks.getAppPlayer.mockResolvedValue({
    id: '5b0f4f1e-6f3a-4a39-9a55-2f1d3c4b5a69',
    email: 'ana@example.com',
    firstName: 'Ana',
    lastName: '',
    phone: null,
    termsAccepted: true,
  })
})

describe('POST /api/mobile/v1/terms', () => {
  it('acepta para el jugador de la sesión e ignora un playerId en el cuerpo', async () => {
    const res = await POST(req(JSON.stringify({ accepted: true, playerId: 'p-ajeno' })))
    expect(res.status).toBe(200)
    expect(mocks.accept).toHaveBeenCalledWith('p-mio', CURRENT_TERMS_VERSION)
    expect(mocks.getAppPlayer).toHaveBeenCalledWith('p-mio')
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    const json = (await res.json()) as { data: { player: { termsAccepted: boolean } } }
    expect(json.data.player.termsAccepted).toBe(true)
  })

  it.each(['no json', '{}', '{"accepted":false}', '{"accepted":"true"}'])(
    'cuerpo inválido %s: 400 sin aceptar',
    async (body) => {
      const res = await POST(req(body))
      expect(res.status).toBe(400)
      expect(mocks.accept).not.toHaveBeenCalled()
    },
  )

  it('jugador no encontrado: 404', async () => {
    mocks.getAppPlayer.mockResolvedValue(null)
    const res = await POST(req('{"accepted":true}'))
    expect(res.status).toBe(404)
  })
})
