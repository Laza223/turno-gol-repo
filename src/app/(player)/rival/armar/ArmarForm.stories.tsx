import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { ArmarOptions, GridOption, MyFijo } from '@/modules/rival/matchday.types'
import type { FindGridBookingAction } from '../matchday-actions'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { ArmarForm } from './ArmarForm'

const TENANT = '00000000-0000-4000-8000-0000000000a1'
const fijo: MyFijo = {
  id: '00000000-0000-4000-8000-0000000000f1',
  tenantId: TENANT,
  tenantName: 'Complejo Norte',
  name: 'Martes 21:00 · Complejo Norte',
  weekday: 2,
  localTime: '21:00',
  role: 'admin',
}

const conTurno: ArmarOptions = {
  canCreateAny: true,
  fijos: [fijo],
  booking: {
    id: '00000000-0000-4000-8000-0000000000b1',
    tenantId: TENANT,
    tenantName: 'Complejo Norte',
    courtName: 'Cancha 2',
    format: 5,
    startsAt: new Date('2026-12-16T00:00:00Z'), // martes 15 dic, 21:00 ART
  },
  tenants: [],
  nicknameDefault: 'Nico',
}

const sinTurno: ArmarOptions = {
  canCreateAny: true,
  fijos: [],
  booking: null,
  tenants: [
    {
      id: TENANT,
      name: 'Complejo Norte',
      city: 'Ciudad',
      openingHours: Object.fromEntries(
        ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [
          d,
          { open: '08:00', close: '24:00' },
        ]),
      ) as ArmarOptions['tenants'][number]['openingHours'],
      closedDates: [],
      closesNextDay: false,
    },
  ],
  nicknameDefault: 'Nico',
}

const meta = {
  title: 'Player/Rival/Fase1/ArmarForm',
  component: ArmarForm,
  parameters: { layout: 'fullscreen' },
  args: {
    options: conTurno,
    today: '2026-12-14',
    nowTime: '12:00',
    lastDay: '2026-12-20',
    createAction: fn(async () => ({ success: true as const })),
    createClubAction: fn(async () => ({ success: true as const })),
    acceptCardAction: fn(async () => ({ success: true as const })),
    findAction: fn<FindGridBookingAction>(async () => ({
      success: true,
      outcome: 'not_found',
      options: [],
      byName: true,
    })),
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof ArmarForm>

export default meta
type Story = StoryObj<typeof meta>

/** "Armar en otro horario": el Fijo queda elegido y el día y la hora se eligen. */
export const OtroHorario: Story = {
  args: {
    options: { ...sinTurno, fijos: [fijo] },
    initialFijoId: fijo.id,
    otherSlot: true,
  },
  play: async ({ args, canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Complejo Norte')).toBeVisible()
    // Abre en el próximo día del grupo (hoy es lunes 14; el grupo juega los martes) y no busca.
    await expect(c.getByLabelText('Día')).toHaveValue('2026-12-15')
    await expect(c.getByLabelText('Hora')).toHaveValue('21:00')
    await expect(args.findAction).not.toHaveBeenCalled()
    await userEvent.selectOptions(c.getByLabelText('Día'), '2026-12-16')
    // Con cambiar solo el día ya busca el turno, a la hora del grupo.
    await waitFor(() =>
      expect(args.findAction).toHaveBeenCalledWith(
        expect.objectContaining({ date: '2026-12-16', time: '21:00', fijoId: fijo.id }),
      ),
    )
    await userEvent.selectOptions(c.getByLabelText('Hora'), '22:00')
    await userEvent.click(c.getByRole('button', { name: /Crear partido/ }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = (args.createAction as ReturnType<typeof fn>).mock.calls[0]![1] as FormData
    await expect(fd.get('otherSlot')).toBe('1')
    await expect(fd.get('fijoId')).toBe(fijo.id)
    await expect(fd.get('date')).toBe('2026-12-16')
    await expect(fd.get('time')).toBe('22:00')
  },
}

/** El grupo juega 21:15, que no está en la lista de horas: se ofrece igual y es la que abre. */
export const OtroHorarioConHoraPropia: Story = {
  args: {
    options: { ...sinTurno, fijos: [{ ...fijo, localTime: '21:15' }] },
    initialFijoId: fijo.id,
    otherSlot: true,
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByLabelText('Hora')).toHaveValue('21:15')
  },
}

/** A: con turno reservado. La píldora de la reserva y el Fijo de ese día ya elegido. */
export const ConTurno: Story = {
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Complejo Norte · Cancha 2 · F5')).toBeVisible()
    await expect(c.getByRole('radio', { name: /Un Fijo/ })).toBeChecked()
    await expect(c.getByRole('button', { name: /Martes 21:00/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(c.getByText('10')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Crear partido y pasar el link' }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = (args.createAction as ReturnType<typeof fn>).mock.calls[0]![1] as FormData
    await expect(fd.get('bookingId')).toBe(conTurno.booking!.id)
    await expect(fd.get('fijoId')).toBe(fijo.id)
  },
}

/** B: sin turno. Complejo, día, hora y formato a mano, con el aviso ámbar. */
export const SinTurno: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('radio', { name: /Partido suelto/ })).toBeChecked()
    await expect(c.getByLabelText('Complejo')).toBeVisible()
    await expect(c.getByText(/Sin turno reservado en TurnoGol/)).toBeVisible()
    await userEvent.selectOptions(c.getByLabelText('Formato'), '7')
    await expect(c.getByText('14')).toBeVisible()
  },
}

/** Miembro de un Fijo fuera de la lista: solo sus Fijos, sin "Partido suelto" ni "+ Nuevo". */
export const MiembroDeFijo: Story = {
  args: { options: { ...sinTurno, canCreateAny: false, fijos: [fijo], tenants: [] } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('radio', { name: /Partido suelto/ })).not.toBeInTheDocument()
    await expect(c.queryByRole('button', { name: '+ Nuevo' })).not.toBeInTheDocument()
    await expect(c.getByText('Complejo Norte · 21:00')).toBeVisible()
    // Solo los martes de la ventana.
    await expect(c.getByLabelText('Día')).toHaveValue('2026-12-15')
  },
}

/** Primera vez: "Crear" pide el apodo; "Listo, crear partido" lo guarda y vuelve a mandar. */
export const PideApodo: Story = {
  args: {
    // Implementación con contador y no `mockResolvedValueOnce`: Storybook resetea los mocks
    // antes de cada story y se perdería.
    createAction: fn(
      (() => {
        let calls = 0
        return async () => {
          calls += 1
          return calls === 1
            ? {
                success: false as const,
                error: 'Elegí tu apodo.',
                code: 'welcome_required' as const,
              }
            : { success: true as const }
        }
      })(),
    ),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Crear partido y pasar el link' }),
    )
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Listo, crear partido' }))
    await waitFor(() => expect(args.acceptCardAction).toHaveBeenCalledWith('Nico'))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(2))
  },
}

// ─── Turno de la grilla (Sprint 2, maquetas 1A, 1B, 1C y 1F) ─────────────────

const cancha = (n: number, format: number, source: GridOption['source'] = 'grid'): GridOption => ({
  courtId: `00000000-0000-4000-8000-0000000000c${n}`,
  courtName: `Cancha ${n}`,
  format,
  source,
})

/** Elegir la hora dispara la búsqueda (no al montar: cada búsqueda fallida cuenta para el tope). */
async function pickHour(canvasElement: HTMLElement) {
  const c = within(canvasElement)
  await userEvent.selectOptions(c.getByLabelText('Hora'), '21:00')
}

/** 1A: lo encuentra solo. El formato sale de la cancha y no hay aviso ámbar. */
export const TurnoEncontrado: Story = {
  args: {
    options: sinTurno,
    findAction: fn<FindGridBookingAction>(async () => ({
      success: true,
      outcome: 'choose',
      options: [cancha(2, 7)],
      byName: true,
    })),
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(args.findAction).not.toHaveBeenCalled()
    await pickHour(canvasElement)
    await expect(await c.findByText('Encontramos tu turno')).toBeVisible()
    await expect(c.getByText('Te lo anotó el complejo a tu nombre.')).toBeVisible()
    await expect(c.queryByLabelText('Formato')).not.toBeInTheDocument()
    await expect(c.queryByText(/Sin turno reservado en TurnoGol/)).not.toBeInTheDocument()
    // F7: el cupo se acomoda al formato de la cancha encontrada.
    await expect(c.getByText('14')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Crear partido y pasar el link' }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = (args.createAction as ReturnType<typeof fn>).mock.calls[0]![1] as FormData
    await expect(fd.get('linkMode')).toBe('grid')
    await expect(fd.get('linkCourtId')).toBe(cancha(2, 7).courtId)
    await expect(fd.get('format')).toBe('7')
    await expect(fd.get('maxStarters')).toBe('14')
  },
}

/** 1A → "No es mi turno": se arma sin turno. */
export const NoEsMiTurno: Story = {
  args: TurnoEncontrado.args,
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    await userEvent.click(await c.findByRole('button', { name: 'No es mi turno' }))
    await expect(c.getByText(/Sin turno reservado en TurnoGol/)).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Crear partido sin turno' }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = (args.createAction as ReturnType<typeof fn>).mock.calls[0]![1] as FormData
    await expect(fd.get('linkMode')).toBe('none')
  },
}

/** 1B, estado final: no hay turno a nombre de la cuenta y queda el campo de nombre (axe lo revisa). */
export const CampoDeNombre: Story = {
  args: {
    options: sinTurno,
    findAction: fn<FindGridBookingAction>(async () => ({
      success: true,
      outcome: 'not_found',
      options: [],
      byName: true,
    })),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    await expect(await c.findByLabelText('¿A nombre de quién lo anotó el encargado?')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Buscar' })).toBeVisible()
    await expect(c.getByRole('button', { name: 'Crear partido sin turno' })).toBeVisible()
    // Un solo aviso: el de "sin turno reservado" se calla porque el no encontrado ya lo explica.
    await expect(c.queryByText(/Sin turno reservado en TurnoGol/)).not.toBeInTheDocument()
  },
}

/** 1B: no coincide el nombre de la cuenta; busca por el nombre que escribe. */
export const NoCoincideElNombre: Story = {
  args: {
    options: sinTurno,
    findAction: fn<FindGridBookingAction>(async (input) =>
      input.name
        ? { success: true, outcome: 'choose', options: [cancha(2, 5)], byName: true }
        : { success: true, outcome: 'not_found', options: [], byName: true },
    ),
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    await expect(
      await c.findByText(
        'No encontramos un turno con tu nombre y apellido a esa hora en Complejo Norte.',
      ),
    ).toBeVisible()
    await expect(c.getByRole('button', { name: 'Crear partido sin turno' })).toBeVisible()
    await userEvent.type(c.getByLabelText('¿A nombre de quién lo anotó el encargado?'), 'Lucho')
    await userEvent.click(c.getByRole('button', { name: 'Buscar' }))
    await expect(await c.findByText('Lo anotó el complejo a ese nombre.')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Crear partido y pasar el link' }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = (args.createAction as ReturnType<typeof fn>).mock.calls[0]![1] as FormData
    await expect(fd.get('linkName')).toBe('Lucho')
  },
}

/** 1C: dos turnos posibles. Se ven cancha y formato, nunca el nombre anotado. */
export const DosCanchas: Story = {
  args: {
    options: sinTurno,
    findAction: fn<FindGridBookingAction>(async () => ({
      success: true,
      outcome: 'choose',
      options: [cancha(2, 5), cancha(4, 7)],
      byName: true,
    })),
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    await expect(await c.findByText('¿Cuál es tu turno?')).toBeVisible()
    await expect(c.getByRole('radio', { name: /Cancha 2 · Fútbol 5/ })).toBeChecked()
    // El radio está oculto: se toca la fila, como en el teléfono.
    await userEvent.click(c.getByText('Cancha 4 · Fútbol 7'))
    await expect(c.getByRole('radio', { name: /Cancha 4 · Fútbol 7/ })).toBeChecked()
    await userEvent.click(c.getByRole('button', { name: 'Crear partido y pasar el link' }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = (args.createAction as ReturnType<typeof fn>).mock.calls[0]![1] as FormData
    await expect(fd.get('linkCourtId')).toBe(cancha(4, 7).courtId)
    await expect(fd.get('format')).toBe('7')
  },
}

/** 1F: la fecha nueva de un Fijo se vincula sola al mismo turno fijo, sin preguntar nombres. */
export const FijoConTurnoFijo: Story = {
  args: {
    options: {
      ...sinTurno,
      canCreateAny: false,
      fijos: [{ ...fijo, role: 'member' }],
      tenants: [],
    },
    findAction: fn<FindGridBookingAction>(async () => ({
      success: true,
      outcome: 'choose',
      options: [cancha(2, 5, 'fijo')],
      byName: false,
    })),
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(await c.findByText('Es el mismo turno fijo del grupo.')).toBeVisible()
    await waitFor(() =>
      expect(args.findAction).toHaveBeenCalledWith(
        expect.objectContaining({ fijoId: fijo.id, name: null }),
      ),
    )
  },
}

/** Tope del día: se arma sin turno, con el aviso. */
export const TopeDeBusquedas: Story = {
  args: {
    options: sinTurno,
    findAction: fn<FindGridBookingAction>(async () => ({
      success: false,
      error: 'Ya buscaste muchas veces hoy. Mañana podés vincular el turno desde el partido.',
    })),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    await expect(await c.findByText(/Ya buscaste muchas veces hoy/)).toBeVisible()
    await expect(c.getByRole('button', { name: 'Crear partido sin turno' })).toBeVisible()
  },
}

/** Capitán de un club oficial: "Partido de Mi Club", sin elegir el cupo. */
export const PartidoDeMiClub: Story = {
  args: { options: sinTurno, club: { name: 'Deportivo Potrero' }, initialClub: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('radio', { name: /Partido de Mi Club/ })).toBeChecked()
    await expect(c.getByText(/Juegan hasta 7 por club/)).toBeVisible()
    await expect(c.queryByRole('group', { name: 'En cancha' })).not.toBeInTheDocument()
  },
}
