import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/modules/leads/lead-inquiry.service', () => ({
  upsertLeadInquiry: vi.fn(async () => undefined),
}))

vi.mock('@/lib/sentry', () => ({
  captureException: vi.fn(),
}))

import { POST } from '@/app/api/public/leads/route'
import { upsertLeadInquiry } from '@/modules/leads/lead-inquiry.service'

const mockUpsert = vi.mocked(upsertLeadInquiry)

function makeReq(body: string, headers?: Record<string, string>): NextRequest {
  return new NextRequest('https://turnogol.app/api/public/leads', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('POST /api/public/leads', () => {
  const token = 'a'.repeat(48)

  it('bloquea mutaciones cross-site por Fetch Metadata', async () => {
    const res = await POST(
      makeReq(JSON.stringify({ sessionToken: token, courts: '2' }), {
        'sec-fetch-site': 'cross-site',
      }),
    )
    expect(res.status).toBe(403)
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('rechaza JSON roto o payload sin señal útil con 400', async () => {
    expect((await POST(makeReq('{roto'))).status).toBe(400)
    expect((await POST(makeReq(JSON.stringify({ sessionToken: token })))).status).toBe(400)
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('guarda un borrador válido y devuelve 200 sin cacheo', async () => {
    const res = await POST(
      makeReq(
        JSON.stringify({
          sessionToken: token,
          courts: '3',
          currentSystem: 'cuaderno',
          complexName: '  La Esquina, Pilar  ',
          origin: 'ig',
          entrySource: 'hero',
          whatsappClicked: true,
        }),
        { 'sec-fetch-site': 'same-origin' },
      ),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(mockUpsert).toHaveBeenCalledWith({
      sessionToken: token,
      courts: '3',
      currentSystem: 'cuaderno',
      complexName: 'La Esquina, Pilar',
      origin: 'ig',
      entrySource: 'hero',
      whatsappClicked: true,
    })
  })
})
