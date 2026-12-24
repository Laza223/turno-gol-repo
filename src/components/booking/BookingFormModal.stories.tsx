import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { booking } from '@/test/fixtures/booking'
import { abonado } from '@/test/fixtures/abonado'
import { courtFutbol5 } from '@/test/fixtures/court'
import { generateTimeSlots } from '@/lib/booking/grid-cells'
import { BookingFormModal } from './BookingFormModal'

/**
 * Nueva reserva en una columna (decisión del dueño, 2026-12-06): barra
 * `Turno | Turno fijo | Evento | Bloquear` y debajo solo los campos del tipo, con el cobro
 * cerrado hasta tocar "+ Cobrar ahora".
 *
 * Las Server Actions llegan por PROP. Es un Radix Dialog portaled a `document.body`, así que
 * los `play` consultan contra `canvasElement.ownerDocument.body`.
 */
const meta = {
  title: 'Booking/Grid/BookingFormModal',
  component: BookingFormModal,
  parameters: { layout: 'centered' },
  args: {
    slot: {
      courtId: courtFutbol5().id,
      courtName: 'Cancha 1',
      date: '2026-03-16', // lunes
      timeStart: '18:00',
    },
    pricing: courtFutbol5().pricing,
    createDayBlockAction: fn(async () => ({ success: true as const, bookings: [booking()] })),
    dayBookings: [],
    daySlots: generateTimeSlots('08:00', '23:00'),
    isSlotPast: () => false,
    open: true,
    onClose: fn(),
    onSuccess: fn(),
    createAbonadoAction: fn(async () => ({
      success: true as const,
      abonado: abonado(),
      slotsGenerated: 8,
      conflictDates: [],
    })),
  },
} satisfies Meta<typeof BookingFormModal>

export default meta
type Story = StoryObj<typeof meta>

/** Default: Turno — nombre, horario de 1 h, precio de la grilla y el cobro cerrado. */
export const Turno: Story = {
  args: {
    createBookingAction: fn(async () => ({ success: true as const, booking: booking() })),
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(body.getByLabelText('¿A nombre de quién?'), 'Juan Pérez')
    await userEvent.click(body.getByRole('button', { name: /Agendar turno/ }))
    await waitFor(() => expect(args.createBookingAction).toHaveBeenCalled())
    const payload = (args.createBookingAction as ReturnType<typeof fn>).mock.calls[0]![0] as Record<
      string,
      unknown
    >
    await expect(payload).toMatchObject({
      type: 'spontaneous',
      timeStart: '18:00',
      timeEnd: '19:00',
    })
  },
}

export const TurnoFijo: Story = {
  name: 'Turno fijo — reusa createAbonadoAction con el día/hora del casillero',
  args: {
    createBookingAction: fn(async () => ({ success: true as const, booking: booking() })),
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(body.getByRole('radio', { name: 'Turno fijo' }))
    await userEvent.type(await body.findByLabelText('Nombre de contacto'), 'Julián Álvarez')
    await userEvent.type(body.getByLabelText('Teléfono'), '11 2233-4455')
    await userEvent.click(body.getByRole('button', { name: 'Crear turno fijo' }))
    await waitFor(() => expect(args.createAbonadoAction).toHaveBeenCalled())
    const payload = (args.createAbonadoAction as ReturnType<typeof fn>).mock.calls[0]![0] as Record<
      string,
      unknown
    >
    await expect(payload).toMatchObject({
      dayOfWeek: 1,
      timeStart: '18:00',
      startsOn: '2026-03-16',
    })
  },
}

export const TurnoCobrandoAhora: Story = {
  name: 'Turno — "+ Cobrar ahora" abre en Todo y Efectivo',
  args: {
    createBookingAction: fn(async () => ({ success: true as const, booking: booking() })),
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(body.getByLabelText('¿A nombre de quién?'), 'Juan Pérez')
    await userEvent.click(body.getByRole('button', { name: 'Cobrar ahora' }))
    await userEvent.click(body.getByRole('button', { name: /Agendar y cobrar/ }))
    await waitFor(() => expect(args.createBookingAction).toHaveBeenCalled())
    const payload = (args.createBookingAction as ReturnType<typeof fn>).mock.calls[0]![0] as Record<
      string,
      unknown
    >
    await expect(payload).toMatchObject({ depositMethod: 'cash', depositStatus: 'paid' })
  },
}

export const EventoConPrecio: Story = {
  name: 'Evento — sin nombre se guarda el tipo elegido',
  args: {
    createBookingAction: fn(async () => ({ success: true as const, booking: booking() })),
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(body.getByRole('radio', { name: 'Evento' }))
    await userEvent.click(await body.findByRole('radio', { name: 'Torneo' }))
    await userEvent.click(body.getByRole('button', { name: /Agendar evento/ }))
    await waitFor(() => expect(args.createBookingAction).toHaveBeenCalled())
    const payload = (args.createBookingAction as ReturnType<typeof fn>).mock.calls[0]![0] as Record<
      string,
      unknown
    >
    await expect(payload).toMatchObject({ guestName: 'Torneo' })
    await expect(payload).not.toHaveProperty('priceOverride')
  },
}

export const EventoSinCobro: Story = {
  name: 'Evento — "Sin costo" manda priceOverride: 0 y esconde el cobro',
  args: {
    createBookingAction: fn(async () => ({ success: true as const, booking: booking() })),
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(body.getByRole('radio', { name: 'Evento' }))
    await userEvent.type(await body.findByLabelText('Nombre del evento'), 'Escuelita')
    await userEvent.click(body.getByRole('button', { name: 'Sin costo' }))
    await expect(body.queryByRole('button', { name: 'Cobrar ahora' })).not.toBeInTheDocument()
    await userEvent.click(body.getByRole('button', { name: 'Agendar evento' }))
    await waitFor(() => expect(args.createBookingAction).toHaveBeenCalled())
    const payload = (args.createBookingAction as ReturnType<typeof fn>).mock.calls[0]![0] as Record<
      string,
      unknown
    >
    await expect(payload).toMatchObject({ priceOverride: 0 })
    await expect(payload).not.toHaveProperty('depositMethod')
  },
}

export const Bloqueo: Story = {
  name: 'Bloquear cancha — arranca en Lluvia y nunca manda plata ni contacto',
  args: {
    createBookingAction: fn(async () => ({ success: true as const, booking: booking() })),
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(body.getByRole('radio', { name: 'Bloquear' }))
    await userEvent.click(body.getByRole('button', { name: 'Bloquear cancha' }))
    await waitFor(() => expect(args.createBookingAction).toHaveBeenCalled())
    const payload = (args.createBookingAction as ReturnType<typeof fn>).mock.calls[0]![0] as Record<
      string,
      unknown
    >
    await expect(payload).toMatchObject({ type: 'block', guestName: 'Lluvia' })
    await expect(payload).not.toHaveProperty('priceOverride')
    await expect(payload).not.toHaveProperty('depositMethod')
    await expect(payload).not.toHaveProperty('guestPhone')
  },
}

export const BloqueoTodoElDia: Story = {
  name: 'Bloquear todo el día — un bloqueo por tramo libre',
  args: {
    createBookingAction: fn(async () => ({ success: true as const, booking: booking() })),
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(body.getByRole('radio', { name: 'Bloquear' }))
    await userEvent.click(body.getByRole('button', { name: 'Todo el día' }))
    await userEvent.click(body.getByRole('button', { name: 'Bloquear todo el día' }))
    await waitFor(() => expect(args.createDayBlockAction).toHaveBeenCalled())
    await expect(args.createBookingAction).not.toHaveBeenCalled()
  },
}

export const TurnoTomado: Story = {
  name: 'checkAvailabilityAction → available:false — aviso y el botón queda deshabilitado',
  args: {
    createBookingAction: fn(async () => ({ success: true as const, booking: booking() })),
    checkAvailabilityAction: fn(async () => ({ available: false })),
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    await expect(
      await body.findByText('Ese horario ya se ocupó. Elegí otro para seguir.'),
    ).toBeInTheDocument()
  },
}

export const ErrorDelServidor: Story = {
  name: 'La action devuelve { success: false } — alert rojo',
  args: {
    createBookingAction: fn(async () => ({
      success: false as const,
      error: 'Ese horario ya se ocupó. Elegí otro para seguir.',
    })),
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(body.getByLabelText('¿A nombre de quién?'), 'Juan Pérez')
    await userEvent.click(body.getByRole('button', { name: /Agendar turno/ }))
    await expect(await body.findByRole('alert')).toHaveTextContent(
      'Ese horario ya se ocupó. Elegí otro para seguir.',
    )
  },
}

export const TurnoPrecioMuyAlto: Story = {
  name: 'Turno — un precio muy por encima del de la cancha pregunta antes de guardar',
  args: {
    createBookingAction: fn(async () => ({ success: true as const, booking: booking() })),
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(body.getByLabelText('¿A nombre de quién?'), 'Juan Pérez')
    await userEvent.click(body.getByRole('button', { name: 'Cambiar' }))
    const price = body.getByLabelText('Precio del turno')
    await userEvent.clear(price)
    await userEvent.type(price, '999999')
    await userEvent.click(body.getByRole('button', { name: /Agendar turno/ }))
    // El título aparece con la hoja todavía entrando (opacidad 0): hay que esperar a que se vea.
    const title = await body.findByText('¿Está bien el precio?')
    await waitFor(() => expect(title).toBeVisible())
    await expect(args.createBookingAction).not.toHaveBeenCalled()

    // "Corregir" vuelve al formulario sin guardar.
    await userEvent.click(body.getByRole('button', { name: 'Corregir' }))
    await waitFor(() => expect(body.queryByText('¿Está bien el precio?')).toBeNull())
    await expect(args.createBookingAction).not.toHaveBeenCalled()

    // Confirmando, se guarda con ese precio.
    await userEvent.click(body.getByRole('button', { name: /Agendar turno/ }))
    await userEvent.click(await body.findByRole('button', { name: 'Sí, está bien' }))
    await waitFor(() => expect(args.createBookingAction).toHaveBeenCalledTimes(1))
    await expect(args.createBookingAction).toHaveBeenCalledWith(
      expect.objectContaining({ priceOverride: 99_999_900 }),
    )
  },
}
