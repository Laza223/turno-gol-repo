import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  enabled: vi.fn<() => Promise<boolean>>(),
  inList: vi.fn<(e: string) => boolean>(),
  user: vi.fn(),
  card: vi.fn(),
  create: vi.fn(),
  ack: vi.fn(),
  alerts: vi.fn(),
  capture: vi.fn(),
  revalidate: vi.fn(),
}))

vi.mock('@/modules/rival/suspension.service', () => ({ suspensionStop: async () => null }))
vi.mock('next/cache', () => ({ revalidatePath: m.revalidate }))
vi.mock('@/lib/sentry', () => ({ captureException: m.capture }))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: m.user }))
vi.mock('@/modules/players/terms-gate', () => ({ requireAcceptedTerms: vi.fn() }))
vi.mock('@/modules/rival/fijo.service', () => ({ getRivalCard: m.card }))
vi.mock('@/modules/rival/hoy.service', () => ({
  createVenueRequest: m.create,
  ackTurnChange: m.ack,
}))
vi.mock('@/modules/rival/rival.flags', () => ({
  isMatchdayEnabled: m.enabled,
  canCreateAnyMatchday: m.inList,
}))
vi.mock('@/modules/super-admin/ops-alerts.service', () => ({ sendOpsAlerts: m.alerts }))
vi.mock('@/shared/db/client', () => ({ getWorkerDb: () => 'worker' }))
vi.mock('@/shared/rate-limit', () => ({ enforce: async () => ({ ok: true }) }))

import { ackTurnChangeAction, requestVenueAction } from '@/app/(player)/rival/hoy-actions'
import { RIVAL_CARD_TERMS_VERSION } from '@/modules/rival/rival-terms'

const INPUT = {
  venueName: 'La Redonda',
  city: 'Luján',
  instagram: '@laredonda',
  frequency: 'weekly' as const,
}

beforeEach(() => {
  vi.clearAllMocks()
  m.enabled.mockResolvedValue(true)
  m.inList.mockReturnValue(true)
  m.user.mockResolvedValue({ type: 'player', playerId: 'p-secreto', email: 'quien@test.com' })
  m.card.mockResolvedValue({ nickname: 'Nico', termsVersion: RIVAL_CARD_TERMS_VERSION })
  m.create.mockResolvedValue('req-1')
  m.alerts.mockResolvedValue([])
})

describe('requestVenueAction', () => {
  it('guarda y avisa a TurnoGol sin ningún dato del jugador', async () => {
    expect(await requestVenueAction(INPUT)).toEqual({ success: true })
    const sent = JSON.stringify(m.alerts.mock.calls[0]![1])
    expect(sent).toContain('La Redonda')
    expect(sent).toContain('Luján')
    for (const secret of ['p-secreto', 'quien@test.com', 'Nico']) expect(sent).not.toContain(secret)
  })

  it('si el mail falla, el pedido queda y se responde que salió', async () => {
    m.alerts.mockRejectedValue(new Error('resend'))
    expect(await requestVenueAction(INPUT)).toEqual({ success: true })
    expect(m.capture).toHaveBeenCalled()
  })

  it('sin estar en la lista o con el modelo apagado no escribe', async () => {
    m.inList.mockReturnValue(false)
    expect((await requestVenueAction(INPUT)).success).toBe(false)
    m.inList.mockReturnValue(true)
    m.enabled.mockResolvedValue(false)
    expect((await requestVenueAction(INPUT)).success).toBe(false)
    expect(m.create).not.toHaveBeenCalled()
  })

  it('el cuarto del día no avisa y lo dice', async () => {
    m.create.mockResolvedValue(null)
    expect(await requestVenueAction(INPUT)).toMatchObject({
      success: false,
      error: 'Ya mandaste 3 pedidos hoy. Probá de nuevo mañana.',
    })
    expect(m.alerts).not.toHaveBeenCalled()
  })

  it('con las reglas viejas pide aceptarlas antes de guardar', async () => {
    m.card.mockResolvedValue({ nickname: 'Nico', termsVersion: 'rival-fase1-2026-12-15' })
    expect(await requestVenueAction(INPUT)).toMatchObject({ code: 'welcome_required' })
    expect(m.create).not.toHaveBeenCalled()
  })
})

describe('ackTurnChangeAction', () => {
  it('manda lo que se veía y refresca la ruta real de La cancha', async () => {
    const at = '2026-12-22T01:00:00.000Z'
    expect(await ackTurnChangeAction('ABCDEFGHJKMN', at, 'court')).toEqual({ success: true })
    expect(m.ack).toHaveBeenCalledWith('p-secreto', 'ABCDEFGHJKMN', new Date(at), 'court')
    expect(m.revalidate).toHaveBeenCalledWith('/rival/cancha/ABCDEFGHJKMN')
  })

  it('sin sesión de jugador no hace nada', async () => {
    m.user.mockResolvedValue({ type: 'staff', email: 'a@test.com' })
    expect((await ackTurnChangeAction('ABCDEFGHJKMN', 'x', 'c')).success).toBe(false)
    expect(m.ack).not.toHaveBeenCalled()
  })
})
