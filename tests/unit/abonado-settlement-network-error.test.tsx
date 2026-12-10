// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { Component, type ReactNode } from 'react'
import type * as NextNavigation from 'next/navigation'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const refresh = vi.fn()
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof NextNavigation>()),
  useRouter: () => ({ refresh }),
}))
const toast = vi.fn()
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { redirect } from 'next/navigation'
import {
  AbonadoSettlementDialog,
  type AbonadoSettlementTarget,
} from '@/app/(admin)/abonados/AbonadoSettlementDialog'
import {
  clearSettlementAttempts,
  discardSettlement,
  sendSettlement,
} from '@/app/(admin)/abonados/unconfirmed-settlements'
import {
  clearChargeAttempts,
  refreshKeepingCharges,
  setChargeAttempt,
} from '@/components/booking/slot-panel/unconfirmed-charges'
import type {
  SettleAbonadoPeriodInput,
  SettlementActionResult,
  SettlementRow,
} from '@/modules/settlements/settlement.types'
import { rejectUncheckedKey } from '@/shared/types/action-result'

/**
 * "Saldar o cobrar" de un turno fijo con la conexión cortada: el saldado entra,
 * la respuesta no vuelve. Antes el error desarmaba la pantalla y al reabrir salía
 * con otra clave: un pack se registraba (y se cobraba) dos veces.
 */
const OK: SettlementActionResult = {
  success: true,
  settlement: {} as SettlementRow,
  coveredBookingIds: [],
}

/** Lo que al cliente le llega cuando el guard redirige por sesión vencida. */
function sessionExpired(): unknown {
  try {
    redirect('/login')
  } catch (err) {
    return err
  }
}

/** Reconoce un reenvío por la clave, como el servidor; sin clave, cada pedido es otro saldado. */
function fakeServer(...answers: Array<'corte' | SettlementActionResult>) {
  const calls: SettleAbonadoPeriodInput[] = []
  const settlements = new Set<string>()
  const action = vi.fn(async (input: SettleAbonadoPeriodInput): Promise<SettlementActionResult> => {
    calls.push(input)
    const answer = answers.shift() ?? OK
    if (answer === 'corte' || answer.success) {
      settlements.add(input.clientIdempotencyKey ?? `sin-clave-${calls.length}`)
    }
    if (answer === 'corte') throw new TypeError('Failed to fetch')
    return answer
  })
  return { action, calls, settlements }
}

/** Lo que hace `error.tsx` del segmento: la pantalla entera se reemplaza. */
class SegmentBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null }
  static getDerivedStateFromError(error: unknown) {
    return { error }
  }
  override render() {
    return this.state.error ? <p>pantalla caída</p> : this.props.children
  }
}

let nextAbonado = 0
/** Un turno fijo distinto por caso: la duda queda guardada por turno fijo. */
function newTarget(billingMode: 'pack' | 'monthly' = 'pack'): AbonadoSettlementTarget {
  nextAbonado += 1
  return {
    abonadoId: `11111111-1111-4111-8111-${String(nextAbonado).padStart(12, '0')}`,
    contactName: 'Equipo de prueba',
    pricePerSession: 10_000_00,
    billingMode,
    agreedAmount: 40_000_00,
  }
}

type Server = ReturnType<typeof fakeServer>

/** Abre el diálogo de cero, como al volver a entrar desde la lista, Hoy o la Grilla. */
function open(server: Server, target: AbonadoSettlementTarget) {
  cleanup()
  const onClose = vi.fn()
  const onSuccess = vi.fn()
  render(
    <SegmentBoundary>
      <AbonadoSettlementDialog
        target={target}
        defaultYearMonth="2031-03"
        settleAction={server.action}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    </SegmentBoundary>,
  )
  return { onClose, onSuccess }
}

const PRIMARY = /^(Registrar|Marcar como saldado|Reintentar)/
const primary = () => screen.getByRole('button', { name: PRIMARY })

/** Carga y manda, o reintenta si lo que se ofrece es reintentar. */
function submit(origin: 'caja' | 'already_settled' = 'caja') {
  const marked = screen.queryByRole('radio', { name: 'Ya estaba saldado' })
  if (origin === 'already_settled' && marked) fireEvent.click(marked)
  fireEvent.click(primary())
}

/** Espera a que el pedido haya vuelto y la pantalla se pueda volver a tocar. */
async function sentTimes(server: Server, n: number) {
  await waitFor(() => expect(server.calls).toHaveLength(n))
  await waitFor(() => {
    const btn = screen.queryByRole('button', { name: PRIMARY })
    if (btn) expect(btn).toBeEnabled()
  })
}

afterEach(() => {
  cleanup()
  refresh.mockClear()
  toast.mockClear()
  clearChargeAttempts()
  clearSettlementAttempts()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Si se llega o no al servidor, que es lo que se mide antes de refrescar. */
function serverReachable(reachable: boolean) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (!reachable) throw new TypeError('Failed to fetch')
      return new Response()
    }),
  )
}

/** Un cobro de un turno que quedó sin respuesta en otra pantalla. */
function chargeInDoubt() {
  setChargeAttempt('b1', {
    key: 'k1',
    charges: [{ amount: 6_000_00, method: 'cash' }],
    total: 6_000_00,
    legs: [],
    owed: 6_000_00,
    sending: false,
    inDoubt: true,
    rejection: null,
  })
}

async function discard() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
  })
}

describe('Saldar o cobrar un turno fijo con la respuesta perdida', () => {
  it.each([
    ['un pack cobrado por Caja', 'pack', 'caja'],
    ['un mes cobrado por Caja', 'monthly', 'caja'],
    ['un pack "Ya estaba saldado"', 'pack', 'already_settled'],
    ['un mes "Ya estaba saldado"', 'monthly', 'already_settled'],
  ] as const)('%s: salir y volver reenvía el mismo, con la misma clave', async (...args) => {
    const [, mode, origin] = args
    const server = fakeServer('corte')
    const target = newTarget(mode)
    open(server, target)
    submit(origin)
    await sentTimes(server, 1)

    open(server, target)
    submit(origin)
    await sentTimes(server, 2)

    expect(server.settlements.size).toBe(1)
    expect(server.calls[1]).toEqual(server.calls[0])
    expect(server.calls[0]!.clientIdempotencyKey).toBeTruthy()
  })

  it('el corte no desarma la pantalla y no deja cargar otra cosa', async () => {
    const server = fakeServer('corte')
    open(server, newTarget())
    submit()
    await sentTimes(server, 1)

    expect(screen.queryByText('pantalla caída')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(
      /no sabemos si el cobro de \$\s?40\.000 a Equipo de prueba entró/,
    )
    expect(screen.getByRole('button', { name: 'Reintentar cobro' })).toBeEnabled()
    expect(screen.queryByRole('radio', { name: 'Todo el mes' })).not.toBeInTheDocument()
  })

  it.each([
    ['pack', 'el pack de 4 turnos de Equipo de prueba'],
    ['monthly', 'el mes de marzo de Equipo de prueba'],
  ] as const)('un "Ya estaba saldado" sin respuesta dice qué %s es', async (mode, what) => {
    const server = fakeServer('corte')
    open(server, newTarget(mode))
    submit('already_settled')
    await sentTimes(server, 1)

    expect(screen.getByRole('alert')).toHaveTextContent(
      `Se cortó la conexión y no sabemos si ${what} entró. Reintentá antes de cargar otra cosa: si ya había entrado, no se registra dos veces.`,
    )
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
  })

  it('el reintento que entra avisa y cierra', async () => {
    const server = fakeServer('corte')
    const target = newTarget()
    open(server, target)
    submit()
    await sentTimes(server, 1)

    const { onClose, onSuccess } = open(server, target)
    submit()
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    expect(onSuccess).toHaveBeenCalledWith(OK)
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Pack de 4 turnos saldado' }),
    )
  })

  it('un rechazo del servidor en el reintento libera la pantalla y se lee', async () => {
    const server = fakeServer('corte', { success: false, error: 'Este turno fijo está cancelado.' })
    const target = newTarget()
    open(server, target)
    submit()
    await sentTimes(server, 1)
    submit()
    await waitFor(() => expect(server.calls).toHaveLength(2))

    expect(await screen.findByText('Este turno fijo está cancelado.')).toBeInTheDocument()
    expect(primary()).toBeEnabled()
    expect(screen.getByRole('radio', { name: 'Todo el mes' })).toBeInTheDocument()
  })

  it('un reintento rechazado sin mirar la clave conserva la duda', async () => {
    const server = fakeServer('corte', rejectUncheckedKey('Esperá unos segundos.'))
    const target = newTarget()
    open(server, target)
    submit()
    await sentTimes(server, 1)
    submit()
    await sentTimes(server, 2)

    expect(screen.getByText('Esperá unos segundos.')).toBeInTheDocument()
    submit()
    await sentTimes(server, 3)
    expect(new Set(server.calls.map((c) => c.clientIdempotencyKey)).size).toBe(1)
  })

  it('"Descartar" está desde el primer corte, refresca y lo siguiente va con otra clave', async () => {
    const server = fakeServer('corte')
    const target = newTarget()
    const { onClose } = open(server, target)
    submit()
    await sentTimes(server, 1)

    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(onClose).toHaveBeenCalled()
    expect(refresh).toHaveBeenCalled()

    open(server, target)
    submit()
    await sentTimes(server, 2)
    expect(server.calls[1]!.clientIdempotencyKey).not.toBe(server.calls[0]!.clientIdempotencyKey)
  })

  it('sin red "Descartar" no descarta y dice por qué', async () => {
    const server = fakeServer('corte')
    const { onClose } = open(server, newTarget())
    submit()
    await sentTimes(server, 1)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    await discard()

    expect(screen.getByText('Sin conexión: descartalo cuando vuelva.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar cobro' })).toBeEnabled()
    expect(onClose).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
  })

  it.each([
    ['sin camino al servidor no descarta', false],
    ['con respuesta descarta y refresca', true],
  ])('habiendo un cobro de turno en duda, %s', async (_name, reachable) => {
    const server = fakeServer('corte')
    const { onClose } = open(server, newTarget())
    submit()
    await sentTimes(server, 1)
    chargeInDoubt()
    serverReachable(reachable)

    await discard()

    expect(onClose).toHaveBeenCalledTimes(reachable ? 1 : 0)
    expect(refresh).toHaveBeenCalledTimes(reachable ? 1 : 0)
    expect(screen.queryByText('Sin conexión: descartalo cuando vuelva.') === null).toBe(reachable)
  })

  it.each([false, true])(
    'el refresco de Hoy cuida un saldado en duda (hay camino al servidor: %s)',
    async (reachable) => {
      const server = fakeServer('corte')
      open(server, newTarget())
      submit()
      await sentTimes(server, 1)
      serverReachable(reachable)
      const reload = vi.fn()

      await act(async () => refreshKeepingCharges(reload))

      expect(reload).toHaveBeenCalledTimes(reachable ? 1 : 0)
    },
  )

  it('un rechazo en el primer envío no deja ninguna duda', async () => {
    const server = fakeServer({ success: false, error: 'Ese mes ya está cubierto.' })
    const target = newTarget('monthly')
    open(server, target)
    submit()
    await sentTimes(server, 1)

    open(server, target)
    expect(primary()).toHaveTextContent(/^Registrar/)
  })

  it('una sesión vencida redirige: no se muestra como corte', async () => {
    const server = fakeServer()
    server.action.mockRejectedValueOnce(sessionExpired())
    vi.spyOn(console, 'error').mockImplementation(() => {})
    open(server, newTarget())
    submit()

    expect(await screen.findByText('pantalla caída')).toBeInTheDocument()
    vi.mocked(console.error).mockRestore()
  })

  it('una sesión vencida en el reintento no olvida la duda', async () => {
    const server = fakeServer('corte')
    const target = newTarget()
    open(server, target)
    submit()
    await sentTimes(server, 1)
    server.action.mockRejectedValueOnce(sessionExpired())
    vi.spyOn(console, 'error').mockImplementation(() => {})
    submit()
    expect(await screen.findByText('pantalla caída')).toBeInTheDocument()

    open(server, target)
    submit()
    await sentTimes(server, 2)

    expect(server.calls[1]).toEqual(server.calls[0])
  })

  it('"Descartar" no borra un reintento que salió mientras comprobaba la conexión', async () => {
    const server = fakeServer('corte', 'corte')
    const target = newTarget()
    const { onClose } = open(server, target)
    submit()
    await sentTimes(server, 1)
    chargeInDoubt()
    let answer!: () => void
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (answer = () => resolve(new Response())))),
    )
    await discard()
    submit()
    await sentTimes(server, 2)

    await act(async () => answer())

    expect(onClose).not.toHaveBeenCalled()
    submit()
    await sentTimes(server, 3)
    expect(new Set(server.calls.map((c) => c.clientIdempotencyKey)).size).toBe(1)
  })

  it('con un envío en camino no sale otro ni se puede descartar', async () => {
    const input: SettleAbonadoPeriodInput = {
      abonadoId: newTarget().abonadoId,
      kind: 'pack',
      creditsTotal: 4,
      paymentOrigin: 'already_settled',
      amount: 0,
    }
    let release!: (res: SettlementActionResult) => void
    const request = vi.fn(() => new Promise<SettlementActionResult>((r) => (release = r)))
    const first = sendSettlement(input, request)
    const done = vi.fn()

    discardSettlement(input.abonadoId, done, vi.fn())
    const second = sendSettlement(input, request)

    expect(done).not.toHaveBeenCalled()
    expect(request).toHaveBeenCalledTimes(1)
    release(OK)
    expect(await first).toMatchObject({ res: OK })
    expect(await second).toBeNull()
  })
})
