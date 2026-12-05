// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { HoyChargeModal } from '@/app/(admin)/dashboard/_components/HoyChargeModal'
import BookingCharges from '@/app/(admin)/reservas/[id]/BookingCharges'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type {
  SettlementVoidScope,
  SettlementVoidScopeResult,
} from '@/modules/settlements/settlement.types'

/**
 * "Deshacer saldado" vive en el ⋯ del modal de cobro (Hoy y Grilla) y en el
 * detalle de la reserva. En los dos la confirmación tiene que decir qué se lleva
 * la anulación ANTES de dejar confirmar. El texto de cada caso se afirma en
 * `undo-settlement-copy.test.ts`; acá, que las dos pantallas lo muestren.
 */
type GetScope = NonNullable<SlotPanelActions['getSettlementVoidScopeAction']>

const SETTLEMENT_ID = '33333333-3333-4333-8333-333333333333'

/** Turno de diciembre cubierto por el acuerdo de noviembre (se reprogramó). */
const BOOKING: GridBooking = {
  id: '11111111-1111-4111-8111-111111111111',
  courtId: '22222222-2222-4222-8222-222222222222',
  date: '2026-12-02',
  timeStart: '19:00',
  timeEnd: '20:00',
  status: 'confirmed',
  type: 'fixed',
  guestName: 'Juan Pérez',
  playerFirstName: null,
  playerLastName: null,
  priceSnapshot: 10_000_00,
  depositStatus: 'not_required',
  depositAmount: 0,
  totalPaid: 0,
  pending: 0,
  settlementId: SETTLEMENT_ID,
  settlementKind: 'monthly',
  settlementOrigin: 'already_settled',
}

const MONTH: SettlementVoidScope = {
  kind: 'monthly',
  periodStart: '2026-11-01',
  creditsTotal: null,
  linkedCount: 4,
  releasedCount: 4,
  upcomingCount: 2,
}

const EVENT: SettlementVoidScope = {
  kind: 'bookings',
  periodStart: null,
  creditsTotal: null,
  linkedCount: 3,
  releasedCount: 3,
  upcomingCount: 3,
}

const scopeOk = (scope: SettlementVoidScope) =>
  vi.fn<GetScope>(async () => ({ success: true, scope }))

function makeActions(overrides: Partial<SlotPanelActions>): SlotPanelActions {
  return {
    chargeDebtAction: vi.fn(async () => ({ success: true as const })),
    completeAndChargeBookingAction: vi.fn(async () => ({ success: true as const })),
    addBookingChargeAction: vi.fn(async () => ({ success: true as const })),
    markNoShowAction: vi.fn(async () => ({ success: true as const })),
    ...overrides,
  }
}

const voidOk = () => vi.fn(async () => ({ success: true as const }))

function renderModal(actions: Partial<SlotPanelActions>, onMutated = vi.fn()) {
  render(
    <HoyChargeModal
      booking={BOOKING}
      courtName="Cancha 1"
      courts={[]}
      dayBookings={[]}
      daySlots={[]}
      nowMs={Date.now()}
      isRefreshing={false}
      onClose={vi.fn()}
      onMutated={onMutated}
      hasEnded={false}
      actions={makeActions(actions)}
    />,
  )
}

function renderDetail(actions: Partial<SlotPanelActions>) {
  render(
    <BookingCharges
      booking={BOOKING}
      charges={[]}
      chargesTotal={0}
      actions={{ settleTabAction: vi.fn(), ...makeActions(actions) }}
    />,
  )
}

/**
 * En el modal de cobro "Deshacer saldado" es un ítem del ⋯ del turno (Radix abre con
 * pointerdown + click, el menú va en un portal); en el detalle de la reserva es un botón.
 */
const openUndo = () => {
  const more = screen.queryByRole('button', { name: 'Más acciones del turno' })
  if (more) {
    fireEvent.pointerDown(more)
    fireEvent.click(more)
    fireEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Deshacer saldado' }),
    )
    return
  }
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer saldado' }))
}

afterEach(cleanup)

describe.each([
  ['modal de cobro (Hoy y Grilla)', renderModal],
  ['detalle de la reserva', renderDetail],
])('Deshacer saldado — %s', (_surface, renderSurface) => {
  it('con un mes dice que se va entero y confirma sobre ese saldado', async () => {
    const getScope = scopeOk(MONTH)
    const voidAction = voidOk()
    renderSurface({ voidSettlementAction: voidAction, getSettlementVoidScopeAction: getScope })

    openUndo()
    const dialog = await screen.findByRole('dialog', { name: 'Deshacer el mes completo' })
    expect(dialog).toHaveTextContent(
      'Se deshace todo noviembre 2026 de este turno fijo. No se puede deshacer una sola fecha.',
    )
    expect(dialog).toHaveTextContent(
      'Vuelven a quedar sin saldar 4 turnos. De esos, 2 todavía no se jugaron.',
    )
    expect(getScope).toHaveBeenCalledWith({ settlementId: SETTLEMENT_ID })
    expect(voidAction).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Deshacer todo el mes' }))
    await waitFor(() => expect(voidAction).toHaveBeenCalledWith({ settlementId: SETTLEMENT_ID }))
  })

  it('con turnos marcados juntos dice cuántos son', async () => {
    renderSurface({
      voidSettlementAction: voidOk(),
      getSettlementVoidScopeAction: scopeOk(EVENT),
    })

    openUndo()
    const dialog = await screen.findByRole('dialog', {
      name: 'Deshacer saldado de varios turnos',
    })
    expect(dialog).toHaveTextContent('Se marcaron 3 turnos juntos. No se puede deshacer uno solo.')
    expect(within(dialog).getByRole('button', { name: 'Deshacer 3 turnos' })).toBeEnabled()
  })

  it('mientras revisa qué se va a deshacer no deja confirmar', async () => {
    let resolve!: (value: SettlementVoidScopeResult) => void
    const getScope = vi.fn<GetScope>(() => new Promise((r) => (resolve = r)))
    const voidAction = voidOk()
    renderSurface({ voidSettlementAction: voidAction, getSettlementVoidScopeAction: getScope })

    openUndo()
    const dialog = await screen.findByRole('dialog', { name: 'Deshacer saldado' })
    expect(dialog).toHaveTextContent('Revisando qué se va a deshacer…')
    const confirm = within(dialog).getByRole('button', { name: 'Deshacer saldado' })
    expect(confirm).toBeDisabled()
    fireEvent.click(confirm)
    expect(voidAction).not.toHaveBeenCalled()

    resolve({ success: true, scope: MONTH })
    expect(await screen.findByRole('button', { name: 'Deshacer todo el mes' })).toBeInTheDocument()
  })

  it.each<[string, GetScope, string]>([
    [
      'el servidor rechaza',
      async () => ({ success: false, error: 'Este saldado ya fue anulado.' }),
      'Este saldado ya fue anulado.',
    ],
    [
      'se corta la red',
      async () => {
        throw new TypeError('Failed to fetch')
      },
      'No pudimos revisar qué se va a deshacer. Cerrá y probá de nuevo.',
    ],
  ])('si %s muestra el motivo y no deja confirmar', async (_case, getScope, message) => {
    renderSurface({ voidSettlementAction: voidOk(), getSettlementVoidScopeAction: getScope })

    openUndo()
    const dialog = await screen.findByRole('dialog', { name: 'Deshacer saldado' })
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message)
    expect(within(dialog).getByRole('button', { name: 'Deshacer saldado' })).toBeDisabled()
  })

  it('sin la lectura de qué se deshace no ofrece el botón', () => {
    renderSurface({ voidSettlementAction: voidOk() })
    expect(screen.queryByRole('button', { name: 'Deshacer saldado' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Deshacer saldado' })).toBeNull()
  })
})
