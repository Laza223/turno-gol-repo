import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseAllowlist } from '@/shared/security/email-allowlist'

const h = vi.hoisted(() => ({ isFeatureEnabled: vi.fn(async () => true) }))
vi.mock('@/shared/feature-flags', () => ({ isFeatureEnabled: h.isFeatureEnabled }))

import {
  canCreateAnyMatchday,
  isMatchdayEnabled,
  isMatchdayPublic,
  isRivalClubEnabled,
} from '@/modules/rival/rival.flags'

afterEach(() => {
  vi.unstubAllEnvs()
  h.isFeatureEnabled.mockResolvedValue(true)
})

describe('parseAllowlist (movida de system-admin.guards sin cambios)', () => {
  it('sin variable o vacía: lista vacía', () => {
    expect(parseAllowlist(undefined)).toEqual([])
    expect(parseAllowlist('')).toEqual([])
    expect(parseAllowlist(' , ,')).toEqual([])
  })
  it('separa por comas, recorta y pasa a minúscula', () => {
    expect(parseAllowlist(' Ana@X.com ,bob@y.com,, ')).toEqual(['ana@x.com', 'bob@y.com'])
  })
})

describe('RIVAL Fase 1 unificado (sin RIVAL_V2_ALLOWLIST)', () => {
  it('isMatchdayEnabled depende únicamente del flag global rival', async () => {
    expect(await isMatchdayEnabled()).toBe(true)
    h.isFeatureEnabled.mockResolvedValue(false)
    expect(await isMatchdayEnabled()).toBe(false)
  })

  it('arma cualquier jugador autenticado; sin sesión, nunca', () => {
    expect(canCreateAnyMatchday('carla@z.com')).toBe(true)
    expect(canCreateAnyMatchday(' ANA@x.com ')).toBe(true)
    expect(canCreateAnyMatchday(null)).toBe(false)
    expect(canCreateAnyMatchday('')).toBe(false)
    expect(canCreateAnyMatchday('   ')).toBe(false)
  })

  it('los avisos abiertos son públicos para todo visitante', () => {
    expect(isMatchdayPublic()).toBe(true)
  })

  it('Mi Club queda congelado por defecto salvo RIVAL_CLUB_ENABLED=1 y flag rival prendido', async () => {
    expect(await isRivalClubEnabled()).toBe(false)
    vi.stubEnv('RIVAL_CLUB_ENABLED', '1')
    expect(await isRivalClubEnabled()).toBe(true)
    h.isFeatureEnabled.mockResolvedValue(false)
    expect(await isRivalClubEnabled()).toBe(false)
  })
})
