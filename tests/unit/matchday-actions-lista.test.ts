import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Quién busca por nombre el turno de la grilla lo decide la base con `p_in_list`, que la action
// calcula SIEMPRE del email de la sesión contra `RIVAL_V2_ALLOWLIST` (decisión 2026-12-12, "Ajustes
// al programar"). Acá el módulo de flags es el real: solo se mockean el flag global, la sesión, el
// rate limit y el service.

const h = vi.hoisted(() => ({
  user: vi.fn(),
  terms: vi.fn(),
  findGrid: vi.fn(),
  linkGrid: vi.fn(),
  unlink: vi.fn(),
}))
vi.mock('@/modules/rival/suspension.service', () => ({ suspensionStop: async () => null }))
vi.mock('@/shared/feature-flags', () => ({ isFeatureEnabled: vi.fn(async () => true) }))
// El guard de términos se prueba en `player-terms-gate.test.ts`. Acá el jugador ya los aceptó,
// salvo en el caso que mira que el rechazo por términos no tape el chequeo de la lista.
vi.mock('@/modules/players/terms-gate', () => ({
  needsTermsAcceptance: vi.fn(async () => false),
  requireAcceptedTerms: h.terms,
  termsGateHref: vi.fn(),
  pathWithQuery: vi.fn(),
}))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: h.user }))
vi.mock('@/shared/rate-limit', () => ({ enforce: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/app/(player)/rival/p/[code]/rival-intent.server', () => ({
  clearRivalIntentCookie: vi.fn(async () => {}),
}))
vi.mock('@/modules/rival/fijo.service', () => ({ getRivalCard: vi.fn(async () => null) }))
vi.mock('@/modules/rival/matchday.service', () => ({
  findGridBooking: h.findGrid,
  linkGridBooking: h.linkGrid,
  unlinkBooking: h.unlink,
}))

import {
  findGridBookingAction,
  linkGridBookingAction,
  unlinkBookingAction,
} from '@/app/(player)/rival/matchday-actions'

const CODE = 'ABCDEFGH23KM'
const TENANT = '3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'
const none = { outcome: 'not_found', options: [], byName: false }
const query = { tenantId: TENANT, date: '2099-01-15', time: '21:00', fijoId: null, name: null }

function session(email: string) {
  h.user.mockResolvedValue({ type: 'player', id: 'u', playerId: 'p1', email })
}

beforeEach(() => {
  vi.clearAllMocks()
  h.terms.mockResolvedValue(undefined)
  h.findGrid.mockResolvedValue(none)
  h.linkGrid.mockResolvedValue(none)
  h.unlink.mockResolvedValue(undefined)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('la lista de RIVAL en buscar y vincular el turno de la grilla', () => {
  it('lista vacía: buscar, vincular y desvincular se rechazan sin mirar la sesión ni la base', async () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', '')
    session('org@test.local')
    expect(await findGridBookingAction(query)).toMatchObject({ success: false })
    expect(
      await linkGridBookingAction(CODE, { courtId: null, name: null, commit: false }),
    ).toMatchObject({ success: false })
    expect(await unlinkBookingAction(CODE)).toMatchObject({ success: false })
    expect(h.user).not.toHaveBeenCalled()
    // La lista corta primero: ni siquiera llega a pedir los términos.
    expect(h.terms).not.toHaveBeenCalled()
    expect(h.findGrid).not.toHaveBeenCalled()
    expect(h.linkGrid).not.toHaveBeenCalled()
    expect(h.unlink).not.toHaveBeenCalled()
  })

  it('sin términos aceptados: manda a aceptarlos y no busca ni vincula, esté o no en la lista', async () => {
    const toTerms = new Error('NEXT_REDIRECT')
    h.terms.mockRejectedValue(toTerms)
    for (const email of ['org@test.local', 'miembro@test.local']) {
      vi.stubEnv('RIVAL_V2_ALLOWLIST', 'org@test.local')
      session(email)
      await expect(findGridBookingAction(query)).rejects.toBe(toTerms)
      await expect(
        linkGridBookingAction(CODE, { courtId: null, name: 'Nico Paz', commit: true }),
      ).rejects.toBe(toTerms)
    }
    expect(h.terms).toHaveBeenCalledWith('p1', '/rival')
    expect(h.findGrid).not.toHaveBeenCalled()
    expect(h.linkGrid).not.toHaveBeenCalled()
  })

  it('miembro de un Fijo fuera de la lista: la base recibe "no está en la lista"', async () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', 'org@test.local')
    session('miembro@test.local')
    await findGridBookingAction({ ...query, fijoId: '4f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b' })
    await linkGridBookingAction(CODE, { courtId: null, name: 'Nico Paz', commit: false })
    // Pasó por los términos (aceptados) y la lista se calculó igual.
    expect(h.terms).toHaveBeenCalledWith('p1', '/rival')
    expect(h.findGrid).toHaveBeenCalledWith('p1', false, expect.anything())
    expect(h.linkGrid).toHaveBeenCalledWith('p1', false, CODE, expect.anything(), false)
  })

  it('en la lista (sin importar mayúsculas): la base recibe "está en la lista"', async () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', 'otro@test.local, org@test.local')
    session('Org@Test.local')
    await findGridBookingAction(query)
    expect(h.terms).toHaveBeenCalledWith('p1', '/rival')
    expect(h.findGrid).toHaveBeenCalledWith('p1', true, expect.anything())
  })

  it('un dato del cliente no cambia la lista: solo cuenta el email de la sesión', async () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', 'org@test.local')
    session('miembro@test.local')
    const find = findGridBookingAction as unknown as (input: unknown) => Promise<unknown>
    const link = linkGridBookingAction as unknown as (
      code: string,
      input: unknown,
    ) => Promise<unknown>
    await find({ ...query, inList: true, email: 'org@test.local' })
    await link(CODE, { courtId: null, name: null, commit: false, inList: true })
    expect(h.findGrid).toHaveBeenCalledWith('p1', false, expect.anything())
    expect(h.linkGrid).toHaveBeenCalledWith('p1', false, CODE, expect.anything(), false)
  })
})
