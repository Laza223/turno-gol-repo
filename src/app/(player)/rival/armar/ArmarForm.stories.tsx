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

const inGroup = (canvasElement: HTMLElement, group: string, name: string) =>
  within(within(canvasElement).getByRole('group', { name: group })).getByRole('button', { name })
const day = (canvasElement: HTMLElement, name: string) => inGroup(canvasElement, 'Día', name)
const hour = (canvasElement: HTMLElement, name: string) => inGroup(canvasElement, 'Hora', name)
const max = (canvasElement: HTMLElement) =>
  within(within(canvasElement).getByRole('group', { name: 'Cuántos en cancha' })).getByRole(
    'status',
  )
const sent = (action: unknown) => (action as ReturnType<typeof fn>).mock.calls[0]![1] as FormData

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
    await expect(day(canvasElement, 'mar 15')).toHaveAttribute('aria-pressed', 'true')
    await expect(hour(canvasElement, '21:00')).toHaveAttribute('aria-pressed', 'true')
    await expect(args.findAction).not.toHaveBeenCalled()
    await userEvent.click(day(canvasElement, 'mié 16'))
    // Con cambiar solo el día ya busca el turno, a la hora del grupo.
    await waitFor(() =>
      expect(args.findAction).toHaveBeenCalledWith(
        expect.objectContaining({ date: '2026-12-16', time: '21:00', fijoId: fijo.id }),
      ),
    )
    await userEvent.click(hour(canvasElement, '22:00'))
    await userEvent.click(c.getByRole('button', { name: /^Crear/ }))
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
    await expect(hour(canvasElement, '21:15')).toHaveAttribute('aria-pressed', 'true')
  },
}

/** A: con turno reservado. La píldora de la reserva y el Fijo de ese día ya elegido. */
export const ConTurno: Story = {
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Complejo Norte · Cancha 2 · F5')).toBeVisible()
    await expect(c.getByRole('button', { name: /Martes 21:00/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(max(canvasElement)).toHaveTextContent('10')
    await userEvent.click(c.getByRole('button', { name: 'Crear y pasar el link' }))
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
    await expect(c.getByRole('button', { name: 'Suelto' })).toHaveAttribute('aria-pressed', 'true')
    await expect(c.getByText('Complejo Norte')).toBeVisible()
    await expect(c.getByText(/Todavía sin turno reservado/)).toBeVisible()
    // Nadie eligió la hora: el botón lo dice y no arma nada.
    await expect(c.getByRole('button', { name: 'Elegí la hora' })).toBeDisabled()
    await expect(hour(canvasElement, '19:00')).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(c.getByRole('button', { name: 'F7' }))
    await expect(max(canvasElement)).toHaveTextContent('14')
  },
}

const otroComplejo = {
  ...sinTurno.tenants[0]!,
  id: '00000000-0000-4000-8000-0000000000a2',
  name: 'Complejo Sur',
}

/** Dos complejos y ninguno conocido: no viene puesto el primero de la lista. */
export const SinComplejoElegido: Story = {
  args: { options: { ...sinTurno, tenants: [...sinTurno.tenants, otroComplejo] } },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: 'Elegí el complejo' })).toBeDisabled()
    await expect(c.queryByRole('group', { name: 'Hora' })).not.toBeInTheDocument()
    await userEvent.selectOptions(c.getByLabelText('Complejo'), otroComplejo.id)
    await expect(c.getByRole('button', { name: 'Elegí la hora' })).toBeDisabled()
    await userEvent.click(hour(canvasElement, '21:00'))
    // Recién con todo elegido busca el turno, y en ese complejo.
    await waitFor(() =>
      expect(args.findAction).toHaveBeenCalledWith(
        expect.objectContaining({ tenantId: otroComplejo.id, time: '21:00' }),
      ),
    )
    await expect(args.findAction).toHaveBeenCalledTimes(1)
    await expect(await c.findByRole('button', { name: /^Crear/ })).toBeEnabled()
  },
}

/** Ya reservó antes: viene puesto ese complejo. */
export const UltimoComplejo: Story = {
  args: {
    options: {
      ...sinTurno,
      tenants: [...sinTurno.tenants, otroComplejo],
      lastTenantId: otroComplejo.id,
    },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByLabelText('Complejo')).toHaveValue(otroComplejo.id)
  },
}

/** El complejo figura cerrado ese día: se avisa, y se puede seguir si la cancha está igual. */
export const ComplejoCerrado: Story = {
  args: {
    options: { ...sinTurno, tenants: [{ ...sinTurno.tenants[0]!, closedDates: ['2026-12-14'] }] },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/Ese día el complejo figura cerrado/),
    ).toBeVisible()
  },
}

/** Miembro de un Fijo fuera de la lista: solo sus Fijos, sin "Suelto" ni "Fijo nuevo". */
export const MiembroDeFijo: Story = {
  args: { options: { ...sinTurno, canCreateAny: false, fijos: [fijo], tenants: [] } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('button', { name: 'Suelto' })).not.toBeInTheDocument()
    await expect(c.queryByRole('button', { name: 'Fijo nuevo' })).not.toBeInTheDocument()
    await expect(c.getByText('Complejo Norte · 21:00')).toBeVisible()
    // Solo los martes de la ventana.
    await expect(day(canvasElement, 'mar 15')).toHaveAttribute('aria-pressed', 'true')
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
      within(canvasElement).getByRole('button', { name: 'Crear y pasar el link' }),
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
  await userEvent.click(hour(canvasElement, '21:00'))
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
    await expect(c.queryByRole('group', { name: 'Formato' })).not.toBeInTheDocument()
    await expect(c.getByText('Fútbol 7, como tu turno')).toBeVisible()
    await expect(c.queryByText(/Todavía sin turno reservado/)).not.toBeInTheDocument()
    // F7: el cupo se acomoda al formato de la cancha encontrada.
    await expect(max(canvasElement)).toHaveTextContent('14')
    await userEvent.click(c.getByRole('button', { name: 'Crear y pasar el link' }))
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
    await expect(c.getByText(/Todavía sin turno reservado/)).toBeVisible()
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
    await expect(c.queryByText(/Todavía sin turno reservado/)).not.toBeInTheDocument()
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
    await userEvent.click(c.getByRole('button', { name: 'Crear y pasar el link' }))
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
    await userEvent.click(c.getByRole('button', { name: 'Crear y pasar el link' }))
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
      error: 'Ya buscaste muchas veces hoy. Mañana podés buscar tu turno desde el partido.',
    })),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    await expect(await c.findByText(/Ya buscaste muchas veces hoy/)).toBeVisible()
    await expect(c.getByRole('button', { name: 'Crear partido sin turno' })).toBeVisible()
  },
}

/** Capitán de un club oficial: "Mi Club", sin elegir el cupo. */
export const PartidoDeMiClub: Story = {
  args: { options: sinTurno, club: { name: 'Deportivo Potrero' }, initialClub: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: 'Mi Club' })).toHaveAttribute('aria-pressed', 'true')
    await expect(c.queryByText('¿Ya tenés la lista?')).not.toBeInTheDocument()
    await expect(c.getByText(/Juegan hasta 7 por club/)).toBeVisible()
    await expect(c.queryByRole('group', { name: 'Cuántos en cancha' })).not.toBeInTheDocument()
  },
}

// ─── La cancha dibujada y la lista de WhatsApp ───────────────────────────────

const LISTA =
  'Fulbito jueves 21 hs ⚽\n1. Fede 🧤\n2. Juanma\n3- Tomi\n4) Leo\n5. Rama 🧤\n6. Gonza\n7. Facu\n8. Mati\n9. Lucho\n10. Nico'

/** Tocar un arco es atajar; "Lo armo pero no juego" saca mi ficha. */
export const TocarMiLugar: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    await expect(c.getByRole('button', { name: 'Lugar 1, vos' })).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Lo armo pero no juego' }))
    await expect(c.queryByRole('button', { name: /, vos$/ })).not.toBeInTheDocument()
    await userEvent.click(c.getByRole('button', { name: 'Arco 2, libre' }))
    await expect(c.getByRole('button', { name: 'Arco 2, vos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.click(c.getByRole('button', { name: /^Crear/ }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    await expect(sent(args.createAction).get('creatorRole')).toBe('goalkeeper')
    await expect(sent(args.createAction).get('list')).toBeNull()
  },
}

/** La hoja con la lista leída (axe la revisa abierta). */
export const PegarLaLista: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: /¿Ya tenés la lista\?/ }),
    )
    const d = within(await screen.findByRole('dialog'))
    await userEvent.click(d.getByLabelText('La lista de WhatsApp'))
    await userEvent.paste(LISTA)
    await expect(d.getByText(/Encontramos 9 nombres, sin contarte a vos/)).toBeVisible()
    await expect(d.getByRole('button', { name: 'Fede, ataja' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // Con dos arqueros, el guante de los demás espera.
    await expect(d.getByRole('button', { name: 'Tomi, ataja' })).toBeDisabled()
    await expect(d.getByRole('button', { name: 'Sumar a los 9' })).toBeEnabled()
  },
}

/** La lista en la cancha: completa, y viaja solo con los nombres. */
export const ListaEnLaCancha: Story = {
  args: { options: sinTurno },
  play: async (ctx) => {
    const { canvasElement, args } = ctx
    await pickHour(canvasElement)
    await PegarLaLista.play!(ctx)
    await userEvent.click(screen.getByRole('button', { name: 'Sumar a los 9' }))
    const c = within(canvasElement)
    await waitFor(() => expect(c.getByText('Completo')).toBeVisible())
    // La hoja termina de cerrarse: mientras tanto la pantalla está oculta para los lectores.
    await expect(await c.findByRole('button', { name: 'Arco 1, Fede' })).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: /^Crear/ }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const list = JSON.parse(String(sent(args.createAction).get('list'))) as unknown[]
    await expect(list).toHaveLength(9)
    await expect(list[0]).toEqual({ name: 'Fede', goalkeeper: true })
  },
}

/** Más de los que entran: avisa cuántos quedan afuera, y sacar a uno deja entrar al siguiente. */
export const ListaMasLarga: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: /¿Ya tenés la lista\?/ }),
    )
    const d = within(await screen.findByRole('dialog'))
    await userEvent.click(d.getByLabelText('La lista de WhatsApp'))
    await userEvent.paste('Ana, Beto, Caro, Dani, Edu, Fede, Gabi, Hugo, Ivo, Juan, Kevin')
    await expect(d.getByText(/Entran 9\. Quedaron 2 afuera\./)).toBeVisible()
    // El botón queda a la vista aunque la lista sea larga.
    const add = d.getByRole('button', { name: 'Sumar a los 9' })
    await waitFor(() =>
      expect(add.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    )
    await userEvent.click(d.getByRole('button', { name: 'Ana, juega' }))
    await expect(d.getByText(/Quedó 1 afuera\./)).toBeVisible()
  },
}

/** Lo elegido no se pierde: con más lugares entran los que faltaban, y si me sumo no quedo dos veces. */
export const ListaQueAcompania: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Lo armo pero no juego' }))
    await userEvent.click(c.getByRole('button', { name: /¿Ya tenés la lista\?/ }))
    const d = within(await screen.findByRole('dialog'))
    await userEvent.click(d.getByLabelText('La lista de WhatsApp'))
    await userEvent.paste('Nico, Ana, Beto, Caro, Dani, Edu, Fede, Gabi, Hugo, Ivo, Juan, Kevin')
    await userEvent.click(d.getByRole('button', { name: 'Sumar a los 10' }))
    await waitFor(() => expect(c.getByText(/2 de la lista quedaron afuera/)).toBeVisible())
    // La hoja termina de cerrarse: mientras tanto la pantalla está oculta para los lectores.
    await expect(await c.findByRole('button', { name: 'Lugar 1, Nico' })).toBeVisible()
    // Ahora juego: mi nombre deja de ser un invitado y mi lugar es uno solo.
    await userEvent.click(c.getByRole('button', { name: 'Lugar 1, Nico' }))
    await expect(c.getByRole('button', { name: 'Lugar 1, vos' })).toBeVisible()
    await expect(c.queryByRole('button', { name: /, Nico$/ })).not.toBeInTheDocument()
    for (let i = 0; i < 2; i++) await userEvent.click(c.getByRole('button', { name: 'Uno más' }))
    await expect(c.queryByText(/quedaron afuera|quedó afuera/)).not.toBeInTheDocument()
    await userEvent.click(c.getByRole('button', { name: /^Crear/ }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const list = JSON.parse(String(sent(args.createAction).get('list'))) as { name: string }[]
    await expect(list.map((p) => p.name)).toEqual(
      'Ana Beto Caro Dani Edu Fede Gabi Hugo Ivo Juan Kevin'.split(' '),
    )
  },
}

/** F11 con 4 de más: 26 lugares sin pisarse. */
export const CanchaDeOnce: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'F11' }))
    for (let i = 0; i < 4; i++) await userEvent.click(c.getByRole('button', { name: 'Uno más' }))
    await expect(max(canvasElement)).toHaveTextContent('26')
    await expect(c.getAllByRole('button', { name: /, (libre|vos)$/ })).toHaveLength(26)
  },
}

/** Un partido suelto abre con arqueros; al rotar, no hay arcos ni guantes, y nadie va de arquero. */
export const RotamosElArco: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    await expect(c.getByRole('button', { name: 'Con arqueros' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.click(c.getByRole('button', { name: 'Arco 1, libre' }))
    await userEvent.click(c.getByRole('button', { name: 'Rotamos el arco' }))
    await expect(c.queryByRole('button', { name: /^Arco/ })).not.toBeInTheDocument()
    await expect(c.getAllByRole('button', { name: /^Lugar \d+, / })).toHaveLength(10)
    await userEvent.click(c.getByRole('button', { name: 'Lugar 10, libre' }))
    await expect(c.getByRole('button', { name: 'Lugar 10, vos' })).toBeVisible()

    await userEvent.click(c.getByRole('button', { name: /¿Ya tenés la lista\?/ }))
    const d = within(await screen.findByRole('dialog'))
    await userEvent.click(d.getByLabelText('La lista de WhatsApp'))
    await userEvent.paste('1. Fede 🧤\n2. Tomi')
    await expect(d.getByRole('button', { name: 'Fede, juega' })).toBeVisible()
    await expect(d.queryByRole('button', { name: /, ataja$/ })).not.toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Sumar a los 2' }))

    await userEvent.click(await c.findByRole('button', { name: /^Crear/ }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = sent(args.createAction)
    await expect(fd.get('rotatingGoal')).toBe('1')
    await expect(fd.get('creatorRole')).toBe('field')
    await expect(JSON.parse(String(fd.get('list')))).toEqual([
      { name: 'Fede', goalkeeper: false },
      { name: 'Tomi', goalkeeper: false },
    ])
  },
}

/** Un Fijo nuevo abre rotando; uno que se jugó con arqueros, con arqueros. */
export const FijoRecuerdaElArco: Story = {
  args: {
    options: { ...sinTurno, fijos: [{ ...fijo, rotatesGoal: false }] },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const pressed = (name: string) => c.getByRole('button', { name }).getAttribute('aria-pressed')
    await userEvent.click(c.getByRole('button', { name: 'Fijo nuevo' }))
    await expect(pressed('Rotamos el arco')).toBe('true')
    await userEvent.click(c.getByRole('button', { name: fijo.name }))
    await expect(pressed('Con arqueros')).toBe('true')
    // Lo que se toca manda, aunque después cambie de partido.
    await userEvent.click(c.getByRole('button', { name: 'Rotamos el arco' }))
    await userEvent.click(c.getByRole('button', { name: 'Suelto' }))
    await expect(pressed('Rotamos el arco')).toBe('true')
  },
}

/** "Fijo nuevo" en el día y la hora de un grupo que ya tengo: juega como juega ese grupo. */
export const FijoNuevoEnElMismoHorario: Story = {
  args: {
    options: {
      ...conTurno,
      fijos: [{ ...fijo, rotatesGoal: false }],
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Fijo nuevo' }))
    await expect(c.getByRole('button', { name: 'Con arqueros' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  },
}
