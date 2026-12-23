import { describe, expect, it } from 'vitest'
import { POLICIES } from '@/shared/rate-limit/policies'

describe('rate-limit policies (docs/tecnico/testing-y-ci.md)', () => {
  it('matches docs/tecnico/testing-y-ci.md exactly', () => {
    expect(POLICIES.authMagicLink).toEqual({
      limit: 5,
      window: '60 s',
      keyBy: 'email',
      failMode: 'closed',
    })
    expect(POLICIES.authVerify).toEqual({
      limit: 10,
      window: '60 s',
      keyBy: 'ip',
      failMode: 'closed',
    })
    expect(POLICIES.publicAvailability).toEqual({
      limit: 30,
      window: '60 s',
      keyBy: 'ip',
      failMode: 'open',
    })
    // Placa de turnos libres: el diálogo pide una por chip de día (hasta 7 seguidas).
    expect(POLICIES.publicStory).toEqual({
      limit: 20,
      window: '60 s',
      keyBy: 'ip',
      failMode: 'open',
    })
    // Buscadores de ubicación: uno por palabra tipeada, y el balde de las rutas que llaman a terceros.
    expect(POLICIES.publicGeo).toEqual({ limit: 90, window: '60 s', keyBy: 'ip', failMode: 'open' })
    expect(POLICIES.publicGeoExternal).toEqual({
      limit: 20,
      window: '60 s',
      keyBy: 'ip',
      failMode: 'open',
    })
    expect(POLICIES.adminCrud).toEqual({
      limit: 100,
      window: '60 s',
      keyBy: 'tenant',
      failMode: 'open',
    })
    expect(POLICIES.playerBooking).toEqual({
      limit: 20,
      window: '60 s',
      keyBy: 'player',
      failMode: 'open',
    })
  })

  it('auth password/register policies (migración de auth)', () => {
    expect(POLICIES.authPassword).toEqual({
      limit: 8,
      window: '5 m',
      keyBy: 'email',
      failMode: 'closed',
    })
    expect(POLICIES.authRegister).toEqual({
      limit: 5,
      window: '10 m',
      keyBy: 'ip',
      failMode: 'closed',
    })
  })

  it('políticas de la API de la app', () => {
    expect(POLICIES.mobileAuthCode).toEqual({
      limit: 20,
      window: '10 m',
      keyBy: 'ip',
      failMode: 'closed',
    })
    expect(POLICIES.mobileSession).toEqual({
      limit: 30,
      window: '60 s',
      keyBy: 'player',
      failMode: 'open',
    })
  })
})
