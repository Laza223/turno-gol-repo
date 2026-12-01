// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentType } from 'react'
import type { EarlierBooking } from '@/components/dashboard/CourtBoard'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import type { SettlementRow } from '@/modules/settlements/settlement.types'

/**
 * Un turno de "turnos no cobrados" que se salda (sin cobrarlo) sale de esa lista,
 * igual que uno cobrado. El modal tiene que mostrarlo saldado: decir "Cobrado"
 * haría creer que entró plata en Caja por ese turno.
 */

const { router } = vi.hoisted(() => ({ router: { push: vi.fn(), refresh: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn(), useToast: () => ({ toast: vi.fn() }) }))
// Los diálogos diferidos se montan de verdad: el de mes / pack es parte de lo que se prueba.
vi.mock('next/dynamic', async () => {
  const { createElement, lazy, Suspense } = await import('react')
  return {
    default: (loader: () => Promise<ComponentType<object>>) => {
      const Loaded = lazy(async () => ({ default: await loader() }))
      return function Dynamic(props: object) {
        return createElement(Suspense, { fallback: null }, createElement(Loaded, props))
      }
    },
  }
})

import { HoyShell } from '@/app/(admin)/dashboard/_components/HoyShell'
import { ChargeCard } from '@/app/(admin)/dashboard/_components/ChargeCard'
import type { HoyCourt } from '@/app/(admin)/dashboard/_components/HoyChargeModal'

afterEach(() => {
  cleanup()
  router.refresh.mockReset()
})

const COURTS: HoyCourt[] = [
  {
    id: 'c1',
    name: 'Cancha 1',
    status: 'online',
    capacity: 10,
    pricing: { rules: [] } as unknown as HoyCourt['pricing'],
  },
]

const EARLIER = {
  id: 'b1',
  courtId: 'c1',
  date: '2026-11-29',
  dayLabel: 'antes de ayer',
  timeStart: '20:00',
  timeEnd: '21:00',
  startsAtMs: Date.parse('2026-11-29T20:00:00-03:00'),
  endsAtMs: Date.parse('2026-11-29T21:00:00-03:00'),
  status: 'completed',
  type: 'fixed',
  abonadoId: 'a1',
  abonadoBillingMode: 'per_session',
  guestName: 'Lucía Méndez',
  playerFirstName: null,
  playerLastName: null,
  priceSnapshot: 6_000_000,
  depositStatus: 'not_required',
  depositAmount: 0,
  totalPaid: 0,
  pending: 6_000_000,
} as unknown as EarlierBooking

const ok = () => vi.fn(async () => ({ success: true as const }))

function settled(
  kind: SettlementRow['kind'],
  paymentOrigin: SettlementRow['paymentOrigin'],
  coveredBookingIds = ['b1'],
) {
  return {
    success: true as const,
    settlement: { id: 's1', kind, paymentOrigin } as SettlementRow,
    coveredBookingIds,
  }
}

function openEarlier(actions: Partial<SlotPanelActions>) {
  const all: SlotPanelActions = {
    chargeDebtAction: ok(),
    completeAndChargeBookingAction: ok(),
    addBookingChargeAction: ok(),
    markNoShowAction: ok(),
    cancelBookingAction: ok() as never,
    editBookingAction: ok() as never,
    getBookingEditDetailAction: ok() as never,
    listRescheduleSlotsAction: ok() as never,
    rescheduleBookingAction: ok() as never,
    getAbonadoBillingOverviewAction: vi.fn(async () => ({
      success: true as const,
      overview: {
        abonadoId: 'a1',
        contactName: 'Lucía Méndez',
        contactPhone: null,
        pricePerSession: 6_000_000,
        billingMode: 'per_session' as const,
        agreedAmount: 0,
        coverage: {
          abonadoId: 'a1',
          billingMode: 'per_session' as const,
          agreedAmount: 0,
          coveredMonths: [],
          remainingPackSessions: 0,
          activePackTotalCredits: 0,
          coveredUpcomingCount: 0,
        },
      },
    })),
    ...actions,
  }
  const shell = (earlier: EarlierBooking[]) => (
    <HoyShell
      bookings={[]}
      earlier={{ bookings: earlier, count: earlier.length, pendingCents: 0 }}
      courts={COURTS}
      daySlots={['08:00']}
      dayIsClosed={false}
      canManageCourts
      serverNowMs={Date.parse('2026-12-01T12:00:00-03:00')}
      cancellationPolicyHours={24}
      actions={all}
    />
  )
  const view = render(shell([EARLIER]))
  fireEvent.click(screen.getByRole('button', { name: /turno no cobrado/ }))
  fireEvent.click(screen.getByRole('button', { name: /Lucía Méndez/ }))
  /** Lo que trae el refresco del servidor. */
  return (earlier: EarlierBooking[]) => view.rerender(shell(earlier))
}

function markAlreadySettled() {
  fireEvent.click(screen.getByRole('button', { name: 'Marcar como saldado' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sí, marcar saldado' }))
}

/** Abre "Gestionar mes / pack" y confirma, cobrando en Caja salvo que ya estuviera saldado. */
async function settlePeriod(opts: { month?: boolean; alreadySettled?: boolean }) {
  fireEvent.click(screen.getByRole('button', { name: 'Gestionar mes / pack' }))
  await screen.findByText(/Saldar o cobrar/)
  if (opts.month) fireEvent.click(screen.getByRole('radio', { name: 'Todo el mes' }))
  if (opts.alreadySettled) {
    fireEvent.click(screen.getByRole('radio', { name: 'Ya estaba saldado' }))
  }
  fireEvent.click(
    screen.getByRole('button', {
      name: opts.alreadySettled ? 'Marcar como saldado' : /^Registrar/,
    }),
  )
}

function expectNotCharged() {
  expect(screen.queryByText('Cobrado ✓')).toBeNull()
  // El resumen de plata tampoco: ni "Cobrado" ni "Cobrado $X".
  expect(screen.queryByText(/^Cobrado( \$.*)?$/)).toBeNull()
}

describe('Hoy — un turno de un día anterior que se salda no se muestra cobrado', () => {
  it('"Marcar como saldado": queda saldado, sin movimiento en Caja', async () => {
    const refreshWith = openEarlier({
      settleBookingsBatchAction: vi.fn(async () => settled('bookings', 'already_settled')),
    })
    router.refresh.mockImplementation(() => refreshWith([]))

    markAlreadySettled()

    expect(await screen.findByText('Saldado (sin movimiento en Caja)')).toBeInTheDocument()
    expect(screen.getByText('Ya estaba saldado, no suma a Caja')).toBeInTheDocument()
    expectNotCharged()
  })

  it('si el refresco llega antes que la respuesta de la acción, también termina saldado', async () => {
    let refreshWith: (earlier: EarlierBooking[]) => void = () => {}
    refreshWith = openEarlier({
      settleBookingsBatchAction: vi.fn(async () => {
        refreshWith([])
        return settled('bookings', 'already_settled')
      }),
    })

    markAlreadySettled()

    expect(await screen.findByText('Saldado (sin movimiento en Caja)')).toBeInTheDocument()
    expectNotCharged()
  })

  it.each([
    ['mes cobrado en Caja', { month: true }, 'monthly', 'caja', 'Saldado · Por mes'],
    ['pack cobrado en Caja', {}, 'pack', 'caja', 'Saldado · Pack de turnos'],
    [
      'pack que ya estaba saldado',
      { alreadySettled: true },
      'pack',
      'already_settled',
      'Saldado (sin movimiento en Caja)',
    ],
  ] as const)('"Gestionar mes / pack" (%s)', async (_name, opts, kind, origin, label) => {
    const refreshWith = openEarlier({
      settleAbonadoPeriodAction: vi.fn(async () => settled(kind, origin)),
    })
    router.refresh.mockImplementation(() => refreshWith([]))

    await settlePeriod(opts)

    expect(await screen.findByText(label)).toBeInTheDocument()
    expectNotCharged()
  })

  it('si el mes o pack no cubrió este turno y después se cobra, sí dice "Cobrado ✓"', async () => {
    const settleAbonadoPeriodAction = vi.fn(async () => settled('pack', 'caja', ['otro']))
    const chargeDebtAction = ok()
    const refreshWith = openEarlier({ settleAbonadoPeriodAction, chargeDebtAction })
    router.refresh.mockImplementation(() => refreshWith([{ ...EARLIER }]))

    await settlePeriod({})
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))

    router.refresh.mockImplementation(() => refreshWith([]))
    const charge = await screen.findByRole('button', { name: /^Cobrar \$/ })
    await waitFor(() => expect(charge).toBeEnabled())
    fireEvent.click(charge)

    expect(await screen.findByText('Cobrado ✓')).toBeInTheDocument()
    expect(chargeDebtAction).toHaveBeenCalledTimes(1)
  })

  it('"Deshacer saldado" y cobrar después: dice "Cobrado ✓"', async () => {
    const voidSettlementAction = ok()
    const chargeDebtAction = ok()
    const refreshWith = openEarlier({
      settleBookingsBatchAction: vi.fn(async () => settled('bookings', 'already_settled')),
      voidSettlementAction,
      getSettlementVoidScopeAction: vi.fn(async () => ({
        success: true as const,
        scope: {
          kind: 'bookings' as const,
          periodStart: null,
          creditsTotal: null,
          linkedCount: 1,
          releasedCount: 1,
          upcomingCount: 0,
        },
      })),
      chargeDebtAction,
    })
    router.refresh.mockImplementation(() => refreshWith([]))
    markAlreadySettled()

    const undo = await screen.findByRole('button', { name: 'Deshacer saldado' })
    await waitFor(() => expect(undo).toBeEnabled())
    router.refresh.mockImplementation(() => refreshWith([{ ...EARLIER }]))
    fireEvent.click(undo)
    await screen.findByText('Solo este turno vuelve a quedar sin saldar.')
    const confirm = screen.getAllByRole('button', { name: 'Deshacer saldado' }).at(-1)!
    fireEvent.click(confirm)
    await waitFor(() => expect(voidSettlementAction).toHaveBeenCalledWith({ settlementId: 's1' }))

    const charge = await screen.findByRole('button', { name: /^Cobrar \$/ })
    await waitFor(() => expect(charge).toBeEnabled())
    router.refresh.mockImplementation(() => refreshWith([]))
    fireEvent.click(charge)

    expect(await screen.findByText('Cobrado ✓')).toBeInTheDocument()
    expect(chargeDebtAction).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/^Saldado/)).toBeNull()
  })
})

describe('"Cobrar varios" — tarjeta de un turno saldado', () => {
  it('dice "Saldado", no "Cobrado ✓"', () => {
    render(
      <ChargeCard
        booking={{ ...EARLIER, pending: 0, settlementId: 's1' }}
        courtName="Cancha 1"
        capacity={10}
        nowMs={Date.parse('2026-12-01T12:00:00-03:00')}
        actions={{} as SlotPanelActions}
        onMutated={() => {}}
        onOpenFull={() => {}}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Saldado')
    expect(screen.queryByText('Cobrado ✓')).toBeNull()
  })
})
