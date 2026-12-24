import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseAllowlist } from '@/shared/security/email-allowlist'

const h = vi.hoisted(() => ({ isFeatureEnabled: vi.fn(async () => true) }))
vi.mock('@/shared/feature-flags', () => ({ isFeatureEnabled: h.isFeatureEnabled }))

import {
  canCreateAnyMatchday,
  isMatchdayEnabled,
  isMatchdayPublic,
  isRivalListMember,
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

describe('RIVAL Fase 1: la lista', () => {
  it('lista vacía = todo lo nuevo apagado, aunque el flag rival esté prendido', async () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', '')
    expect(await isMatchdayEnabled()).toBe(false)
    expect(h.isFeatureEnabled).not.toHaveBeenCalled()
    expect(canCreateAnyMatchday('ana@x.com')).toBe(false)
  })
  it('con lista, además exige el flag global rival', async () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', 'ana@x.com')
    expect(await isMatchdayEnabled()).toBe(true)
    h.isFeatureEnabled.mockResolvedValue(false)
    expect(await isMatchdayEnabled()).toBe(false)
  })
  it('arma quien está en la lista, sin importar mayúsculas ni espacios', () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', 'ana@x.com, bob@y.com')
    expect(canCreateAnyMatchday(' ANA@x.com ')).toBe(true)
    expect(canCreateAnyMatchday('carla@z.com')).toBe(false)
    expect(canCreateAnyMatchday(null)).toBe(false)
  })
  it('con `*` entra cualquier jugador, pero no quien no tiene sesión', async () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', ' * ')
    expect(await isMatchdayEnabled()).toBe(true)
    expect(canCreateAnyMatchday('carla@z.com')).toBe(true)
    expect(await isRivalListMember('carla@z.com')).toBe(true)
    expect(canCreateAnyMatchday(null)).toBe(false)
    expect(canCreateAnyMatchday('')).toBe(false)
  })
  it('los avisos se ven sin sesión y mandan alerta solo con `*`, no con una lista de emails', () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', '')
    expect(isMatchdayPublic()).toBe(false)
    vi.stubEnv('RIVAL_V2_ALLOWLIST', 'ana@x.com')
    expect(isMatchdayPublic()).toBe(false)
    vi.stubEnv('RIVAL_V2_ALLOWLIST', 'ana@x.com, *')
    expect(isMatchdayPublic()).toBe(true)
  })
  it('`*` sirve al lado de emails, y el flag global rival lo apaga igual', async () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', 'ana@x.com,*')
    expect(await isRivalListMember('carla@z.com')).toBe(true)
    h.isFeatureEnabled.mockResolvedValue(false)
    expect(await isRivalListMember('carla@z.com')).toBe(false)
  })
  it('un `*` pegado a otra cosa no abre nada', () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', '*@x.com')
    expect(canCreateAnyMatchday('ana@x.com')).toBe(false)
  })
})
