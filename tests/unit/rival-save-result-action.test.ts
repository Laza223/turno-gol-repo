import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// "Guardar resultado": lista de RIVAL → sesión → términos → esquema → service. El módulo de flags
// es el real; se mockean el flag global, la sesión, los términos, el tope y el service.

const h = vi.hoisted(() => ({
  flag: vi.fn(async () => true),
  user: vi.fn(),
  terms: vi.fn(),
  save: vi.fn(),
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
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/app/(player)/rival/p/[code]/rival-intent.server', () => ({
  clearRivalIntentCookie: vi.fn(async () => {}),
}))
vi.mock('@/modules/rival/fijo.service', () => ({ getRivalCard: vi.fn(async () => null) }))
vi.mock('@/modules/rival/matchday.service', () => ({ saveResult: h.save }))

import { revalidatePath } from 'next/cache'
import { saveResultAction } from '@/app/(player)/rival/matchday-actions'
import { RivalError } from '@/modules/rival/rival.errors'

const CODE = 'ABCDEFGH23KM'
const A = '3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'
const B = '4f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'
const INPUT = {
  whiteScore: 1,
  bibScore: 0,
  split: true,
  white: [A],
  bib: [B],
  removed: [],
  goals: [{ entryId: A, count: 1 }],
  ownGoalsWhite: 0,
  ownGoalsBib: 0,
  figuraEntryId: A,
}

beforeEach(() => {
  vi.clearAllMocks()
  h.flag.mockResolvedValue(true)
  h.user.mockResolvedValue({ type: 'player', id: 'u', playerId: 'p1', email: 'org@test.local' })
  h.terms.mockResolvedValue(undefined)
  h.save.mockResolvedValue({ outcome: 'saved' })
})
afterEach(() => vi.unstubAllEnvs())

describe('saveResultAction', () => {
  it('guarda y revalida La cancha', async () => {
    expect(await saveResultAction(CODE, INPUT)).toEqual({ success: true, outcome: 'saved' })
    expect(h.save).toHaveBeenCalledWith('p1', CODE, INPUT)
    expect(revalidatePath).toHaveBeenCalled()
  })

  it('flag rival apagado: rechaza sin mirar la sesión, los términos ni la base', async () => {
    h.flag.mockResolvedValue(false)
    expect(await saveResultAction(CODE, INPUT)).toMatchObject({ success: false })
    expect(h.user).not.toHaveBeenCalled()
    expect(h.terms).not.toHaveBeenCalled()
    expect(h.save).not.toHaveBeenCalled()
  })

  // Quién gestiona lo decide la base (`rival_md_can_manage`), no la lista: la lista solo prende
  // RIVAL Fase 1 (lista vacía = apagado). Un no gestor rebota en el service, como en los demás.
  it('sin términos aceptados: manda a aceptarlos y no guarda', async () => {
    const toTerms = new Error('NEXT_REDIRECT')
    h.terms.mockRejectedValue(toTerms)
    await expect(saveResultAction(CODE, INPUT)).rejects.toBe(toTerms)
    expect(h.save).not.toHaveBeenCalled()
  })

  it('código o datos inválidos: no llega a la base', async () => {
    expect(await saveResultAction('corto', INPUT)).toMatchObject({ success: false })
    expect(await saveResultAction(CODE, { ...INPUT, whiteScore: 100 })).toMatchObject({
      success: false,
    })
    // Sin equipos no hay goles ni pechera.
    expect(await saveResultAction(CODE, { ...INPUT, split: false })).toMatchObject({
      success: false,
    })
    expect(h.save).not.toHaveBeenCalled()
  })

  it('fuera de la ventana: vuelve como "stale" para refrescar La cancha', async () => {
    for (const code of ['rival_result_early', 'rival_result_closed'] as const) {
      h.save.mockRejectedValueOnce(new RivalError(code))
      expect(await saveResultAction(CODE, INPUT)).toMatchObject({ success: false, code: 'stale' })
    }
  })

  it('topes de la base: el error se muestra y el editor queda abierto', async () => {
    h.save.mockRejectedValueOnce(new RivalError('rival_goals_over'))
    const res = await saveResultAction(CODE, INPUT)
    expect(res).toMatchObject({ success: false })
    expect(res).not.toHaveProperty('code')
  })
})
