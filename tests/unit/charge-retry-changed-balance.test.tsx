// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn(), push: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
// El diálogo de Cuentas importa sus acciones en vez de recibirlas.
vi.mock('@/app/(admin)/caja/deudas/actions', () => ({
  chargeDebtAction: vi.fn(),
  writeOffBookingAction: vi.fn(),
  undoWriteOffAction: vi.fn(),
}))
vi.mock('@/app/(admin)/caja/cantina/actions', () => ({ settleTabAction: vi.fn() }))
vi.mock('@/app/(admin)/torneos/actions', () => ({ registerInscriptionPaymentAction: vi.fn() }))

import { chargeDebtAction } from '@/app/(admin)/caja/deudas/actions'
import { StreetMoneyChargeDialog } from '@/app/(admin)/caja/deudas/StreetMoneyChargeDialog'
import { CobrarVariosDialog } from '@/app/(admin)/dashboard/_components/CobrarVariosDialog'
import type { HoyCourt } from '@/app/(admin)/dashboard/_components/HoyChargeModal'
import { HoyShell } from '@/app/(admin)/dashboard/_components/HoyShell'
import BookingCharges from '@/app/(admin)/reservas/[id]/BookingCharges'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import {
  getChargeAttempt,
  setChargeAttempt,
} from '@/components/booking/slot-panel/unconfirmed-charges'
import { toast } from '@/hooks/use-toast'
import type { BoardBooking } from '@/lib/dashboard/today-board'
import type { StreetMoneyRow } from '@/modules/cashflow/street-money.service'
import { rejectChangedBalance } from '@/shared/types/action-result'

/**
 * Un reintento que nunca había entrado y llega cuando el turno ya debe otra cosa (lo
 * cobraron desde otro dispositivo) no se anota: el reintento dice cuánto faltaba, y
 * ante el rechazo la pantalla se relee y el motivo queda en un aviso.
 */

const NOW_MS = Date.parse('2026-09-18T00:05:00Z') // 21:05 ART
const REASON = 'No anotamos este reintento: el saldo del turno cambió.'

const COURTS: HoyCourt[] = [
  {
    id: 'c1',
    name: 'Cancha 1',
    status: 'online',
    capacity: 10,
    pricing: { rules: [] } as unknown as HoyCourt['pricing'],
  },
]

/** Turno ya jugado y sin cobrar: $ 60.000, 10 jugadores. */
const ENDED = {
  id: 'b1',
  courtId: 'c1',
  date: '2026-09-17',
  timeStart: '20:00',
  timeEnd: '21:00',
  startsAtMs: Date.parse('2026-09-17T23:00:00Z'),
  endsAtMs: Date.parse('2026-09-18T00:00:00Z'),
  status: 'confirmed',
  type: 'spontaneous',
  guestName: 'Lucía Méndez',
  playerFirstName: null,
  playerLastName: null,
  priceSnapshot: 6_000_000,
  depositStatus: 'not_required',
  depositAmount: 0,
  totalPaid: 0,
  pending: 6_000_000,
} as BoardBooking

type Sent = {
  expectedPendingCents?: number
  expectedPaidCents?: number
  clientIdempotencyKey?: string
}

/** El primer envío se pierde sin entrar; el reintento llega con el saldo cambiado. */
function changedBalanceServer() {
  const sent: Sent[] = []
  const action = vi.fn(async (input: Sent) => {
    sent.push(input)
    if (sent.length === 1) throw new TypeError('Failed to fetch')
    return rejectChangedBalance(REASON)
  })
  return { action: action as never, sent }
}

function chargeActions(action: never, overrides: Partial<SlotPanelActions> = {}): SlotPanelActions {
  const ok = vi.fn(async () => ({ success: true as const }))
  return {
    chargeDebtAction: action,
    completeAndChargeBookingAction: action,
    addBookingChargeAction: action,
    markNoShowAction: ok,
    ...overrides,
  }
}

function shell(actions: SlotPanelActions, bookings: BoardBooking[]) {
  return (
    <HoyShell
      bookings={bookings}
      earlier={{ bookings: [], count: 0, pendingCents: 0 }}
      courts={COURTS}
      daySlots={[]}
      dayIsClosed={false}
      canManageCourts
      serverNowMs={NOW_MS}
      cancellationPolicyHours={24}
      actions={actions}
    />
  )
}

const findRetry = () => screen.findByRole('button', { name: /^Reintentar cobro de/ })
const retryButton = () => screen.queryByRole('button', { name: /^Reintentar cobro de/ })

async function retryOnce() {
  const retry = await findRetry()
  await waitFor(() => expect(retry).toBeEnabled())
  fireEvent.click(retry)
}

async function payOnePlayerAndRetry() {
  fireEvent.click(await screen.findByRole('radio', { name: 'Por jugador' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Pagó uno/ }))
  await retryOnce()
}

const notice = (title: string = REASON) => ({
  title,
  description: 'Lucía Méndez · 20:00',
  variant: 'destructive',
})

beforeEach(() => {
  vi.clearAllMocks()
  // La comprobación de que hay camino al servidor antes de refrescar.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response()),
  )
})
afterEach(cleanup)

describe('reintento de un cobro de turno con el saldo cambiado', () => {
  it('Hoy: solo el reintento dice cuánto faltaba; rechazado, avisa una vez y relee', async () => {
    const server = changedBalanceServer()
    const view = render(shell(chargeActions(server.action), [ENDED]))
    fireEvent.click(screen.getAllByRole('button', { name: /Lucía Méndez/ })[0]!)
    await payOnePlayerAndRetry()

    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(server.sent[0]).not.toHaveProperty('expectedPendingCents')
    expect(server.sent[0]).not.toHaveProperty('expectedPaidCents')
    expect(server.sent[1]).toMatchObject({
      expectedPendingCents: 6_000_000,
      expectedPaidCents: 0,
      clientIdempotencyKey: server.sent[0]!.clientIdempotencyKey,
    })
    expect(retryButton()).toBeNull()
    expect(getChargeAttempt('b1')).toBeNull()

    // El otro dispositivo había cobrado todo: el turno se va de la lista y el motivo
    // no se repite.
    view.rerender(shell(chargeActions(server.action), []))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(vi.mocked(toast).mock.calls).toEqual([[notice()]])
  })

  it('"Cobrar varios": avisa nombrando el turno y pide los datos nuevos', async () => {
    const server = changedBalanceServer()
    const onMutated = vi.fn()
    const onClose = vi.fn()
    render(
      <CobrarVariosDialog
        bookings={[ENDED]}
        courts={COURTS}
        nowMs={NOW_MS}
        actions={chargeActions(server.action)}
        onMutated={onMutated}
        onOpenBooking={vi.fn()}
        onClose={onClose}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Pagó uno/ }))
    await retryOnce()

    await waitFor(() => expect(onMutated).toHaveBeenCalledTimes(1))
    expect(toast).toHaveBeenCalledExactlyOnceWith(notice())
    expect(retryButton()).toBeNull()
    // Los datos pueden no cambiar nunca: la salida no queda trabada.
    await waitFor(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
      expect(onClose).toHaveBeenCalled()
    })
  })

  it('/reservas/[id]: avisa, cierra el formulario viejo y relee', async () => {
    const server = changedBalanceServer()
    render(
      <BookingCharges
        booking={ENDED}
        charges={[]}
        chargesTotal={0}
        actions={{ ...chargeActions(server.action), settleTabAction: vi.fn() }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar cobro' }))
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar/ }))
    await retryOnce()

    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))
    expect(toast).toHaveBeenCalledExactlyOnceWith(notice())
    expect(retryButton()).toBeNull()
    expect(screen.getByRole('button', { name: '+ Agregar cobro' })).toBeInTheDocument()
  })

  // Los datos pueden refrescarse solos entre el corte y el reintento (sondeo de la
  // Grilla, volver a abrir el turno): lo que viaja es lo del primer envío.
  it('si el saldo ya se actualizó en pantalla, el reintento manda lo del primer envío', async () => {
    const server = changedBalanceServer()
    const actions = { ...chargeActions(server.action), settleTabAction: vi.fn() }
    const screenFor = (booking: BoardBooking) => (
      <BookingCharges booking={booking} charges={[]} chargesTotal={0} actions={actions} />
    )
    const view = render(screenFor(ENDED))
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar cobro' }))
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar/ }))
    await findRetry()

    view.rerender(screenFor({ ...ENDED, totalPaid: 3_000_000, pending: 3_000_000 }))
    await retryOnce()

    await waitFor(() => expect(server.sent).toHaveLength(2))
    expect(server.sent[1]).toMatchObject({
      expectedPendingCents: 6_000_000,
      expectedPaidCents: 0,
    })
  })

  it('con consumos anotados: el aviso dice que eso sí quedó cobrado', async () => {
    const server = changedBalanceServer()
    const settleTabAction = vi.fn(async () => ({ success: true as const, total: 500_000 }))
    setChargeAttempt('b1', {
      key: 'k1',
      charges: [{ amount: 6_000_000, method: 'cash' }],
      total: 6_000_000,
      legs: [{ tabId: 't1', total: 500_000, key: 'leg-1', method: 'cash' }],
      owed: 6_000_000,
      sending: false,
      inDoubt: true,
      rejection: null,
    })
    // El primero ya se había perdido: acá el envío es directamente el reintento.
    server.sent.push({})
    render(
      <BookingCharges
        booking={ENDED}
        charges={[]}
        chargesTotal={0}
        actions={{ ...chargeActions(server.action), settleTabAction }}
      />,
    )
    await retryOnce()

    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1))
    expect(vi.mocked(toast).mock.calls[0]![0].title).toMatch(
      /^Lo anotado ya quedó cobrado \(\$\s5\.000\)\. No anotamos este reintento/,
    )
  })

  it('Caja › Cuentas: avisa, cierra la ventana y relee la lista', async () => {
    const row: StreetMoneyRow = {
      origin: 'booking',
      refId: '11111111-1111-4111-8111-111111111111',
      debtorName: 'Martina Sosa',
      pendingCents: 1_200_000,
      paidCents: 0,
      since: new Date('2026-09-17T23:00:00Z'),
      courtName: 'Cancha 1',
      date: '2026-09-17',
      timeStart: '20:00',
      timeEnd: '21:00',
      playerId: null,
      contactPhone: null,
    }
    vi.mocked(chargeDebtAction)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(rejectChangedBalance(REASON))
    const onClose = vi.fn()
    const view = render(<StreetMoneyChargeDialog row={row} onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: /^Cobrar todo en efectivo/ }))
    const retry = await screen.findByRole('button', { name: 'Reintentar cobro' })
    await waitFor(() => expect(retry).toBeEnabled())
    // Aunque a la ventana le llegue la fila ya actualizada, viaja la del primer envío.
    view.rerender(
      <StreetMoneyChargeDialog
        row={{ ...row, pendingCents: 600_000, paidCents: 600_000 }}
        onClose={onClose}
      />,
    )
    fireEvent.click(retry)

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    const [first, second] = vi.mocked(chargeDebtAction).mock.calls.map(([input]) => input)
    expect(first).not.toHaveProperty('expectedPendingCents')
    expect(second).toEqual({ ...first, expectedPendingCents: 1_200_000, expectedPaidCents: 0 })
    expect(router.refresh).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: REASON,
      description: 'Martina Sosa',
      variant: 'destructive',
    })
  })
})
