import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  create: vi.fn(),
  read: vi.fn(),
  capture: vi.fn(),
}))

vi.mock('@/shared/rate-limit/route-guard', () => ({ guard: mocks.guard }))
vi.mock('@/lib/sentry', () => ({ captureException: mocks.capture }))
vi.mock('@/server/integrations/setter', async (original) => ({
  ...(await original<typeof Setter>()),
  createSetterDraft: mocks.create,
  readSetterComplex: mocks.read,
}))

import { POST } from '@/app/api/integrations/setter/complejos/route'
import type * as Setter from '@/server/integrations/setter'
import { GET } from '@/app/api/integrations/setter/complejos/[reference]/route'

const SECRET = 'un-secreto-de-prueba-bien-largo-0123456789'
const URL = 'https://turnogol.test/api/integrations/setter/complejos'
const BODY = {
  reference: 'charla-0001',
  name: 'Complejo de Prueba',
  address: 'Calle 1 123',
  city: 'Rosario',
  province: 'Santa Fe',
  owner_email: 'dueno@example.com',
  open_hour: 17,
  close_hour: 0,
  courts: [{ format: 5, count: 2, day_price: 4_000_000 }],
  booking_intake: 'whatsapp',
  has_fixed_teams: true,
  canteen_enabled: false,
}

const post = (body: unknown, authorization = `Bearer ${SECRET}`) =>
  POST(
    new NextRequest(URL, {
      method: 'POST',
      headers: { authorization },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
const get = (reference: string, authorization = `Bearer ${SECRET}`) =>
  GET(new NextRequest(`${URL}/${reference}`, { headers: { authorization } }), {
    params: Promise.resolve({ reference }),
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('SETTER_API_SECRET', SECRET)
  mocks.guard.mockResolvedValue(null)
  mocks.create.mockResolvedValue({ ok: true, id: 'x', link: 'https://l', expiresAt: '2027' })
})

describe('puerta del setter: quién entra', () => {
  it.each(['', 'Bearer ', 'Bearer otro', SECRET, `Bearer ${SECRET}x`])(
    'rechaza "%s" sin gastar el tope ni tocar nada',
    async (authorization) => {
      expect((await post(BODY, authorization)).status).toBe(401)
      expect((await get('charla-0001', authorization)).status).toBe(401)
      expect(mocks.guard).not.toHaveBeenCalled()
      expect(mocks.create).not.toHaveBeenCalled()
      expect(mocks.read).not.toHaveBeenCalled()
    },
  )

  it('sin secreto configurado no entra nadie', async () => {
    vi.stubEnv('SETTER_API_SECRET', '')
    expect((await post(BODY, 'Bearer ')).status).toBe(401)
    expect((await post(BODY, 'Bearer undefined')).status).toBe(401)
  })

  it('pasado el tope responde 429 y no crea', async () => {
    mocks.guard.mockResolvedValue(NextResponse.json({}, { status: 429 }))
    expect((await post(BODY)).status).toBe(429)
    expect(mocks.create).not.toHaveBeenCalled()
  })
})

describe('puerta del setter: respuestas', () => {
  it('devuelve el link y no deja que se guarde en ningún caché', async () => {
    const res = await post(BODY)
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({ id: 'x', link: 'https://l', expires_at: '2027' })
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerEmail: 'dueno@example.com',
        setup: expect.objectContaining({
          schedule: { openHour: 17, closeHour: 0 },
          formats: [expect.objectContaining({ format: 5, count: 2, dayPrice: 4_000_000 })],
        }),
      }),
    )
  })

  it('sin precio ni horario pasa, y no viaja ningún valor de relleno', async () => {
    const { open_hour: _open, close_hour: _close, ...rest } = BODY
    expect((await post({ ...rest, courts: [{ format: 5, count: 2 }] })).status).toBe(200)
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ setup: { formats: [{ format: 5, count: 2 }] } }),
    )
  })

  it('media hora de apertura, o precio de noche sin lo demás, es 400', async () => {
    const { close_hour: _close, ...sinCierre } = BODY
    expect((await post(sinCierre)).status).toBe(400)
    const noche = { format: 5, count: 2, night_price: 4_800_000 }
    expect((await post({ ...BODY, courts: [noche] })).status).toBe(400)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('un cuerpo que no es JSON o sin canchas es 400', async () => {
    expect((await post('{')).status).toBe(400)
    expect((await post({ ...BODY, courts: [] })).status).toBe(400)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it.each([
    ['rejected', 422],
    ['closed', 409],
    ['unavailable', 503],
  ])('%s es %i, con el motivo', async (reason, status) => {
    mocks.create.mockResolvedValue({ ok: false, reason, message: 'el motivo' })
    const res = await post(BODY)
    expect(res.status).toBe(status)
    expect((await res.json()).error.message).toBe('el motivo')
  })

  it('un error inesperado va a Sentry y no se filtra', async () => {
    mocks.create.mockRejectedValue(new Error('detalle interno'))
    const res = await post(BODY)
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('detalle interno')
    expect(mocks.capture).toHaveBeenCalledOnce()
  })

  it('el estado sale en snake_case', async () => {
    mocks.read.mockResolvedValue({
      status: 'claimed',
      emailVerified: true,
      fixedTeams: 3,
      onlineBookings: 1,
      missing: ['prices'],
    })
    expect(await (await get('charla-0001')).json()).toEqual({
      status: 'claimed',
      email_verified: true,
      fixed_teams: 3,
      online_bookings: 1,
      missing: ['prices'],
    })
  })

  it('un complejo que no armó el setter no existe', async () => {
    mocks.read.mockResolvedValue(null)
    expect((await get('charla-0001')).status).toBe(404)
    expect((await get('corta')).status).toBe(404)
  })
})
