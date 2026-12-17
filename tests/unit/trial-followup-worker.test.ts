import { beforeEach, describe, expect, it, vi } from 'vitest'

// Mismo patrón de mocks que onboarding-abandonment-worker.test.ts: getWorkerSql
// como stub de template-tag y getWorkerDb().transaction con un tx falso. Acá se
// prueba el pegamento (señales → decisión → encolado); las reglas tienen su
// propio test (trial-followup.test.ts) y el no-duplicado real, contra la base,
// está en tests/integration/trial-followup.test.ts.

vi.mock('@/shared/db/client', () => ({
  getWorkerSql: vi.fn(),
  getWorkerDb: vi.fn(),
}))
vi.mock('@/modules/notifications/notification.service', () => ({
  enqueueTenantOwnerNotificationOnce: vi.fn(async () => ['notif-1']),
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { getWorkerSql, getWorkerDb } from '@/shared/db/client'
import { enqueueTenantOwnerNotificationOnce } from '@/modules/notifications/notification.service'
import { logger } from '@/shared/lib/logger'
import { runTrialFollowupSweep } from '@/shared/jobs/workers/trial-followup.worker'

const mockGetWorkerSql = vi.mocked(getWorkerSql)
const mockGetWorkerDb = vi.mocked(getWorkerDb)
const mockEnqueue = vi.mocked(enqueueTenantOwnerNotificationOnce)

const START = new Date('2026-12-10T13:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000
const atDay = (day: number) => new Date(START.getTime() + day * DAY_MS)

const OPEN_WEEK = {
  mon: { open: '08:00', close: '23:00' },
  tue: { open: '08:00', close: '23:00' },
}

function candidate(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tenant-1',
    name: 'Complejo Norte',
    slug: 'complejo-norte',
    status: 'trialing',
    trial_started_at: START.toISOString(),
    trial_ends_at: atDay(30).toISOString(),
    opening_hours: OPEN_WEEK,
    closes_next_day: false,
    public_link_shared: false,
    owner_name: 'Marcelo',
    courts_count: 2,
    online_bookings: 0,
    staff_bookings: 0,
    sent_keys: null,
    last_sent_at: null,
    ...overrides,
  }
}

function setup(rows: unknown[]) {
  mockGetWorkerSql.mockReturnValue(
    vi.fn(async () => rows) as unknown as ReturnType<typeof getWorkerSql>,
  )
  const transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({}))
  mockGetWorkerDb.mockReturnValue({ transaction } as unknown as ReturnType<typeof getWorkerDb>)
  return { transaction }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockEnqueue.mockResolvedValue(['notif-1'])
})

describe('runTrialFollowupSweep', () => {
  it('sin candidatos no abre ninguna transacción', async () => {
    const { transaction } = setup([])
    await runTrialFollowupSweep(atDay(4))
    expect(transaction).not.toHaveBeenCalled()
    expect(mockEnqueue).not.toHaveBeenCalled()
  })

  it('día 4 sin link compartido: encola trial_share_link solo al dueño, con su clave', async () => {
    setup([candidate()])
    await runTrialFollowupSweep(atDay(4))

    expect(mockEnqueue).toHaveBeenCalledTimes(1)
    const [params, , opts] = mockEnqueue.mock.calls[0]!
    expect(params).toMatchObject({
      tenantId: 'tenant-1',
      templateName: 'trial_share_link',
      eventKey: 'trial:share_link',
      triggerEvent: 'sweep.trial_followup',
      content: { ownerName: 'Marcelo', tenantName: 'Complejo Norte', slug: 'complejo-norte' },
    })
    expect(opts).toEqual({ onlyRole: 'admin' })
  })

  it('no vuelve a decidir un paso que ya figura en sent_keys', async () => {
    setup([candidate({ sent_keys: ['trial:share_link'], last_sent_at: atDay(3).toISOString() })])
    await runTrialFollowupSweep(atDay(5))
    expect(mockEnqueue).not.toHaveBeenCalled()
  })

  it('sin canchas o con todos los días cerrados no sugiere el link', async () => {
    setup([
      candidate({ id: 'sin-canchas', courts_count: 0 }),
      candidate({ id: 'sin-horarios', opening_hours: { mon: { open: '08:00', close: '08:00' } } }),
      candidate({ id: 'horarios-rotos', opening_hours: 'no-es-un-objeto' }),
    ])
    await runTrialFollowupSweep(atDay(4))
    expect(mockEnqueue).not.toHaveBeenCalled()
  })

  it('balance de la semana: manda la versión y los números del complejo', async () => {
    setup([candidate({ staff_bookings: 12, online_bookings: 0 })])
    await runTrialFollowupSweep(atDay(7))

    const [params] = mockEnqueue.mock.calls[0]!
    expect(params).toMatchObject({
      templateName: 'trial_week_one',
      eventKey: 'trial:week_one',
      content: { variant: 'active', staffBookings: 12, onlineBookings: 0 },
    })
  })

  it('primera reserva online: encola trial_first_booking', async () => {
    setup([candidate({ online_bookings: 1 })])
    await runTrialFollowupSweep(atDay(2))

    const [params] = mockEnqueue.mock.calls[0]!
    expect(params).toMatchObject({
      templateName: 'trial_first_booking',
      eventKey: 'trial:first_booking',
    })
  })

  it('sin nombre de dueño saluda con "Hola" en vez de romper', async () => {
    setup([candidate({ owner_name: null })])
    await runTrialFollowupSweep(atDay(4))
    const [params] = mockEnqueue.mock.calls[0]!
    expect(params.content).toMatchObject({ ownerName: 'Hola' })
  })

  it('si un complejo falla, sigue con el siguiente y lo deja logueado', async () => {
    setup([candidate({ id: 'rompe' }), candidate({ id: 'anda' })])
    mockEnqueue.mockRejectedValueOnce(new Error('db caída')).mockResolvedValueOnce(['notif-2'])

    await runTrialFollowupSweep(atDay(4))

    expect(mockEnqueue).toHaveBeenCalledTimes(2)
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'failed trial followup for tenant',
      expect.objectContaining({ tenantId: 'rompe', step: 'share_link' }),
    )
    expect(vi.mocked(logger.info)).toHaveBeenCalledWith(
      'queued trial followup',
      expect.objectContaining({ tenantId: 'anda' }),
    )
  })

  it('si la base ya tenía la marca (encolado vacío) no loguea un envío', async () => {
    setup([candidate()])
    mockEnqueue.mockResolvedValueOnce([])
    await runTrialFollowupSweep(atDay(4))
    expect(vi.mocked(logger.info)).not.toHaveBeenCalled()
  })
})
