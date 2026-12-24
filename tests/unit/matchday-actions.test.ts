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
  findGrid: vi.fn(),
  linkGrid: vi.fn(),
  unlink: vi.fn(),
  capture: vi.fn(),
  clearIntent: vi.fn(async () => {}),
  card: vi.fn(async () => null as unknown),
}))
// El guard de términos se prueba en `player-terms-gate.test.ts`: acá el jugador ya los aceptó.
vi.mock('@/modules/rival/suspension.service', () => ({ suspensionStop: async () => null }))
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
vi.mock('@/lib/sentry', () => ({ captureException: h.capture }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/app/(player)/rival/p/[code]/rival-intent.server', () => ({
  clearRivalIntentCookie: h.clearIntent,
}))
vi.mock('@/modules/rival/fijo.service', () => ({ getRivalCard: h.card }))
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
  findGridBooking: h.findGrid,
  linkGridBooking: h.linkGrid,
  unlinkBooking: h.unlink,
}))

import {
  addGuestAction,
  claimGuestAction,
  createMatchdayAction,
  findGridBookingAction,
  joinMatchdayAction,
  linkGridBookingAction,
  removeGuestAction,
  unlinkBookingAction,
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
  it('con las reglas viejas: no se anota hasta aceptar las nuevas', async () => {
    h.card.mockResolvedValueOnce({ nickname: 'Tito', termsVersion: 'rival-fase1-2026-12-12' })
    expect(await joinMatchdayAction(CODE, 'field')).toMatchObject({ code: 'welcome_required' })
    expect(h.join).not.toHaveBeenCalled()
  })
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

describe('turno de la grilla (Sprint 2)', () => {
  const TENANT = '3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'
  const COURT = '4f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'
  const none = { outcome: 'not_found', options: [], byName: true }

  it('buscar y vincular usan rivalLinkGuess (fail closed); desvincular, rivalWrite', async () => {
    h.findGrid.mockResolvedValue(none)
    h.linkGrid.mockResolvedValue(none)
    h.unlink.mockResolvedValue(undefined)
    await findGridBookingAction({
      tenantId: TENANT,
      date: '2099-01-15',
      time: '21:00',
      fijoId: null,
      name: null,
    })
    await linkGridBookingAction(CODE, { courtId: null, name: null, commit: false })
    await unlinkBookingAction(CODE)
    expect(h.enforce.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
      'rivalLinkGuess',
      'rivalLinkGuess',
      'rivalWrite',
    ])
  })

  it('buscar arma el instante en ART y pasa la lista; el nombre vacío es el de la cuenta', async () => {
    h.canAny.mockReturnValue(true)
    h.findGrid.mockResolvedValue(none)
    const res = await findGridBookingAction({
      tenantId: TENANT,
      date: '2099-01-15',
      time: '21:00',
      fijoId: null,
      name: '   ',
    })
    expect(res).toMatchObject({ success: true, outcome: 'not_found' })
    expect(h.findGrid).toHaveBeenCalledWith('p1', true, {
      tenantId: TENANT,
      startsAt: new Date('2099-01-16T00:00:00Z'),
      fijoId: null,
      name: null,
    })
  })

  it('el nombre escrito se valida antes de la base (3 palabras, 40 letras)', async () => {
    expect(
      await linkGridBookingAction(CODE, {
        courtId: null,
        name: 'uno dos tres cuatro',
        commit: false,
      }),
    ).toMatchObject({ success: false, field: 'name' })
    expect(
      await findGridBookingAction({
        tenantId: TENANT,
        date: '2099-01-15',
        time: '21:00',
        fijoId: null,
        name: 'x'.repeat(41),
      }),
    ).toMatchObject({ success: false, field: 'name' })
    expect(h.linkGrid).not.toHaveBeenCalled()
    expect(h.findGrid).not.toHaveBeenCalled()
  })

  it('cancha que no es uuid o código de v1: no llega al service', async () => {
    expect(
      await linkGridBookingAction(CODE, { courtId: 'x', name: null, commit: true }),
    ).toMatchObject({ success: false })
    expect(
      await linkGridBookingAction('ABCDEFGH23', { courtId: COURT, name: null, commit: true }),
    ).toMatchObject({ success: false })
    expect(h.linkGrid).not.toHaveBeenCalled()
  })

  it('el tope del día sale con su mensaje y su código (la hoja de La cancha cambia el texto)', async () => {
    h.linkGrid.mockRejectedValueOnce(new RivalError('rival_link_limit'))
    expect(
      await linkGridBookingAction(CODE, { courtId: null, name: 'Lucho Paz', commit: false }),
    ).toMatchObject({
      success: false,
      code: 'link_limit',
      error: expect.stringMatching(/muchas veces/),
    })
  })

  it('lo que manda el cliente sin forma de objeto o con un nombre que no es texto: error, no 500', async () => {
    const find = findGridBookingAction as unknown as (input: unknown) => Promise<unknown>
    const link = linkGridBookingAction as unknown as (
      code: string,
      input: unknown,
    ) => Promise<unknown>
    await expect(find(undefined)).resolves.toMatchObject({ success: false })
    await expect(find('x')).resolves.toMatchObject({ success: false })
    await expect(link(CODE, null)).resolves.toMatchObject({ success: false })
    await expect(link(CODE, { courtId: null, name: 42, commit: false })).resolves.toMatchObject({
      success: false,
      field: 'name',
    })
    await expect(
      find({ tenantId: TENANT, date: '2099-01-15', time: '21:00', fijoId: null, name: ['Lucho'] }),
    ).resolves.toMatchObject({ success: false, field: 'name' })
    expect(h.findGrid).not.toHaveBeenCalled()
    expect(h.linkGrid).not.toHaveBeenCalled()
  })

  it('un error de infraestructura va a Sentry SIN el nombre escrito', async () => {
    const leak = Object.assign(
      new Error('Failed query: select ...\nparams: ABCDEFGH23KM,Lucho Secreto'),
      {
        cause: { code: '08006', message: 'connection lost' },
      },
    )
    h.linkGrid.mockRejectedValueOnce(leak)
    h.findGrid.mockRejectedValueOnce(leak)
    h.create.mockRejectedValueOnce(leak)
    await linkGridBookingAction(CODE, { courtId: null, name: 'Lucho Secreto', commit: false })
    await findGridBookingAction({
      tenantId: TENANT,
      date: '2099-01-15',
      time: '21:00',
      fijoId: null,
      name: 'Lucho Secreto',
    })
    const fd = new FormData()
    for (const [k, v] of Object.entries({
      kind: 'casual',
      creatorRole: 'field',
      tenantId: TENANT,
      date: '2099-01-15',
      time: '21:00',
      format: '5',
      maxStarters: '10',
      linkMode: 'grid',
      linkName: 'Lucho Secreto',
    }))
      fd.set(k, v)
    await createMatchdayAction({ success: true }, fd)
    expect(h.capture).toHaveBeenCalledTimes(3)
    expect(JSON.stringify(h.capture.mock.calls)).not.toMatch(/Lucho|Secreto|params/)
    for (const [err] of h.capture.mock.calls as unknown as Array<[Error]>) {
      expect(err.message).toBe('rival grid link failed')
    }
  })

  it('con lista pegada, un error de la base va a Sentry sin los nombres', async () => {
    h.create.mockRejectedValueOnce(new Error('Failed query params: Fedelista'))
    const fd = new FormData()
    for (const [k, v] of Object.entries({
      kind: 'casual',
      creatorRole: 'field',
      tenantId: TENANT,
      date: '2099-01-15',
      time: '21:00',
      format: '5',
      maxStarters: '10',
      list: JSON.stringify([{ name: 'Fedelista', goalkeeper: false }]),
    }))
      fd.set(k, v)
    expect(await createMatchdayAction({ success: true }, fd)).toMatchObject({ success: false })
    expect(h.create).toHaveBeenLastCalledWith(
      'p1',
      true,
      expect.objectContaining({ list: [{ name: 'Fedelista', goalkeeper: false }] }),
    )
    expect(h.capture).toHaveBeenCalledTimes(1)
    const [err] = h.capture.mock.calls[0] as unknown as [Error]
    expect(err.message).not.toContain('Fedelista')
  })

  it('vincular revalida La cancha solo si quedó vinculado', async () => {
    const { revalidatePath } = await import('next/cache')
    h.linkGrid.mockResolvedValueOnce(none)
    await linkGridBookingAction(CODE, { courtId: null, name: null, commit: true })
    expect(revalidatePath).not.toHaveBeenCalled()
    h.linkGrid.mockResolvedValueOnce({ outcome: 'linked', options: [], byName: true })
    await linkGridBookingAction(CODE, { courtId: null, name: null, commit: true })
    expect(revalidatePath).toHaveBeenCalledWith(`/rival/cancha/${CODE}`)
  })
})
