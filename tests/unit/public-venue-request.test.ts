import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createPublicVenueRequest, enforce } = vi.hoisted(() => ({
  createPublicVenueRequest: vi.fn(),
  enforce: vi.fn(),
}))

vi.mock('@/modules/venue-requests/venue-request.service', () => ({
  createPublicVenueRequest,
}))
vi.mock('@/shared/rate-limit', () => ({
  enforce,
  parseClientIp: () => '203.0.113.10',
}))
vi.mock('next/headers', () => ({
  headers: () => new Headers({ 'x-forwarded-for': '203.0.113.10' }),
}))

import { publicVenueRequestSchema } from '@/modules/venue-requests/venue-request.schema'
import { submitVenueRequestAction } from '@/app/para-jugadores/actions'

function fd(fields: Record<string, string>): FormData {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
  enforce.mockResolvedValue({ ok: true })
  createPublicVenueRequest.mockResolvedValue({ id: 'req-1' })
})

describe('publicVenueRequestSchema', () => {
  it('limpia espacios y @ del Instagram', () => {
    const parsed = publicVenueRequestSchema.safeParse({
      venueName: '  La Cantera F5  ',
      city: ' Rosario ',
      instagram: '  @@lacantera.f5 ',
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data).toEqual({
        venueName: 'La Cantera F5',
        city: 'Rosario',
        instagram: 'lacantera.f5',
      })
    }
  })

  it('acepta Instagram vacío como null', () => {
    const parsed = publicVenueRequestSchema.safeParse({
      venueName: 'El Potrero',
      city: 'Córdoba',
      instagram: '   ',
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data.instagram).toBeNull()
  })

  it('rechaza Instagram con caracteres inválidos', () => {
    const parsed = publicVenueRequestSchema.safeParse({
      venueName: 'El Potrero',
      city: 'Córdoba',
      instagram: 'https://instagram.com/mal',
    })
    expect(parsed.success).toBe(false)
  })
})

describe('submitVenueRequestAction', () => {
  it('guarda el pedido y devuelve sent con el nombre limpio', async () => {
    const res = await submitVenueRequestAction(
      { status: 'idle' },
      fd({ venueName: 'La Cantera F5', city: 'Rosario', instagram: '@lacanteraf5' }),
    )
    expect(res).toEqual({ status: 'sent', venueName: 'La Cantera F5' })
    expect(createPublicVenueRequest).toHaveBeenCalledWith({
      venueName: 'La Cantera F5',
      city: 'Rosario',
      instagram: 'lacanteraf5',
    })
  })

  it('devuelve error y conserva lo escrito si falta la localidad', async () => {
    const res = await submitVenueRequestAction(
      { status: 'idle' },
      fd({ venueName: 'La Cantera F5', city: '' }),
    )
    expect(res.status).toBe('error')
    if (res.status === 'error') {
      expect(res.values.venueName).toBe('La Cantera F5')
    }
    expect(createPublicVenueRequest).not.toHaveBeenCalled()
  })

  it('frena cuando se supera el rate limit por IP', async () => {
    enforce.mockResolvedValue({ ok: false })
    const res = await submitVenueRequestAction(
      { status: 'idle' },
      fd({ venueName: 'La Cantera F5', city: 'Rosario' }),
    )
    expect(res.status).toBe('error')
    expect(createPublicVenueRequest).not.toHaveBeenCalled()
  })
})
