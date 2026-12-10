import { describe, expect, it } from 'vitest'
import { buildDirectionsHref } from '@/lib/booking/directions'

const BASE = 'https://www.google.com/maps/dir/?api=1&destination='

describe('buildDirectionsHref ("Cómo llegar")', () => {
  it('punto marcado por el dueño: va al punto', () => {
    expect(
      buildDirectionsHref({
        address: 'Mitre 800',
        city: 'Luján',
        latitude: -34.5701,
        longitude: -59.1049,
      }),
    ).toBe(`${BASE}-34.5701,-59.1049`)
  })

  it('punto aproximado (centro del pueblo): va a la dirección escrita, no a la plaza', () => {
    const href = buildDirectionsHref({
      address: 'Ruta 5 km 12',
      city: 'Luján',
      province: 'Buenos Aires',
      latitude: -34.57,
      longitude: -59.1,
      locationIsApproximate: true,
    })
    expect(href).toBe(
      `${BASE}${encodeURIComponent('Ruta 5 km 12, Luján, Buenos Aires, Argentina')}`,
    )
  })

  it('sin punto: va a la dirección escrita', () => {
    expect(
      buildDirectionsHref({ address: 'Mitre 800', city: 'Luján', latitude: null, longitude: null }),
    ).toBe(`${BASE}${encodeURIComponent('Mitre 800, Luján, Argentina')}`)
  })

  it('aproximado sin dirección escrita: el punto es lo único que hay', () => {
    expect(
      buildDirectionsHref({
        address: ' ',
        city: 'Luján',
        latitude: -34.57,
        longitude: -59.1,
        locationIsApproximate: true,
      }),
    ).toBe(`${BASE}-34.57,-59.1`)
  })

  it('sin punto ni dirección: no hay link', () => {
    expect(
      buildDirectionsHref({ address: '', city: 'Luján', latitude: null, longitude: null }),
    ).toBe(null)
  })
})
