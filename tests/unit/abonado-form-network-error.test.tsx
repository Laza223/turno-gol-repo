// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { Component, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { redirect } from 'next/navigation'
import AbonadoForm, {
  type PreviewAbonadoSlotsAction,
  type SubmitNewAbonadoAction,
} from '@/app/(admin)/abonados/nuevo/AbonadoForm'
import type { NewAbonadoState } from '@/app/(admin)/abonados/nuevo/actions'

/**
 * /abonados/nuevo con la conexión cortada al confirmar: el alta entra, la
 * respuesta no vuelve. Antes el error desarmaba la pantalla, el formulario se
 * perdía con la clave y al cargarlo de nuevo la vista previa decía "ya existe".
 */
const COURTS = [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'Cancha A' }]

class SegmentBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null }
  static getDerivedStateFromError(error: unknown) {
    return { error }
  }
  override render() {
    return this.state.error ? <p>pantalla caída</p> : this.props.children
  }
}

function fakeSubmit(...answers: Array<'corte' | NewAbonadoState>) {
  const calls: Record<string, string>[] = []
  const action = vi.fn<SubmitNewAbonadoAction>(async (_prev, formData) => {
    calls.push(Object.fromEntries(formData) as Record<string, string>)
    const answer = answers.shift() ?? { status: 'idle' as const }
    if (answer === 'corte') throw new TypeError('Failed to fetch')
    return answer
  })
  return { action, calls }
}

const freeDates: PreviewAbonadoSlotsAction = async () => ({
  success: true,
  dates: ['2031-03-03', '2031-03-10'],
  conflicts: [],
})

function renderForm(submitAction: SubmitNewAbonadoAction, previewAction = freeDates) {
  render(
    <SegmentBoundary>
      <AbonadoForm
        courts={COURTS}
        submitAction={submitAction}
        previewAction={previewAction}
        searchPlayersAction={vi.fn(async () => ({ success: true as const, players: [] }))}
      />
    </SegmentBoundary>,
  )
}

async function pick(label: RegExp, option: string) {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  fireEvent.click(await screen.findByRole('option', { name: option }))
}

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

/** Llena el alta y llega a la vista previa. `pack`: cobrando el pack ahora en Caja. */
async function toPreview(mode: 'per_session' | 'pack') {
  await fillAndContinue(mode)
  await screen.findByRole('button', { name: 'Crear turno fijo' })
}

async function fillAndContinue(mode: 'per_session' | 'pack') {
  await pick(/Cancha/i, 'Cancha A')
  await pick(/Hora inicio/i, '10:00')
  fireEvent.click(screen.getByRole('button', { name: 'Empieza el' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Hoy' }))
  fireEvent.change(document.querySelector('input[name="contactName"]')!, {
    target: { value: 'Equipo de prueba' },
  })
  type(/Tel[eé]fono/i, '1199887766')
  if (mode === 'pack') {
    fireEvent.click(screen.getByRole('radio', { name: 'Pack de turnos' }))
    type(/Total del pack/i, '40000')
    type(/Precio por turno cuando termine el pack/i, '12000')
  } else {
    type(/Precio por turno/i, '12000')
  }
  await act(async () => {
    fireEvent.submit(document.querySelector('form')!)
  })
}

/** `act` async: sin esto React deja sin procesar el render que recibe una excepción. */
async function clickConfirm() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Crear turno fijo' }))
  })
}

async function confirm(server: ReturnType<typeof fakeSubmit>, times: number) {
  await clickConfirm()
  await waitFor(() => expect(server.calls).toHaveLength(times))
}

/** El botón vuelve a estar disponible: la pantalla sigue ahí y se puede reintentar. */
async function backToIdle() {
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Crear turno fijo' })).toBeEnabled(),
  )
}

afterEach(cleanup)

describe('AbonadoForm — confirmar con la respuesta perdida', () => {
  it.each(['per_session', 'pack'] as const)(
    'el formulario no se pierde y reintentar manda lo mismo con la misma clave (%s)',
    async (mode) => {
      const server = fakeSubmit('corte')
      renderForm(server.action)
      await toPreview(mode)

      await confirm(server, 1)
      await backToIdle()
      expect(screen.queryByText('pantalla caída')).not.toBeInTheDocument()
      await confirm(server, 2)

      expect(server.calls[1]).toEqual(server.calls[0])
      expect(server.calls[0]!.clientIdempotencyKey).toMatch(/^[0-9a-f-]{36}$/)
      if (mode === 'pack') {
        const settlement = JSON.parse(server.calls[0]!.initialSettlementJson!) as {
          clientIdempotencyKey: string
        }
        expect(settlement.clientIdempotencyKey).toBe(server.calls[0]!.clientIdempotencyKey)
      }
    },
  )

  it('con un cobro en Caja dice que no se sabe si entró', async () => {
    const server = fakeSubmit('corte')
    renderForm(server.action)
    await toPreview('pack')

    await confirm(server, 1)
    await backToIdle()

    expect(screen.getByRole('alert')).toHaveTextContent(
      /no sabemos si el cobro de \$\s?40\.000 a Equipo de prueba entró/,
    )
  })

  it('sin cobro en Caja pide reintentar', async () => {
    const server = fakeSubmit('corte')
    renderForm(server.action)
    await toPreview('per_session')

    await confirm(server, 1)
    await backToIdle()

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Se cortó la conexión y no sabemos si el alta del turno fijo de Equipo de prueba entró. Reintentá antes de cargar otra cosa: si ya había entrado, no se registra dos veces.',
    )
  })

  it('"Volver a editar" conserva lo cargado y la clave', async () => {
    const server = fakeSubmit('corte')
    renderForm(server.action)
    await toPreview('per_session')
    await confirm(server, 1)
    await backToIdle()

    fireEvent.click(screen.getByRole('button', { name: 'Volver a editar' }))
    expect(document.querySelector<HTMLInputElement>('input[name="contactName"]')!.value).toBe(
      'Equipo de prueba',
    )
    fireEvent.submit(document.querySelector('form')!)
    await screen.findByRole('button', { name: 'Crear turno fijo' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await confirm(server, 2)

    expect(server.calls[1]).toEqual(server.calls[0])
  })

  // Volver al formulario acá obliga a pasar por la vista previa, que si el primer
  // envío había entrado contesta "ya existe".
  it('un reintento rechazado deja la vista previa, con el motivo, y se puede repetir', async () => {
    const server = fakeSubmit('corte', { status: 'error', message: 'Esperá unos segundos.' })
    renderForm(server.action)
    await toPreview('per_session')
    await confirm(server, 1)
    await backToIdle()

    await confirm(server, 2)
    await backToIdle()

    expect(screen.getByRole('alert')).toHaveTextContent('Esperá unos segundos.')
    await confirm(server, 3)
    expect(server.calls[2]).toEqual(server.calls[0])
  })

  it('un rechazo en la primera confirmación vuelve al formulario', async () => {
    const server = fakeSubmit({ status: 'error', message: 'Ya existe un turno fijo.' })
    renderForm(server.action)
    await toPreview('per_session')

    await confirm(server, 1)

    expect(await screen.findByRole('button', { name: 'Continuar' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Ya existe un turno fijo.')
  })

  it('"Continuar" sin conexión no desarma el formulario ni la clave', async () => {
    const server = fakeSubmit()
    const preview = vi.fn(freeDates)
    preview.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderForm(server.action, preview)

    await fillAndContinue('per_session')

    expect(screen.queryByText('pantalla caída')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'No pudimos revisar el horario. Revisá tu conexión.',
    )
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled()
  })

  // El alta que sale bien termina en `redirect()`, y al cliente le llega como excepción.
  it('el redirect del alta que salió bien no se muestra como corte', async () => {
    let redirectError: unknown
    try {
      redirect('/abonados?created=1')
    } catch (err) {
      redirectError = err
    }
    const server = fakeSubmit()
    server.action.mockRejectedValueOnce(redirectError)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderForm(server.action)
    await toPreview('per_session')

    await clickConfirm()

    expect(await screen.findByText('pantalla caída')).toBeInTheDocument()
    expect(screen.queryByText(/Se cortó la conexión/)).not.toBeInTheDocument()
    vi.mocked(console.error).mockRestore()
  })
})
