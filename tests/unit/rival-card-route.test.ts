import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Las rutas de la tarjeta: lista vacía → 404; sin sesión → 401; términos sin aceptar → 403; tope →
// 429; sin resultado → 404; 200 con PNG privado (nunca en una caché compartida) en los dos modos.
// El dibujo real lo prueba `rival-result-card-render.test.ts`; acá se mockea.

vi.mock('@/modules/rival/rival.flags', () => ({ isMatchdayEnabled: vi.fn() }))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: vi.fn() }))
vi.mock('@/modules/players/terms-gate', () => ({ needsTermsAcceptance: vi.fn() }))
vi.mock('@/shared/rate-limit/route-guard', () => ({ guard: vi.fn() }))
vi.mock('@/modules/rival/matchday.service', () => ({
  getMatchdayPublic: vi.fn(),
  getMatchdayResult: vi.fn(),
  getMatchdayRoster: vi.fn(),
}))
vi.mock('@/lib/rival-result-image/render', () => ({ renderResultCardPng: vi.fn() }))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }))

import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { needsTermsAcceptance } from '@/modules/players/terms-gate'
import { guard } from '@/shared/rate-limit/route-guard'
import {
  getMatchdayPublic,
  getMatchdayResult,
  getMatchdayRoster,
} from '@/modules/rival/matchday.service'
import { renderResultCardPng } from '@/lib/rival-result-image/render'
import { captureException } from '@/lib/sentry'
import { GET as soloGET } from '@/app/api/player/rival/tarjeta/[code]/solo/route'
import { GET as destacadosGET } from '@/app/api/player/rival/tarjeta/[code]/destacados/route'
import type { ResultCardModel } from '@/lib/rival-result-image/model'
import { RivalError } from '@/modules/rival/rival.errors'

const CODE = 'ABCDEFGHJKMN'
const PLAYER = { type: 'player', playerId: 'p1', email: 'j@test.local' }
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer

const MATCHDAY = {
  tenantName: 'Complejo Norte',
  courtName: 'Cancha 2',
  format: 5,
  startsAt: new Date('2026-12-16T00:00:00Z'),
}
const RESULT = {
  whiteScore: 2,
  bibScore: 1,
  split: true,
  ownGoalsWhite: 0,
  ownGoalsBib: 0,
  figuraEntryId: 'w1',
  verified: true,
  firstSavedAt: new Date(),
  correctable: false,
  white: ['w1'],
  bib: ['b1'],
  goals: { w1: 2, b1: 1 },
}
const ROSTER = [
  { entryId: 'w1', origin: 'self', claimed: false, displayName: 'Nico', status: 'starter' },
  { entryId: 'b1', origin: 'guest', claimed: false, displayName: 'Carlos', status: 'starter' },
]

const call = (get: typeof soloGET, code = CODE) =>
  get(new NextRequest(`http://localhost/api/player/rival/tarjeta/${code}/x`), {
    params: Promise.resolve({ code }),
  })

const drawn = (): ResultCardModel => vi.mocked(renderResultCardPng).mock.calls[0]![0]

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(isMatchdayEnabled).mockResolvedValue(true)
  vi.mocked(extractAuthUser).mockResolvedValue(PLAYER as never)
  // Términos aceptados: si no, el 403 tapa todo lo demás.
  vi.mocked(needsTermsAcceptance).mockResolvedValue(false)
  vi.mocked(guard).mockResolvedValue(null)
  vi.mocked(getMatchdayPublic).mockResolvedValue(MATCHDAY as never)
  vi.mocked(getMatchdayResult).mockResolvedValue(RESULT as never)
  vi.mocked(getMatchdayRoster).mockResolvedValue(ROSTER as never)
  vi.mocked(renderResultCardPng).mockResolvedValue(PNG)
})

describe.each([
  ['solo', soloGET],
  ['destacados', destacadosGET],
] as const)('/api/player/rival/tarjeta/[code]/%s', (mode, GET) => {
  it('200: PNG privado, sin caché compartida', async () => {
    const res = await call(GET)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(res.headers.get('vary')).toBe('Cookie')
    expect(vi.mocked(guard)).toHaveBeenCalledWith('rivalCard', 'p1')
    expect(getMatchdayResult).toHaveBeenCalledWith('p1', CODE)
  })

  it('lista vacía (modelo apagado): 404 sin leer nada', async () => {
    vi.mocked(isMatchdayEnabled).mockResolvedValue(false)
    expect((await call(GET)).status).toBe(404)
    expect(getMatchdayResult).not.toHaveBeenCalled()
  })

  it('código que no es del modelo nuevo: 404', async () => {
    expect((await call(GET, 'ABC')).status).toBe(404)
    expect(extractAuthUser).not.toHaveBeenCalled()
  })

  it('sin sesión: 401 (las reglas: link Y cuenta); staff: 401', async () => {
    vi.mocked(extractAuthUser).mockResolvedValue(null)
    const res = await call(GET)
    expect(res.status).toBe(401)
    // Los rechazos tampoco van a una caché compartida.
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(res.headers.get('vary')).toBe('Cookie')
    vi.mocked(extractAuthUser).mockResolvedValue({ type: 'staff' } as never)
    expect((await call(GET)).status).toBe(401)
    expect(getMatchdayResult).not.toHaveBeenCalled()
  })

  it('términos sin aceptar: 403', async () => {
    vi.mocked(needsTermsAcceptance).mockResolvedValue(true)
    expect((await call(GET)).status).toBe(403)
    expect(renderResultCardPng).not.toHaveBeenCalled()
  })

  it('tope: devuelve el 429 del guard', async () => {
    vi.mocked(guard).mockResolvedValue(new Response(null, { status: 429 }) as never)
    expect((await call(GET)).status).toBe(429)
    expect(renderResultCardPng).not.toHaveBeenCalled()
  })

  it('sin resultado o partido no visible: 404', async () => {
    vi.mocked(getMatchdayResult).mockResolvedValue(null)
    expect((await call(GET)).status).toBe(404)
    vi.mocked(getMatchdayResult).mockResolvedValue(RESULT as never)
    vi.mocked(getMatchdayPublic).mockResolvedValue(null)
    expect((await call(GET)).status).toBe(404)
  })

  it('código bien formado sin partido (purgado o inventado): 404, sin Sentry', async () => {
    vi.mocked(getMatchdayResult).mockRejectedValue(new RivalError('rival_not_found'))
    expect((await call(GET)).status).toBe(404)
    expect(captureException).not.toHaveBeenCalled()
  })

  it('si el dibujo falla: 500 y a Sentry', async () => {
    vi.mocked(renderResultCardPng).mockRejectedValue(new Error('satori'))
    expect((await call(GET)).status).toBe(500)
    expect(captureException).toHaveBeenCalled()
  })

  it(`dibuja el modo "${mode}"`, async () => {
    await call(GET)
    const model = drawn()
    if (mode === 'solo') {
      expect(model.highlights).toBeNull()
      expect(getMatchdayRoster).not.toHaveBeenCalled()
    } else {
      expect(model.highlights).toMatchObject({
        whiteScorers: ['Nico 2'],
        bibScorers: ['Invitado 1'],
        figura: 'Nico',
      })
      expect(JSON.stringify(model)).not.toContain('Carlos')
    }
  })
})
