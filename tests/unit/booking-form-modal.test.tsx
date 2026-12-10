// @vitest-environment happy-dom
/**
 * Nueva reserva en una columna (decisión del dueño, 2026-12-06; Vista 4 de
 * docs/planning/2026-12-06-grilla-compu): payload de cada tipo, el cobro cerrado por defecto,
 * la hora de inicio editable en los cuatro y las reglas de plata que separan Turno/Evento de
 * Bloquear cancha.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, fireEvent, waitFor, within } from '@testing-library/react'
import { generateTimeSlots } from '@/lib/booking/grid-cells'
import { BookingFormModal } from '@/components/booking/BookingFormModal'
import type { GridBooking } from '@/lib/booking/grid-cells'

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const createBookingAction = vi.fn()
const createAbonadoAction = vi.fn()
const createDayBlockAction = vi.fn()
const createMultiDateEventAction = vi.fn()

const pricing = {
  rules: [
    { days: ['mon', 'tue', 'wed', 'thu', 'fri'], from: '08:00', to: '24:00', price: 1000000 },
    { days: ['sat', 'sun'], from: '08:00', to: '24:00', price: 1500000 },
  ],
}

const slot = {
  courtId: 'court-1',
  courtName: 'Cancha 1',
  date: '2026-03-15', // domingo
  timeStart: '18:00',
}

function booking(over: Partial<GridBooking>): GridBooking {
  return {
    id: 'b',
    courtId: 'court-1',
    date: slot.date,
    timeStart: '19:00',
    timeEnd: '20:00',
    status: 'confirmed',
    type: 'spontaneous',
    guestName: 'Otro',
    playerFirstName: null,
    playerLastName: null,
    priceSnapshot: 1000000,
    ...over,
  }
}

function renderModal(overrides: Partial<React.ComponentProps<typeof BookingFormModal>> = {}) {
  const onClose = vi.fn()
  const onSuccess = vi.fn()
  render(
    <BookingFormModal
      slot={slot}
      pricing={pricing}
      dayBookings={[]}
      daySlots={generateTimeSlots('08:00', '23:00')}
      isSlotPast={() => false}
      open
      onClose={onClose}
      onSuccess={onSuccess}
      createBookingAction={createBookingAction}
      createAbonadoAction={createAbonadoAction}
      createDayBlockAction={createDayBlockAction}
      createMultiDateEventAction={createMultiDateEventAction}
      {...overrides}
    />,
  )
  return { onClose, onSuccess }
}

const body = () => within(document.body)
const pickType = (name: string) => fireEvent.click(body().getByRole('radio', { name }))
const submit = (name: string | RegExp) => fireEvent.click(body().getByRole('button', { name }))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Nueva reserva — una columna', () => {
  it('barra de cuatro tipos, sin menú lateral ni resumen', () => {
    renderModal()
    const types = body().getByRole('radiogroup', { name: 'Qué vas a agendar' })
    expect(
      within(types)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['Turno', 'Turno fijo', 'Evento', 'Bloquear'])
    expect(body().queryByText('¿Qué vas a agendar?')).toBeNull()
    expect(body().queryByText('Resumen')).toBeNull()
    // Un solo botón principal (antes el resumen y el pie del teléfono lo duplicaban).
    expect(body().getAllByRole('button', { name: /Agendar turno/ })).toHaveLength(1)
  })

  it('la cabecera muestra la hora elegida y la conserva al cambiar de tipo', () => {
    renderModal()
    fireEvent.change(body().getByLabelText('Empieza'), { target: { value: '15:00' } })
    expect(body().getByText(/Cancha 1 · Domingo, 15 de marzo · 15:00/)).toBeTruthy()
    pickType('Turno fijo')
    expect((body().getByLabelText('Desde') as HTMLSelectElement).value).toBe('15:00')
  })
})

describe('Turno (por defecto)', () => {
  it('arranca con el foco en el nombre y el cobro cerrado', () => {
    renderModal()
    expect(document.activeElement).toBe(body().getByLabelText('¿A nombre de quién?'))
    expect(body().getByRole('button', { name: 'Cobrar ahora' })).toBeTruthy()
    expect(body().queryByRole('radiogroup', { name: 'Cuánto cobrás ahora' })).toBeNull()
  })

  it('agenda con nombre y precio de la grilla, 60 min fijo, sin seña', async () => {
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    fireEvent.change(body().getByLabelText('¿A nombre de quién?'), { target: { value: 'Juan' } })
    submit(/Agendar turno/)

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    const payload = createBookingAction.mock.calls[0]![0]
    expect(payload).toMatchObject({
      courtId: 'court-1',
      date: '2026-03-15',
      timeStart: '18:00',
      timeEnd: '19:00',
      type: 'spontaneous',
      guestName: 'Juan',
    })
    expect(payload).not.toHaveProperty('priceOverride')
    expect(payload).not.toHaveProperty('depositAmount')
  })

  it('"+ Cobrar ahora" abre en Todo y Efectivo y el botón dice el monto', async () => {
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    fireEvent.change(body().getByLabelText('¿A nombre de quién?'), { target: { value: 'Juan' } })
    fireEvent.click(body().getByRole('button', { name: 'Cobrar ahora' }))

    expect(body().getByRole('radio', { name: 'Todo' }).getAttribute('aria-checked')).toBe('true')
    expect(body().getByRole('radio', { name: 'Efectivo' }).getAttribute('aria-checked')).toBe(
      'true',
    )
    submit(/Agendar y cobrar/)

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    expect(createBookingAction.mock.calls[0]![0]).toMatchObject({
      depositMethod: 'cash',
      depositAmount: 1500000,
      depositStatus: 'paid',
    })
  })

  it('la × del cobro vuelve a "sin cobrar"', async () => {
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    fireEvent.change(body().getByLabelText('¿A nombre de quién?'), { target: { value: 'Juan' } })
    fireEvent.click(body().getByRole('button', { name: 'Cobrar ahora' }))
    fireEvent.click(body().getByRole('button', { name: 'No cobrar ahora' }))
    submit(/Agendar turno/)

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    expect(createBookingAction.mock.calls[0]![0]).not.toHaveProperty('depositAmount')
  })

  it('"Ya lo pagó antes" lo deja saldado sin seña', async () => {
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    fireEvent.change(body().getByLabelText('¿A nombre de quién?'), { target: { value: 'Juan' } })
    fireEvent.click(body().getByRole('button', { name: 'Cobrar ahora' }))
    fireEvent.click(body().getByRole('radio', { name: 'Ya lo pagó antes' }))
    expect(body().queryByRole('radiogroup', { name: 'Medio de pago' })).toBeNull()
    submit(/Agendar turno/)

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    const payload = createBookingAction.mock.calls[0]![0]
    expect(payload).toMatchObject({ markAlreadySettled: true })
    expect(payload).not.toHaveProperty('depositAmount')
  })

  it('cobrar todo y después bajar el precio: la seña sigue al precio, nunca lo supera', async () => {
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    fireEvent.change(body().getByLabelText('¿A nombre de quién?'), { target: { value: 'Juan' } })
    fireEvent.click(body().getByRole('button', { name: 'Cobrar ahora' }))
    fireEvent.click(body().getByRole('button', { name: 'Cambiar' }))
    fireEvent.change(body().getByLabelText('Precio del turno'), { target: { value: '5000' } })
    submit(/Agendar y cobrar/)

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    const payload = createBookingAction.mock.calls[0]![0]
    expect(payload.priceOverride).toBe(500000)
    expect(payload.depositAmount).toBe(500000)
  })

  it('cambiar la hora de inicio recalcula el fin y cierra el cobro', async () => {
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    fireEvent.change(body().getByLabelText('¿A nombre de quién?'), { target: { value: 'Juan' } })
    fireEvent.click(body().getByRole('button', { name: 'Cobrar ahora' }))
    fireEvent.change(body().getByLabelText('Empieza'), { target: { value: '15:00' } })
    expect(body().getByText('hasta 16:00 · 1 h')).toBeTruthy()
    submit(/Agendar turno/)

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    const payload = createBookingAction.mock.calls[0]![0]
    expect(payload).toMatchObject({ timeStart: '15:00', timeEnd: '16:00' })
    expect(payload).not.toHaveProperty('depositAmount')
  })

  it('sin nombre no llama al servidor y lo dice', () => {
    renderModal()
    submit(/Agendar turno/)
    expect(createBookingAction).not.toHaveBeenCalled()
    expect(body().getByRole('alert').textContent).toMatch(/Poné a nombre de quién/)
  })

  it('no ofrece horas ocupadas', () => {
    renderModal({ dayBookings: [booking({ timeStart: '19:00', timeEnd: '20:00' })] })
    const options = Array.from((body().getByLabelText('Empieza') as HTMLSelectElement).options)
    expect(options.map((o) => o.value)).not.toContain('19:00')
  })

  it('telemetría: kind, withPlayer y withDeposit al confirmar', async () => {
    const { track } = await import('@/shared/observability/breadcrumbs')
    const gridSpy = vi.spyOn(track, 'grid').mockImplementation(() => {})
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    fireEvent.change(body().getByLabelText('¿A nombre de quién?'), { target: { value: 'Juan' } })
    fireEvent.click(body().getByRole('button', { name: 'Cobrar ahora' }))
    submit(/Agendar y cobrar/)

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    const confirmed = gridSpy.mock.calls.find(([ev]) => ev === 'create_modal.confirmed')
    expect(confirmed?.[1]).toMatchObject({ kind: 'turno', withPlayer: false, withDeposit: true })
    gridSpy.mockRestore()
  })
})

describe('Turno fijo', () => {
  it('dice el día en plural y crea el abonado con el horario elegido', async () => {
    createAbonadoAction.mockResolvedValueOnce({
      success: true,
      abonado: { id: 'a1' },
      slotsGenerated: 8,
      conflictDates: [],
    })
    renderModal()
    pickType('Turno fijo')
    expect(body().getByText('Todos los domingos')).toBeTruthy()

    fireEvent.change(body().getByLabelText('Nombre de contacto'), { target: { value: 'Julián' } })
    fireEvent.change(body().getByLabelText('Teléfono'), { target: { value: '11 2233-4455' } })
    fireEvent.change(body().getByLabelText('Desde'), { target: { value: '20:00' } })
    fireEvent.change(body().getByLabelText('hasta'), { target: { value: '22:00' } })
    submit('Crear turno fijo')

    await waitFor(() => expect(createAbonadoAction).toHaveBeenCalled())
    expect(createAbonadoAction.mock.calls[0]![0]).toMatchObject({
      courtId: 'court-1',
      contactName: 'Julián',
      contactPhone: '+54 11 2233-4455',
      dayOfWeek: 0,
      timeStart: '20:00',
      timeEnd: '22:00',
      billingMode: 'per_session',
      pricePerSession: 3000000,
      startsOn: '2026-03-15',
    })
  })

  it('por mes cobrando ahora: un solo medio y el botón dice el monto', async () => {
    createAbonadoAction.mockResolvedValueOnce({
      success: true,
      abonado: { id: 'a1' },
      slotsGenerated: 4,
      conflictDates: [],
    })
    renderModal()
    pickType('Turno fijo')
    fireEvent.change(body().getByLabelText('Nombre de contacto'), {
      target: { value: 'Escuelita' },
    })
    fireEvent.click(body().getByRole('radio', { name: 'Por mes' }))
    fireEvent.click(body().getByRole('button', { name: 'Cobrar ahora' }))
    fireEvent.click(body().getByRole('radio', { name: 'Transferencia' }))
    submit(/Crear y cobrar/)

    await waitFor(() => expect(createAbonadoAction).toHaveBeenCalled())
    expect(createAbonadoAction.mock.calls[0]![0]).toMatchObject({
      billingMode: 'monthly',
      pricePerSession: 0,
      agreedAmount: 6000000,
      initialSettlement: {
        kind: 'monthly',
        paymentOrigin: 'caja',
        amount: 6000000,
        month: '2026-03',
        charges: [{ amount: 6000000, method: 'transfer' }],
      },
    })
  })

  it('pack: si cambia el horario, el total del pack se rehace con el precio nuevo', async () => {
    createAbonadoAction.mockResolvedValueOnce({
      success: true,
      abonado: { id: 'a1' },
      slotsGenerated: 4,
      conflictDates: [],
    })
    renderModal()
    pickType('Turno fijo')
    fireEvent.change(body().getByLabelText('Nombre de contacto'), {
      target: { value: 'Julián' },
    })
    fireEvent.change(body().getByLabelText('Teléfono'), { target: { value: '11 2233-4455' } })
    fireEvent.click(body().getByRole('radio', { name: 'Pack de turnos' }))
    // De 1 h a 2 h: el turno pasa de $ 15.000 a $ 30.000 y el pack de 4, de $ 60.000 a $ 120.000.
    fireEvent.change(body().getByLabelText('hasta'), { target: { value: '20:00' } })
    submit(/Crear y cobrar/)

    await waitFor(() => expect(createAbonadoAction).toHaveBeenCalled())
    expect(createAbonadoAction.mock.calls[0]![0]).toMatchObject({
      billingMode: 'pack',
      timeEnd: '20:00',
      agreedAmount: 12000000,
      initialSettlement: { kind: 'pack', amount: 12000000 },
    })
  })

  it('por mes: ida y vuelta por "Por cada turno" y cambio de horario, el mes sale del precio nuevo', async () => {
    createAbonadoAction.mockResolvedValueOnce({
      success: true,
      abonado: { id: 'a1' },
      slotsGenerated: 4,
      conflictDates: [],
    })
    renderModal()
    pickType('Turno fijo')
    fireEvent.change(body().getByLabelText('Nombre de contacto'), {
      target: { value: 'Escuelita' },
    })
    fireEvent.click(body().getByRole('radio', { name: 'Por mes' }))
    fireEvent.click(body().getByRole('radio', { name: 'Por cada turno' }))
    fireEvent.change(body().getByLabelText('hasta'), { target: { value: '20:00' } })
    fireEvent.click(body().getByRole('radio', { name: 'Por mes' }))
    submit('Crear turno fijo')

    await waitFor(() => expect(createAbonadoAction).toHaveBeenCalled())
    // 2 h a $ 15.000 la hora = $ 30.000 por turno; el mes, 4 turnos.
    expect(createAbonadoAction.mock.calls[0]![0]).toMatchObject({
      billingMode: 'monthly',
      agreedAmount: 12000000,
    })
  })

  it('pack: borrar la cantidad para escribir otra no la pisa con 0 ni con 1', async () => {
    createAbonadoAction.mockResolvedValueOnce({
      success: true,
      abonado: { id: 'a1' },
      slotsGenerated: 8,
      conflictDates: [],
    })
    renderModal()
    pickType('Turno fijo')
    fireEvent.change(body().getByLabelText('Nombre de contacto'), {
      target: { value: 'Julián' },
    })
    fireEvent.change(body().getByLabelText('Teléfono'), { target: { value: '11 2233-4455' } })
    fireEvent.click(body().getByRole('radio', { name: 'Pack de turnos' }))
    const count = body().getByLabelText('Cantidad de turnos del pack')
    fireEvent.click(body().getByRole('button', { name: '8' }))
    fireEvent.change(count, { target: { value: '' } })
    submit(/Crear y cobrar/)

    await waitFor(() => expect(createAbonadoAction).toHaveBeenCalled())
    expect(createAbonadoAction.mock.calls[0]![0]).toMatchObject({
      billingMode: 'pack',
      agreedAmount: 12000000,
      initialSettlement: { kind: 'pack', creditsTotal: 8 },
    })
  })

  it('muestra las fechas en conflicto que devuelve el servidor', async () => {
    const { toast } = await import('@/hooks/use-toast')
    createAbonadoAction.mockResolvedValueOnce({
      success: true,
      abonado: { id: 'a1' },
      slotsGenerated: 6,
      conflictDates: ['2026-09-21'],
    })
    renderModal()
    pickType('Turno fijo')
    fireEvent.change(body().getByLabelText('Nombre de contacto'), { target: { value: 'Julián' } })
    fireEvent.change(body().getByLabelText('Teléfono'), { target: { value: '11 2233-4455' } })
    submit('Crear turno fijo')

    await waitFor(() => expect(toast).toHaveBeenCalled())
    const call = (toast as ReturnType<typeof vi.fn>).mock.calls[0]![0]
    expect(call.title).toBe('Turno fijo creado')
    expect(call.description).toContain('21/09')
  })
})

describe('Evento', () => {
  it('el tipo cambia el ejemplo del nombre y, sin nombre, se guarda el tipo', async () => {
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    pickType('Evento')
    fireEvent.click(body().getByRole('radio', { name: 'Cumpleaños' }))
    expect(body().getByLabelText('Nombre del evento').getAttribute('placeholder')).toBe(
      'Ej: Cumple de Mateo',
    )
    submit(/Agendar evento/)

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    const payload = createBookingAction.mock.calls[0]![0]
    // 2 h por defecto, tarifa de la grilla sin editar.
    expect(payload).toMatchObject({
      guestName: 'Cumpleaños',
      timeStart: '18:00',
      timeEnd: '20:00',
    })
    expect(payload).not.toHaveProperty('priceOverride')
  })

  it('"Otro" exige nombre', () => {
    renderModal()
    pickType('Evento')
    fireEvent.click(body().getByRole('radio', { name: 'Otro' }))
    submit(/Agendar evento/)
    expect(createBookingAction).not.toHaveBeenCalled()
    expect(body().getByRole('alert').textContent).toMatch(/nombre del evento/)
  })

  it('"Sin costo" manda priceOverride 0 y saca el cobro', async () => {
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    pickType('Evento')
    fireEvent.change(body().getByLabelText('Nombre del evento'), {
      target: { value: 'Escuelita' },
    })
    fireEvent.click(body().getByRole('button', { name: 'Sin costo' }))
    expect(body().queryByRole('button', { name: 'Cobrar ahora' })).toBeNull()
    // "Ponerle precio" vuelve atrás, y "Sin costo" otra vez lo deja en cero.
    fireEvent.click(body().getByRole('button', { name: 'Ponerle precio' }))
    expect(body().getByRole('button', { name: 'Cobrar ahora' })).toBeTruthy()
    fireEvent.click(body().getByRole('button', { name: 'Sin costo' }))
    submit('Agendar evento')

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    const payload = createBookingAction.mock.calls[0]![0]
    expect(payload).toMatchObject({ priceOverride: 0 })
    expect(payload).not.toHaveProperty('depositMethod')
  })

  it('se puede cambiar la hora de inicio', async () => {
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    pickType('Evento')
    fireEvent.change(body().getByLabelText('Nombre del evento'), { target: { value: 'Cumple' } })
    fireEvent.change(body().getByLabelText('Desde'), { target: { value: '15:00' } })
    submit(/Agendar evento/)

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    expect(createBookingAction.mock.calls[0]![0]).toMatchObject({
      timeStart: '15:00',
      timeEnd: '17:00',
    })
  })

  it('varias fechas cobrando ahora: un solo medio por el total', async () => {
    createMultiDateEventAction.mockResolvedValueOnce({
      success: true,
      bookings: [{ id: 'b' }],
      settlementId: 's',
    })
    renderModal()
    pickType('Evento')
    fireEvent.change(body().getByLabelText('Nombre del evento'), { target: { value: 'Torneo' } })
    fireEvent.click(body().getByRole('radio', { name: 'Varias fechas' }))
    fireEvent.click(body().getByRole('button', { name: /1 semana/ }))
    fireEvent.click(body().getByRole('button', { name: 'Cobrar ahora' }))
    submit(/Agendar y cobrar/)

    await waitFor(() => expect(createMultiDateEventAction).toHaveBeenCalled())
    expect(createMultiDateEventAction.mock.calls[0]![0]).toMatchObject({
      dates: ['2026-03-15', '2026-03-22'],
      totalAmount: 6000000,
      paymentMode: 'caja',
      charges: [{ amount: 6000000, method: 'cash' }],
    })
  })

  it('"Cada semana" dice el día en plural y crea el abonado', async () => {
    createAbonadoAction.mockResolvedValueOnce({
      success: true,
      abonado: { id: 'a1' },
      slotsGenerated: 8,
      conflictDates: [],
    })
    renderModal()
    pickType('Evento')
    fireEvent.change(body().getByLabelText('Nombre del evento'), {
      target: { value: 'Escuelita' },
    })
    fireEvent.click(body().getByRole('radio', { name: 'Cada semana' }))
    expect(body().getByText('Todos los domingos')).toBeTruthy()
    submit('Crear evento semanal')

    await waitFor(() => expect(createAbonadoAction).toHaveBeenCalled())
    const payload = createAbonadoAction.mock.calls[0]![0]
    expect(payload).toMatchObject({
      contactName: 'Escuelita',
      viaWeeklyEvent: true,
      dayOfWeek: 0,
      timeStart: '18:00',
      pricePerSession: 3000000,
    })
    expect(payload).not.toHaveProperty('contactPhone')
  })
})

describe('un alta fija sin respuesta, reintentada desde la Grilla', () => {
  const forms = {
    'Turno fijo': { type: 'Turno fijo', nameLabel: 'Nombre de contacto' },
    'Evento cada semana': { type: 'Evento', nameLabel: 'Nombre del evento' },
  }
  // El botón dice "Crear y cobrar $ …" si el pack se cobra ahora.
  const create = /^Crear (turno fijo|evento semanal|y cobrar)/

  it.each([
    ['Turno fijo', null],
    ['Turno fijo', 'cobrado ahora'],
    ['Turno fijo', 'Ya lo pagó antes'],
    ['Evento cada semana', null],
    ['Evento cada semana', 'cobrado ahora'],
    ['Evento cada semana', 'Ya lo pagó antes'],
  ] as const)('%s repite la misma clave (pack: %s)', async (kind, packOrigin) => {
    const form = forms[kind]
    createAbonadoAction
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ success: true, abonado: { id: 'a1' }, slotsGenerated: 8 })
    const { onSuccess } = renderModal()
    pickType(form.type)

    fireEvent.change(await body().findByLabelText(form.nameLabel), {
      target: { value: 'Julián' },
    })
    if (kind === 'Turno fijo') {
      fireEvent.change(body().getByLabelText('Teléfono'), { target: { value: '11 2233-4455' } })
    } else {
      fireEvent.click(body().getByRole('radio', { name: 'Cada semana' }))
    }
    if (packOrigin) {
      fireEvent.click(body().getByRole('radio', { name: 'Pack de turnos' }))
      if (packOrigin !== 'cobrado ahora') {
        fireEvent.click(body().getByRole('radio', { name: packOrigin }))
      }
    }

    submit(create)
    const lost =
      packOrigin === 'cobrado ahora'
        ? /el cobro de \$\s?[\d.]+ a Julián/
        : kind === 'Turno fijo'
          ? /el alta del turno fijo de Julián/
          : /el alta del evento semanal de Julián/
    await waitFor(() =>
      expect(body().getByRole('alert').textContent).toMatch(
        new RegExp(`no sabemos si ${lost.source} entró`),
      ),
    )
    await waitFor(() => expect(body().getByRole('button', { name: create })).toBeEnabled())
    submit(create)
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())

    const [first, second] = createAbonadoAction.mock.calls.map((c) => c[0])
    expect(first.clientIdempotencyKey).toMatch(/^[0-9a-f-]{36}$/)
    expect(second).toEqual(first)
    expect(first.initialSettlement?.clientIdempotencyKey).toBe(
      packOrigin ? first.clientIdempotencyKey : undefined,
    )
  })
})

describe('Bloquear cancha', () => {
  it('arranca en Lluvia, botón oscuro, y nunca manda plata ni contacto', async () => {
    createBookingAction.mockResolvedValueOnce({ success: true, booking: { id: 'b' } })
    renderModal()
    pickType('Bloquear')
    const button = body().getByRole('button', { name: 'Bloquear cancha' })
    expect(button.className).toContain('bg-foreground')
    fireEvent.click(button)

    await waitFor(() => expect(createBookingAction).toHaveBeenCalled())
    const payload = createBookingAction.mock.calls[0]![0]
    expect(payload).toMatchObject({ type: 'block', guestName: 'Lluvia' })
    for (const key of ['priceOverride', 'depositMethod', 'depositAmount', 'guestPhone', 'playerId'])
      expect(payload).not.toHaveProperty(key)
  })

  it('"Otro" pide el motivo a mano', () => {
    renderModal()
    pickType('Bloquear')
    fireEvent.click(body().getByRole('radio', { name: 'Otro' }))
    submit('Bloquear cancha')
    expect(createBookingAction).not.toHaveBeenCalled()
    expect(body().getByRole('alert').textContent).toMatch(/motivo/)
  })

  it('"Todo el día" bloquea solo lo libre y nombra los turnos que quedan', async () => {
    createDayBlockAction.mockResolvedValueOnce({ success: true, bookings: [{ id: 'b' }] })
    renderModal({
      dayBookings: [
        booking({ id: 't1', timeStart: '19:00', timeEnd: '20:00' }),
        booking({ id: 't2', timeStart: '21:00', timeEnd: '22:00' }),
      ],
      isSlotPast: (t) => t < '10:00',
    })
    pickType('Bloquear')
    fireEvent.click(body().getByRole('button', { name: 'Todo el día' }))
    expect(body().getByText('De 10:00 a 23:00')).toBeTruthy()
    expect(body().getByText('Los turnos de las 19:00 y 21:00 quedan como están.')).toBeTruthy()
    // La cabecera deja de mostrar la hora del cuadrado.
    expect(body().queryByText(/· 18:00/)).toBeNull()
    submit('Bloquear todo el día')

    await waitFor(() => expect(createDayBlockAction).toHaveBeenCalled())
    expect(createDayBlockAction.mock.calls[0]![0]).toEqual({
      courtId: 'court-1',
      date: '2026-03-15',
      reason: 'Lluvia',
      runs: [
        { timeStart: '10:00', timeEnd: '19:00' },
        { timeStart: '20:00', timeEnd: '21:00' },
        { timeStart: '22:00', timeEnd: '23:00' },
      ],
    })
    expect(createBookingAction).not.toHaveBeenCalled()
  })

  it('sin la acción de todo el día, no ofrece el chip', () => {
    renderModal({ createDayBlockAction: undefined })
    pickType('Bloquear')
    expect(body().queryByRole('button', { name: 'Todo el día' })).toBeNull()
  })
})
