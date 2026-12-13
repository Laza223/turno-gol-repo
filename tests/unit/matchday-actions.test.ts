import { beforeEach, describe, expect, it, vi } from 'vitest'

// El guard de las actions de RIVAL Fase 1: modelo nuevo prendido → sesión → rate limit. De punta
// a punta contra la base lo mide `rival-matchday-service-app-role.test.ts`; acá, el orden y las
// ramas que no llegan al service.

const h = vi.hoisted(() => ({
  enabled: vi.fn(async () => true),
  canAny: vi.fn(() => false),
  user: vi.fn(
    async () => ({ type: 'player', id: 'u', playerId: 'p1', email: 'a@b.co' }) as unknown,
  ),
  enforce: vi.fn(async () => ({ ok: true })),
  join: vi.fn(),
  create: vi.fn(),
  addGuest: vi.fn(),
  claimGuest: vi.fn(),
  removeGuest: vi.fn(),
  clearIntent: vi.fn(async () => {}),
}))
// El guard de términos se prueba en `player-terms-gate.test.ts`: acá el jugador ya los aceptó.
vi.mock('@/modules/players/terms-gate', () => ({
  needsTermsAcceptance: vi.fn(async () => false),
  requireAcceptedTerms: vi.fn(),
  termsGateHref: vi.fn(),
  pathWithQuery: vi.fn(),
}))
vi.mock('@/modules/rival/rival.flags', () => ({
  isMatchdayEnabled: h.enabled,
  canCreateAnyMatchday: h.canAny,
}))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: h.user }))
vi.mock('@/shared/rate-limit', () => ({ enforce: h.enforce }))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/app/(player)/rival/p/[code]/rival-intent.server', () => ({
  clearRivalIntentCookie: h.clearIntent,
}))
vi.mock('@/modules/rival/matchday.service', () => ({
  joinMatchday: h.join,
  createMatchday: h.create,
  acceptRivalCard: vi.fn(),
  leaveMatchday: vi.fn(),
  cancelMatchday: vi.fn(),
  addGuest: h.addGuest,
  claimGuest: h.claimGuest,
  removeGuest: h.removeGuest,
  revertGuestClaim: vi.fn(),
}))

import {
  addGuestAction,
  claimGuestAction,
  createMatchdayAction,
  joinMatchdayAction,
  removeGuestAction,
} from '@/app/(player)/rival/matchday-actions'
import { RivalError } from '@/modules/rival/rival.errors'

const CODE = 'ABCDEFGH23KM'

beforeEach(() => {
  vi.clearAllMocks()
  h.enabled.mockResolvedValue(true)
  h.enforce.mockResolvedValue({ ok: true })
  h.user.mockResolvedValue({ type: 'player', id: 'u', playerId: 'p1', email: 'a@b.co' })
})

describe('guard', () => {
  it('apagado: rechaza sin mirar la sesión', async () => {
    h.enabled.mockResolvedValue(false)
    expect(await joinMatchdayAction(CODE, 'field')).toMatchObject({ success: false })
    expect(h.user).not.toHaveBeenCalled()
    expect(h.join).not.toHaveBeenCalled()
  })
  it('un staff o nadie: no_session', async () => {
    h.user.mockResolvedValue({ type: 'staff' })
    expect(await joinMatchdayAction(CODE, 'field')).toMatchObject({ code: 'no_session' })
  })
  it('rate limit: rechaza antes del service', async () => {
    h.enforce.mockResolvedValue({ ok: false })
    expect(await joinMatchdayAction(CODE, 'field')).toMatchObject({ success: false })
    expect(h.join).not.toHaveBeenCalled()
  })
})

describe('entrada', () => {
  it('un código de v1 (10) o un rol inventado no llegan al service', async () => {
    expect(await joinMatchdayAction('ABCDEFGH23', 'field')).toMatchObject({ success: false })
    expect(await joinMatchdayAction(CODE, 'captain')).toMatchObject({ success: false })
    expect(h.join).not.toHaveBeenCalled()
  })
  it('los errores de la base salen con el código para la vista', async () => {
    h.join.mockRejectedValueOnce(new RivalError('rival_gk_full'))
    expect(await joinMatchdayAction(CODE, 'goalkeeper')).toMatchObject({ code: 'gk_full' })
    h.join.mockRejectedValueOnce(new RivalError('rival_welcome_required'))
    expect(await joinMatchdayAction(CODE, 'field')).toMatchObject({ code: 'welcome_required' })
  })
  it('armar: la lista decide canCreateAny con el email de la sesión', async () => {
    h.canAny.mockReturnValue(true)
    h.create.mockResolvedValue({ code: CODE, created: true })
    const fd = new FormData()
    for (const [k, v] of Object.entries({
      kind: 'casual',
      creatorRole: 'field',
      tenantId: '3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b',
      date: '2099-01-15',
      time: '21:00',
      format: '5',
      maxStarters: '10',
    }))
      fd.set(k, v)
    await createMatchdayAction({ success: true }, fd)
    expect(h.canAny).toHaveBeenCalledWith('a@b.co')
    expect(h.create).toHaveBeenCalledWith('p1', true, expect.objectContaining({ kind: 'casual' }))
  })
})

describe('invitados', () => {
  const ENTRY = '3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'

  it('anotar: valida nombre y vínculo antes del service y manda el nombre recortado', async () => {
    expect(
      await addGuestAction(CODE, { name: '', relation: 'friend', role: 'field' }),
    ).toMatchObject({ success: false, field: 'name' })
    expect(
      await addGuestAction(CODE, { name: 'Ra\u0007hul', relation: 'friend', role: 'field' }),
    ).toMatchObject({ success: false, field: 'name' })
    expect(
      await addGuestAction(CODE, { name: 'Rahul', relation: 'novio', role: 'field' }),
    ).toMatchObject({ success: false, field: 'relation' })
    expect(
      await addGuestAction(CODE, { name: 'Rahul', relation: 'friend', role: 'captain' }),
    ).toMatchObject({ success: false, field: 'role' })
    expect(h.addGuest).not.toHaveBeenCalled()
    h.addGuest.mockResolvedValue({ status: 'bench' })
    expect(
      await addGuestAction(CODE, { name: '  Rahul ', relation: 'family', role: 'field' }),
    ).toEqual({ success: true, status: 'bench' })
    expect(h.addGuest).toHaveBeenCalledWith('p1', CODE, {
      name: 'Rahul',
      relation: 'family',
      role: 'field',
    })
  })

  it('el tope y "primero anotate" salen con su mensaje', async () => {
    h.addGuest.mockRejectedValueOnce(new RivalError('rival_guest_limit'))
    expect(
      await addGuestAction(CODE, { name: 'Rahul', relation: 'friend', role: 'field' }),
    ).toMatchObject({ success: false, error: 'Ya anotaste a 3 personas en este partido.' })
    h.addGuest.mockRejectedValueOnce(new RivalError('rival_guest_host_required'))
    expect(
      await addGuestAction(CODE, { name: 'Rahul', relation: 'friend', role: 'field' }),
    ).toMatchObject({ success: false, error: 'Para anotar a alguien, primero anotate vos.' })
  })

  it('sacar o reclamar con un id que no es uuid no llega al service', async () => {
    expect(await removeGuestAction(CODE, 'x')).toMatchObject({ success: false })
    expect(await claimGuestAction(CODE, "1' OR '1'='1")).toMatchObject({ success: false })
    expect(h.removeGuest).not.toHaveBeenCalled()
    expect(h.claimGuest).not.toHaveBeenCalled()
  })

  it('reclamar gasta el intento del login; un lugar ya tomado sale como taken', async () => {
    h.claimGuest.mockResolvedValueOnce({ status: 'starter' })
    expect(await claimGuestAction(CODE, ENTRY)).toEqual({ success: true, status: 'starter' })
    expect(h.clearIntent).toHaveBeenCalledTimes(1)
    h.claimGuest.mockRejectedValueOnce(new RivalError('rival_guest_taken'))
    expect(await claimGuestAction(CODE, ENTRY)).toMatchObject({ code: 'taken' })
    expect(h.clearIntent).toHaveBeenCalledTimes(1)
  })
})
