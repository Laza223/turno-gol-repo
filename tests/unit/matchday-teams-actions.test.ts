import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Las actions del cuestionario y de Armar equipos (Sprint 2, entrega 2). El módulo de flags es el
// real (lista de `RIVAL_V2_ALLOWLIST`); se mockean el flag global, la sesión, los términos, el rate
// limit y el service. Contra la base las mide `rival-teams-app-role.test.ts`.

const h = vi.hoisted(() => ({
  flag: vi.fn(async () => true),
  user: vi.fn(),
  terms: vi.fn(),
  setProfile: vi.fn(),
  skipProfile: vi.fn(),
  draft: vi.fn(),
  save: vi.fn(),
  revalidate: vi.fn(),
}))
vi.mock('@/modules/rival/suspension.service', () => ({ suspensionStop: async () => null }))
vi.mock('@/shared/feature-flags', () => ({ isFeatureEnabled: h.flag }))
vi.mock('@/modules/players/terms-gate', () => ({
  needsTermsAcceptance: vi.fn(async () => false),
  requireAcceptedTerms: h.terms,
  termsGateHref: vi.fn(),
  pathWithQuery: vi.fn(),
}))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: h.user }))
vi.mock('@/shared/rate-limit', () => ({ enforce: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: h.revalidate }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/app/(player)/rival/p/[code]/rival-intent.server', () => ({
  clearRivalIntentCookie: vi.fn(async () => {}),
}))
vi.mock('@/modules/rival/fijo.service', () => ({ getRivalCard: vi.fn(async () => null) }))
vi.mock('@/modules/rival/matchday.service', () => ({
  setPlayerProfile: h.setProfile,
  skipPlayerProfile: h.skipProfile,
  draftTeams: h.draft,
  saveTeams: h.save,
}))

import {
  draftTeamsAction,
  saveTeamsAction,
  setProfileAction,
  skipProfileAction,
} from '@/app/(player)/rival/matchday-actions'
import { RivalError } from '@/modules/rival/rival.errors'

const CODE = 'ABCDEFGH23KM'
const A = '3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'
const B = '4f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'
const C = '5f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'
const D = '6f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'
const PROFILE = { position: 'defender', q1: 1, q2: 2, q3: 3 }
/** Lo que llama a la base, con algo válido: ninguna tiene que llegar si el guard corta. */
const calls = () => [
  setProfileAction(PROFILE),
  skipProfileAction('field'),
  draftTeamsAction(CODE, 'balance', null),
  saveTeamsAction(CODE, { white: [A, B], bib: [C, D], manual: false }),
]

/** La sesión del jugador: términos aceptados (`agreed_to_terms_at` cargado). */
function session(email = 'org@test.local') {
  h.user.mockResolvedValue({ type: 'player', id: 'u', playerId: 'p1', email })
}

/** Lo que hace `requireAcceptedTerms` sin `agreed_to_terms_at`: redirige (una excepción). */
class TermsRedirect extends Error {}

beforeEach(() => {
  vi.clearAllMocks()
  h.flag.mockResolvedValue(true)
  h.terms.mockResolvedValue(undefined)
  h.setProfile.mockResolvedValue(undefined)
  h.skipProfile.mockResolvedValue(undefined)
  h.save.mockResolvedValue({ outcome: 'saved' })
  h.draft.mockResolvedValue({ white: [A, C], bib: [B, D], starters: [] })
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('guard: flag global, sesión y términos', () => {
  it('flag rival apagado: rechazan sin mirar la sesión, los términos ni la base', async () => {
    h.flag.mockResolvedValue(false)
    session()
    for (const res of await Promise.all(calls())) expect(res).toMatchObject({ success: false })
    expect(h.user).not.toHaveBeenCalled()
    expect(h.terms).not.toHaveBeenCalled()
    for (const fn of [h.setProfile, h.skipProfile, h.draft, h.save]) {
      expect(fn).not.toHaveBeenCalled()
    }
  })

  it('sin sesión de jugador: no_session', async () => {
    h.user.mockResolvedValue(null)
    for (const res of await Promise.all(calls())) expect(res).toMatchObject({ code: 'no_session' })
  })

  it('sin términos aceptados: manda a aceptarlos y no toca la base (esté o no en la lista)', async () => {
    for (const email of ['org@test.local', 'otro@test.local']) {
      session(email)
      h.terms.mockRejectedValue(new TermsRedirect())
      for (const p of calls()) await expect(p).rejects.toBeInstanceOf(TermsRedirect)
    }
    for (const fn of [h.setProfile, h.skipProfile, h.draft, h.save]) {
      expect(fn).not.toHaveBeenCalled()
    }
  })

  it('con términos: los términos se piden con la cuenta de la sesión', async () => {
    session()
    await setProfileAction(PROFILE)
    expect(h.terms).toHaveBeenCalledWith('p1', '/rival')
    expect(h.setProfile).toHaveBeenCalledWith('p1', PROFILE)
  })
})

describe('cuestionario', () => {
  it.for([
    { ...PROFILE, q1: 0 },
    { ...PROFILE, q2: 4 },
    { ...PROFILE, q3: 1.5 },
    { ...PROFILE, q1: '2' },
    { ...PROFILE, position: 'delantero' },
    { position: 'defender', q1: 1, q2: 1 },
    null,
    'defender',
  ])('entrada inválida %j: no llega al service', async (input) => {
    session()
    expect(await setProfileAction(input)).toMatchObject({ success: false })
    expect(h.setProfile).not.toHaveBeenCalled()
  })

  it('"Saltar" con un rol inventado no llega al service; con arquero sí', async () => {
    session()
    expect(await skipProfileAction('none')).toMatchObject({ success: false })
    expect(h.skipProfile).not.toHaveBeenCalled()
    expect(await skipProfileAction('goalkeeper')).toEqual({ success: true })
    expect(h.skipProfile).toHaveBeenCalledWith('p1', 'goalkeeper')
  })

  it('la respuesta no trae nada más que el éxito (ni la división)', async () => {
    session()
    expect(await setProfileAction(PROFILE)).toEqual({ success: true })
  })
})

describe('Armar equipos', () => {
  it('pedir equipos: modo inventado o mezclar sin equipos de ahora no llegan al service', async () => {
    session()
    expect(await draftTeamsAction(CODE, 'random', null)).toMatchObject({ success: false })
    expect(await draftTeamsAction(CODE, 'shuffle', null)).toMatchObject({ success: false })
    expect(await draftTeamsAction(CODE, 'shuffle', { white: ['x'], bib: [] })).toMatchObject({
      success: false,
    })
    expect(await draftTeamsAction('ABCDEFGH23', 'balance', null)).toMatchObject({
      success: false,
    })
    expect(h.draft).not.toHaveBeenCalled()
  })

  it('la semilla la pone el servidor y al cliente vuelven solo ids', async () => {
    session()
    const res = await draftTeamsAction(CODE, 'shuffle', { white: [A, C], bib: [B, D] })
    expect(h.draft).toHaveBeenCalledWith(
      'p1',
      CODE,
      'shuffle',
      { white: [A, C], bib: [B, D] },
      expect.any(Number),
    )
    expect(res).toEqual({ success: true, white: [A, C], bib: [B, D], starters: [] })
  })

  it('guardar: ids inválidos, de más o sin "manual" no llegan al service', async () => {
    session()
    const many = Array.from({ length: 27 }, () => A)
    for (const input of [
      { white: ['x'], bib: [B], manual: false },
      { white: many, bib: [], manual: false },
      { white: [A], bib: [B] } as unknown as { white: string[]; bib: string[]; manual: boolean },
    ]) {
      expect(await saveTeamsAction(CODE, input)).toMatchObject({ success: false })
    }
    expect(h.save).not.toHaveBeenCalled()
  })

  it('guardar: el resultado sale tal cual y La cancha se refresca', async () => {
    session()
    expect(await saveTeamsAction(CODE, { white: [A, B], bib: [C, D], manual: true })).toEqual({
      success: true,
      outcome: 'saved',
    })
    expect(h.save).toHaveBeenCalledWith('p1', CODE, { white: [A, B], bib: [C, D] }, true)
    expect(h.revalidate).toHaveBeenCalledWith(`/rival/cancha/${CODE}`)
  })

  it('errores de la base: menos de 4 con su texto; partido cambiado → stale', async () => {
    session()
    h.save.mockRejectedValueOnce(new RivalError('rival_teams_too_few'))
    expect(await saveTeamsAction(CODE, { white: [A], bib: [B], manual: false })).toEqual({
      success: false,
      error: 'Para armar equipos hacen falta al menos 4 titulares.',
    })
    h.draft.mockRejectedValueOnce(new RivalError('rival_forbidden_transition'))
    expect(await draftTeamsAction(CODE, 'balance', null)).toMatchObject({ code: 'stale' })
  })
})
