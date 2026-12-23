import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ guard: vi.fn(), send: vi.fn(), capture: vi.fn() }))

vi.mock('@/shared/rate-limit/route-guard', () => ({ guard: mocks.guard }))
vi.mock('@/modules/auth/auth.service', () => ({ sendPlayerAppCode: mocks.send }))
vi.mock('@/lib/sentry', () => ({ captureException: mocks.capture }))

import { POST } from '@/app/api/mobile/v1/auth/code/route'

function req(body: string, contentType = 'application/json'): NextRequest {
  return new NextRequest('https://turnogol.test/api/mobile/v1/auth/code', {
    method: 'POST',
    headers: { 'x-forwarded-for': '203.0.113.7', 'content-type': contentType },
    body,
  })
}

const throttled = () => NextResponse.json({ error: { code: 'RATE_LIMITED' } }, { status: 429 })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.guard.mockResolvedValue(null)
  mocks.send.mockResolvedValue({ ok: true })
})

describe('POST /api/mobile/v1/auth/code', () => {
  it('manda el código al mail normalizado y aplica los dos límites', async () => {
    const res = await POST(req(JSON.stringify({ email: '  Ana@Example.com ' })))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ data: { sent: true } })
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(mocks.send).toHaveBeenCalledWith('ana@example.com')
    expect(mocks.guard.mock.calls).toEqual([
      ['mobileAuthCode', '203.0.113.7'],
      ['authMagicLink', 'ana@example.com'],
    ])
  })

  it('responde igual para cualquier mail: no mira si la cuenta existe', async () => {
    const a = await POST(req(JSON.stringify({ email: 'jugador@example.com' })))
    const b = await POST(req(JSON.stringify({ email: 'complejo@example.com' })))
    expect([a.status, await a.text()]).toEqual([b.status, await b.text()])
  })

  it('límite por IP: 429 antes de leer el cuerpo', async () => {
    mocks.guard.mockResolvedValueOnce(throttled())
    const request = req('esto no es json')
    const res = await POST(request)
    expect(res.status).toBe(429)
    expect(request.bodyUsed).toBe(false)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('límite por mail: 429 y no manda nada', async () => {
    mocks.guard.mockResolvedValueOnce(null).mockResolvedValueOnce(throttled())
    const res = await POST(req(JSON.stringify({ email: 'ana@example.com' })))
    expect(res.status).toBe(429)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('un POST de text/plain (el que otro sitio puede mandar sin CORS): 400 y no manda nada', async () => {
    const res = await POST(req(JSON.stringify({ email: 'ana@example.com' }), 'text/plain'))
    expect(res.status).toBe(400)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it.each(['no json', '{}', '{"email":"sin-arroba"}', 'null'])(
    'cuerpo inválido %s: 400',
    async (body) => {
      const res = await POST(req(body))
      expect(res.status).toBe(400)
      expect(mocks.send).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['el envío falla', () => mocks.send.mockResolvedValue({ ok: false, error: 'smtp caído' })],
    ['el servicio explota', () => mocks.send.mockRejectedValue(new Error('smtp caído'))],
  ])('%s: 503 CODE_NOT_SENT sin filtrar el motivo', async (_name, arrange) => {
    arrange()
    const res = await POST(req(JSON.stringify({ email: 'ana@example.com' })))
    expect(res.status).toBe(503)
    const text = await res.text()
    expect(text).toContain('CODE_NOT_SENT')
    expect(text).toContain('No pudimos enviarte el código. Probá de nuevo.')
    expect(text).not.toContain('smtp')
  })
})
