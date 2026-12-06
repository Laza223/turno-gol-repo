// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ReservaListRow } from '@/app/(admin)/reservas/queries'

/**
 * Un solo "hoy" en el panel (decisión del dueño, 2026-12-01): en un complejo que
 * cierra pasada la medianoche, la Grilla, la Agenda y el rótulo de Hoy usan el día
 * operativo (la noche que se está trabajando), no el del calendario.
 */

const state = vi.hoisted(() => ({
  close: '02:00',
  closesNextDay: true,
  rows: [] as unknown[],
  grillaDate: '' as string,
  dashboardDate: '' as string,
  headerLabels: { dateLabel: '', shortDateLabel: '' },
}))

vi.mock('@/modules/staff/guards', () => ({
  requireOperatorStaff: async () => {
    const day = { open: '08:00', close: state.close }
    return {
      ok: true,
      role: 'manager',
      user: { type: 'staff', staffUserId: 'staff-1' },
      tenant: {
        id: 't1',
        slug: 'complejo',
        openingHours: {
          mon: day,
          tue: day,
          wed: day,
          thu: day,
          fri: day,
          sat: day,
          sun: day,
        },
        closedDates: [],
        closesNextDay: state.closesNextDay,
        mpConnectedAt: null,
        settings: { onboarding_completed: true },
      },
    }
  },
}))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/reservas',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/shared/db/client', () => ({
  withTenantContext: async (_tenantId: string, fn: (tx: unknown) => unknown) => fn({}),
}))
vi.mock('@/modules/courts/court.service', () => ({ listCourts: async () => [] }))
vi.mock('@/modules/home/home.service', () => ({
  getHoyData: async (_tenantId: string, _tx: unknown, opts: { date: string }) => {
    state.dashboardDate = opts.date
    return { whileYouWereAway: [], needsAttention: [] }
  },
}))
vi.mock('@/app/(admin)/reservas/queries', () => ({
  listDayGridBookings: async () => [],
  listCourtRangeGridBookings: async () => [],
  listUnpaidGridBookingsBefore: async () => ({ bookings: [], count: 0, pendingCents: 0 }),
  listTenantBookings: async () => ({ rows: state.rows, hasMore: false }),
  countTenantBookingsByStatus: async () => ({}),
  sumBookingChargesByBooking: async () => new Map(),
  RESERVAS_PAGE_SIZE: 50,
}))
vi.mock('@/app/(admin)/dashboard/queries', () => ({
  getChecklistState: async () => ({}),
  getTenantReferralCode: async () => null,
}))
/** Las Server Actions solo viajan por prop: alcanza con que el nombre exista. */
const actionStubs = vi.hoisted(
  () => (names: string) => Object.fromEntries(names.split(' ').map((name) => [name, () => null])),
)
vi.mock('@/app/(admin)/dashboard/actions', () =>
  actionStubs(
    'markPublicLinkSharedAction markTourSeenAction markChecklistDismissedAction markReferralBannerDismissedAction',
  ),
)
vi.mock('@/app/(admin)/reservas/actions', () =>
  actionStubs(
    'createBookingAction createMultiDateEventAction createDayBlockAction settleBookingsBatchAction voidSettlementAction getSettlementVoidScopeAction checkSlotAvailabilityAction searchBookingPlayersAction addBookingChargeAction completeAndChargeBookingAction confirmDepositPaymentAction markNoShowAction revertNoShowAction listRescheduleSlotsAction rescheduleBookingAction cancelBookingAction releaseBlockAction editBookingAction listBookingChargesAction voidBookingChargeAction',
  ),
)
vi.mock('@/app/(admin)/abonados/actions', () =>
  actionStubs('createAbonadoAction settleAbonadoPeriodAction getAbonadoBillingOverviewAction'),
)
vi.mock('@/app/(admin)/reservas/edit-detail-actions', () =>
  actionStubs('getBookingEditDetailAction'),
)
vi.mock('@/app/(admin)/caja/deudas/actions', () =>
  actionStubs('chargeDebtAction undoWriteOffAction writeOffBookingAction'),
)
vi.mock('@/app/(admin)/caja/cantina/actions', () =>
  actionStubs(
    'cancelTabAction createTabAction listBookingConsumosAction listCanteenForBookingAction sellTicketAction settleTabAction',
  ),
)
vi.mock('@/app/(admin)/grilla/actions', () => actionStubs('trackStoryExportAction'))
vi.mock('@/app/(admin)/grilla/GrillaView', () => ({
  GrillaView: (props: { date: string }) => {
    state.grillaDate = props.date
    return null
  },
}))
vi.mock('@/app/(admin)/grilla/GrillaTabs', () => ({ GrillaTabs: () => null }))
vi.mock('@/app/(admin)/grilla/GrillaViewSwitch', () => ({
  GrillaViewSwitch: () => null,
  DayWeekToggle: () => null,
}))
vi.mock('@/app/(admin)/settings/SettingsAccessNotice', () => ({
  SettingsAccessNotice: () => null,
}))
vi.mock('@/app/(admin)/dashboard/HoyHeaderSlot', () => ({
  HoyHeaderSlot: (props: { dateLabel: string; shortDateLabel: string }) => {
    state.headerLabels = props
    return null
  },
}))
vi.mock('@/app/(admin)/dashboard/_components/HoyShell', () => ({ HoyShell: () => null }))

import GrillaPage from '@/app/(admin)/grilla/page'
import ReservasPage from '@/app/(admin)/reservas/(list)/page'
import DashboardPage from '@/app/(admin)/dashboard/page'

function agendaRow(id: string, date: string): ReservaListRow {
  return {
    id,
    date,
    timeStart: '23:00:00',
    timeEnd: '24:00:00',
    status: 'confirmed',
    type: 'spontaneous',
    courtName: 'Cancha 1',
    playerName: null,
    guestName: `Invitado ${id}`,
    phone: null,
    priceSnapshot: 2_000_000,
    depositAmount: 0,
    depositStatus: 'not_required',
    paymentMethod: null,
  } as ReservaListRow
}

const CASES = [
  {
    name: 'a las 01:30 con cierre a las 02:00 sigue siendo la noche del lunes',
    instant: '2026-12-01T01:30:00-03:00',
    close: '02:00',
    closesNextDay: true,
    today: '2026-11-30',
    yesterday: '2026-11-29',
    medium: 'lun 30 de noviembre',
    short: 'lun 30 nov',
  },
  {
    name: 'a las 00:10 con cierre a las 00:00 ya es el martes',
    instant: '2026-12-01T00:10:00-03:00',
    close: '00:00',
    closesNextDay: false,
    today: '2026-12-01',
    yesterday: '2026-11-30',
    medium: 'mar 1 de diciembre',
    short: 'mar 1 dic',
  },
]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  state.rows = []
  state.grillaDate = ''
  state.dashboardDate = ''
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe.each(CASES)('$name', (c) => {
  beforeEach(() => {
    vi.setSystemTime(new Date(c.instant))
    state.close = c.close
    state.closesNextDay = c.closesNextDay
  })

  it('la Grilla sin ?date abre en ese día', async () => {
    render(await GrillaPage({ searchParams: Promise.resolve({}) }))
    expect(state.grillaDate).toBe(c.today)
  })

  it('la Agenda rotula "Hoy" y "Ayer" contra ese día', async () => {
    state.rows = [agendaRow('a', c.today), agendaRow('b', c.yesterday)]
    render(await ReservasPage({ searchParams: Promise.resolve({}) }))
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings[0]).toMatch(/^Hoy · /)
    expect(headings[1]).toMatch(/^Ayer · /)
  })

  it('el rótulo de Hoy es el del día cuyos turnos se muestran', async () => {
    render(await DashboardPage())
    expect(state.dashboardDate).toBe(c.today)
    expect(state.headerLabels).toEqual({ dateLabel: c.medium, shortDateLabel: c.short })
  })
})
