// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentType } from 'react'
import type { EarlierBooking } from '@/components/dashboard/CourtBoard'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import type { SettlementRow } from '@/modules/settlements/settlement.types'

/**
 * Un turno de "turnos no cobrados" que se salda (sin cobrarlo) sale de esa lista,
 * igual que uno cobrado. El modal tiene que mostrarlo saldado: decir "Cobrado"
 * haría creer que entró plata en Caja por ese turno. Y si sale sin que el modal
 * sepa por qué, tampoco puede afirmar que se cobró.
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
  dayLabel: 'dom 29 de noviembre',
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

function openEarlier(actions: Partial<SlotPanelActions>, booking: EarlierBooking = EARLIER) {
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
  const view = render(shell([booking]))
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
  // El primer test que lo abre paga la carga diferida del diálogo: con la máquina
  // ocupada pasa del segundo que espera `findBy` por defecto.
  await screen.findByText(/Saldar o cobrar/, undefined, { timeout: 5000 })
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

/** El turno salió de la lista y el modal no sabe cómo: avisa, sin montos ni acciones. */
async function expectUnconfirmed(gridDay = 'del dom 29 de noviembre') {
  expect(await screen.findByText('Ya no figura como no cobrado')).toBeInTheDocument()
  expect(
    screen.getByText(`No podemos confirmar cómo se cerró. Revisalo en la Grilla ${gridDay}.`),
  ).toBeInTheDocument()
  expectNotCharged()
  expect(screen.getByRole('dialog')).not.toHaveTextContent('$')
  for (const name of [/^Cobrar/, 'Marcar como saldado', 'No pagó', 'Gestionar mes / pack']) {
    expect(screen.queryByRole('button', { name })).toBeNull()
  }
  expect(screen.getByRole('button', { name: 'Listo' })).toBeInTheDocument()
}

/** La respuesta de la acción se pierde: pudo haber entrado igual en el servidor. */
const responseLost = () =>
  vi.fn(async (): Promise<never> => {
    throw new TypeError('Failed to fetch')
  })

/** El diálogo queda abierto avisando que no se sabe si se hizo: se vuelve atrás. */
async function dismissUnconfirmedDialog() {
  await screen.findByText(/No pudimos confirmar si se hizo/)
  fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
}

const otherPack = () => vi.fn(async () => settled('pack', 'caja', ['otro']))

/** Registra un pack que no cubre este turno: refresca la pantalla sin haberlo tocado. */
async function settleOtherSessions(refreshWith: (earlier: EarlierBooking[]) => void) {
  router.refresh.mockImplementation(() => refreshWith([]))
  await settlePeriod({})
}

async function enabledButton(name: RegExp) {
  const button = await screen.findByRole('button', { name })
  await waitFor(() => expect(button).toBeEnabled())
  return button
}

const CHARGE = /^Cobrar \$/

function writeOff() {
  fireEvent.click(screen.getByRole('button', { name: 'No pagó' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sí, no pagó' }))
}

describe('Hoy — un turno de un día anterior que se va sin cobro confirmado', () => {
  it('si el turno era de ayer, el aviso lo nombra así', async () => {
    const refreshWith = openEarlier({}, { ...EARLIER, dayLabel: 'ayer' })

    act(() => refreshWith([]))

    await expectUnconfirmed('de ayer')
  })

  it('lo saldó otro dispositivo y una acción de acá que no lo cubre refresca', async () => {
    const refreshWith = openEarlier({ settleAbonadoPeriodAction: otherPack() })

    await settleOtherSessions(refreshWith)

    await expectUnconfirmed()
  })

  it('"Marcar como saldado" pierde la respuesta y después un pack no lo cubre', async () => {
    const refreshWith = openEarlier({
      settleBookingsBatchAction: responseLost(),
      settleAbonadoPeriodAction: otherPack(),
    })
    markAlreadySettled()
    await dismissUnconfirmedDialog()

    await settleOtherSessions(refreshWith)

    await expectUnconfirmed()
  })

  it('"No pagó" pierde la respuesta y después un pack no lo cubre', async () => {
    const refreshWith = openEarlier({
      writeOffBookingAction: responseLost(),
      undoWriteOffAction: ok(),
      settleAbonadoPeriodAction: otherPack(),
    })
    writeOff()
    await dismissUnconfirmedDialog()

    await settleOtherSessions(refreshWith)

    await expectUnconfirmed()
  })

  it('se cobra una parte acá y el resto se salda desde otro dispositivo', async () => {
    const chargeDebtAction = ok()
    const refreshWith = openEarlier({ chargeDebtAction })
    router.refresh.mockImplementation(() => refreshWith([]))
    fireEvent.click(screen.getByRole('radio', { name: 'Por equipo' }))

    fireEvent.click(await enabledButton(/^Cobrar .* al Equipo 1$/))

    await expectUnconfirmed()
    expect(chargeDebtAction).toHaveBeenCalledTimes(1)
  })

  it('reintentar un cobro parcial cortado no vale como pago total aunque ya cubra lo que falta', async () => {
    const chargeDebtAction = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ success: true })
    const refreshWith = openEarlier({ chargeDebtAction })
    router.refresh.mockImplementation(() => refreshWith([]))
    fireEvent.click(screen.getByRole('radio', { name: 'Por equipo' }))
    fireEvent.click(await enabledButton(/^Cobrar .* al Equipo 1$/))
    await enabledButton(/^Reintentar cobro de/)
    // La mitad había entrado: un refresco trae el turno debiendo el resto.
    act(() => refreshWith([{ ...EARLIER, totalPaid: 3_000_000, pending: 3_000_000 }]))

    fireEvent.click(await enabledButton(/^Reintentar cobro de/))

    await expectUnconfirmed()
    expect(chargeDebtAction).toHaveBeenCalledTimes(2)
  })
})

describe('Hoy — un turno de un día anterior que se termina de cobrar acá', () => {
  async function expectCharged() {
    expect(await screen.findByText('Cobrado ✓')).toBeInTheDocument()
    expect(screen.queryByText('Ya no figura como no cobrado')).toBeNull()
  }

  it('todo junto: "Cobrado ✓" con el resumen de lo cobrado', async () => {
    const refreshWith = openEarlier({})
    router.refresh.mockImplementation(() => refreshWith([]))

    fireEvent.click(await enabledButton(CHARGE))

    await expectCharged()
    expect(screen.getByRole('dialog')).toHaveTextContent(/Cobrado\$\s60\.000/)
  })

  it('por equipos, uno y después el otro: "Cobrado ✓"', async () => {
    const chargeDebtAction = ok()
    const refreshWith = openEarlier({ chargeDebtAction })
    router.refresh.mockImplementation(() =>
      refreshWith([{ ...EARLIER, totalPaid: 3_000_000, pending: 3_000_000 }]),
    )
    fireEvent.click(screen.getByRole('radio', { name: 'Por equipo' }))
    fireEvent.click(await enabledButton(/^Cobrar .* al Equipo 1$/))
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))

    router.refresh.mockImplementation(() => refreshWith([]))
    fireEvent.click(await enabledButton(/^Cobrar .* al Equipo 2$/))

    await expectCharged()
    expect(chargeDebtAction).toHaveBeenCalledTimes(2)
  })

  it('con consumos anotados: "Cobrado ✓"', async () => {
    const settleTabAction = ok()
    const refreshWith = openEarlier({
      listBookingConsumosAction: vi.fn(async () => ({
        success: true as const,
        consumos: [{ tabId: 't1', totalAmount: 200_000, items: [{ name: 'Agua', qty: 1 }] }],
      })),
      settleTabAction: settleTabAction as never,
      cancelTabAction: ok() as never,
    })
    router.refresh.mockImplementation(() => refreshWith([]))
    await screen.findByText(/Agua/)

    fireEvent.click(await enabledButton(CHARGE))

    await expectCharged()
    expect(settleTabAction).toHaveBeenCalledTimes(1)
  })

  it('reintentando un cobro que se había cortado: "Cobrado ✓"', async () => {
    const chargeDebtAction = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ success: true })
    const refreshWith = openEarlier({ chargeDebtAction })
    router.refresh.mockImplementation(() => refreshWith([]))
    fireEvent.click(await enabledButton(CHARGE))

    fireEvent.click(await enabledButton(/^Reintentar cobro de/))

    await expectCharged()
    expect(chargeDebtAction).toHaveBeenCalledTimes(2)
  })

  it('si sale de la lista antes de que llegue la respuesta, el aviso se corrige', async () => {
    let answer: () => void = () => {}
    const refreshWith = openEarlier({
      chargeDebtAction: vi.fn(
        () =>
          new Promise<{ success: true }>((resolve) => {
            answer = () => resolve({ success: true })
          }),
      ),
    })
    fireEvent.click(await enabledButton(CHARGE))

    try {
      act(() => refreshWith([]))
      await expectUnconfirmed()
    } finally {
      // Siempre se responde: una acción colgada traba las transiciones de los tests siguientes.
      await act(async () => answer())
    }
    await expectCharged()
  })

  it('"No pagó" confirmado sigue diciendo "No pagó", sin aviso', async () => {
    const refreshWith = openEarlier({
      writeOffBookingAction: vi.fn(async () => ({ success: true as const, amount: 6_000_000 })),
      undoWriteOffAction: ok(),
    })
    router.refresh.mockImplementation(() => refreshWith([]))

    writeOff()

    expect(await screen.findByText(/^No pagó \$\s60\.000$/)).toBeInTheDocument()
    expect(screen.queryByText('Ya no figura como no cobrado')).toBeNull()
    expect(screen.queryByText('Cobrado ✓')).toBeNull()
    // El resumen dice "Cobrado $0": lo que faltaba no pasa a cobrado.
    expect(screen.getByRole('dialog')).toHaveTextContent(/Cobrado\$\s0(?!\d)/)
  })

  it('un "No pagó" que otro puesto deshizo no pisa el cobro posterior de acá', async () => {
    const refreshWith = openEarlier({
      writeOffBookingAction: vi.fn(async () => ({ success: true as const, amount: 6_000_000 })),
      undoWriteOffAction: ok(),
      settleAbonadoPeriodAction: otherPack(),
    })
    router.refresh.mockImplementation(() => refreshWith([]))
    writeOff()
    await screen.findByText(/^No pagó \$/)

    // Lo deshicieron desde otro puesto: el refresco siguiente lo vuelve a traer debiendo.
    router.refresh.mockImplementation(() => refreshWith([{ ...EARLIER }]))
    await enabledButton(/^Gestionar mes/)
    await settlePeriod({})
    const charge = await enabledButton(CHARGE)
    router.refresh.mockImplementation(() => refreshWith([]))
    fireEvent.click(charge)

    await expectCharged()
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
