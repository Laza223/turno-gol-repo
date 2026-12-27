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

const sent = (action: unknown) => (action as ReturnType<typeof fn>).mock.calls[0]![1] as FormData

async function openDialog(trigger: HTMLElement) {
  await userEvent.click(trigger)
  return within(await screen.findByRole('dialog'))
}

async function pickDay(canvasElement: HTMLElement, label: RegExp | string) {
  const c = within(canvasElement)
  const d = await openDialog(c.getByRole('button', { name: /^Día/i }))
  await userEvent.click(d.getByRole('button', { name: label }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
}

async function pickHour(canvasElement: HTMLElement, label: RegExp | string = '21:00 hs') {
  const c = within(canvasElement)
  const d = await openDialog(c.getByRole('button', { name: /^Hora/i }))
  await userEvent.click(d.getByRole('button', { name: label }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
}

async function openComplexSheet(canvasElement: HTMLElement) {
  const c = within(canvasElement)
  return openDialog(c.getByRole('button', { name: /^Complejo:/ }))
}

async function openFormatSheet(canvasElement: HTMLElement) {
  const c = within(canvasElement)
  return openDialog(c.getByRole('button', { name: /^Formato y cupos:/ }))
}

async function pickKind(canvasElement: HTMLElement, name: RegExp | string) {
  const c = within(canvasElement)
  const d = await openDialog(c.getByRole('button', { name: /^Tipo de partido:/ }))
  await userEvent.click(d.getByRole('button', { name }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
}

/** "Armar en otro horario": el Fijo queda elegido y el día y la hora se eligen por hoja. */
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
    await expect(c.getByRole('button', { name: /Día.*Mañana · Mar 15/i })).toBeVisible()
    await expect(c.getByRole('button', { name: /Hora.*21:00 hs/i })).toBeVisible()
    await expect(args.findAction).not.toHaveBeenCalled()
    await pickDay(canvasElement, /Mié 16/)
    // Con cambiar solo el día ya busca el turno, a la hora del grupo.
    await waitFor(() =>
      expect(args.findAction).toHaveBeenCalledWith(
        expect.objectContaining({ date: '2026-12-16', time: '21:00', fijoId: fijo.id }),
      ),
    )
    await pickHour(canvasElement, '22:00 hs')
    await userEvent.click(c.getByRole('button', { name: /^Crear/ }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = sent(args.createAction)
    await expect(fd.get('otherSlot')).toBe('1')
    await expect(fd.get('fijoId')).toBe(fijo.id)
    await expect(fd.get('date')).toBe('2026-12-16')
    await expect(fd.get('time')).toBe('22:00')
  },
}

/** El grupo juega 21:15, que no está en la lista en punto: se ofrece igual y es la que abre. */
export const OtroHorarioConHoraPropia: Story = {
  args: {
    options: { ...sinTurno, fijos: [{ ...fijo, localTime: '21:15' }] },
    initialFijoId: fijo.id,
    otherSlot: true,
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: /Hora.*21:15 hs/i })).toBeVisible()
  },
}

/** A: con turno reservado. Complejo, día, hora y formato salen de la reserva. */
export const ConTurno: Story = {
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Complejo Norte · Cancha 2')).toBeVisible()
    await expect(c.getByText('Turno reservado')).toBeVisible()
    await expect(c.getByText(fijo.name)).toBeVisible()
    await expect(c.getByRole('button', { name: 'Formato y cupos: F5 · 10 jug.' })).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Crear y pasar el link' }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = sent(args.createAction)
    await expect(fd.get('bookingId')).toBe(conTurno.booking!.id)
    await expect(fd.get('fijoId')).toBe(fijo.id)
  },
}

/** B: sin turno. Formato, día (7 días) y hora (solo en punto) desde bottom sheets. */
export const SinTurno: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Complejo Norte')).toBeVisible()
    await expect(c.getByText('Sin turno')).toBeVisible()
    await expect(c.getByText('Quedás anotado · Faltan 9 lugares')).toBeVisible()
    // Nadie eligió la hora: el botón lo dice y no arma nada.
    await expect(c.getByRole('button', { name: 'Elegí la hora' })).toBeDisabled()

    // Hoja de día: próximos 7 días.
    const dayDialog = await openDialog(c.getByRole('button', { name: /^Día/i }))
    await expect(
      within(dayDialog.getByRole('group', { name: 'Día' })).getAllByRole('button'),
    ).toHaveLength(7)
    await userEvent.click(dayDialog.getByRole('button', { name: /Mañana · Mar 15/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    // Hoja de hora: solo horarios en punto, sin medias horas.
    const hourDialog = await openDialog(c.getByRole('button', { name: /^Hora/i }))
    await expect(hourDialog.getByRole('button', { name: '20:00 hs' })).toBeVisible()
    await expect(hourDialog.queryByRole('button', { name: /20:30/ })).not.toBeInTheDocument()
    await userEvent.click(hourDialog.getByRole('button', { name: '20:00 hs' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    // Switch de turno fijo con subtítulo dinámico según día y hora.
    const fijoSwitch = c.getByRole('switch', { name: /Turno fijo/ })
    await expect(fijoSwitch).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(fijoSwitch)
    await expect(fijoSwitch).toHaveAttribute('aria-checked', 'true')
    await expect(c.getByText('Todos los martes · 20:00 hs')).toBeVisible()

    // Hoja de formato y cupos.
    const fmtDialog = await openFormatSheet(canvasElement)
    await userEvent.click(fmtDialog.getByRole('button', { name: /F7/ }))
    await expect(
      within(fmtDialog.getByRole('group', { name: 'Cuántos en cancha' })).getByRole('status'),
    ).toHaveTextContent('14')
    await userEvent.click(fmtDialog.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(c.getByRole('button', { name: 'Formato y cupos: F7 · 14 jug.' })).toBeVisible()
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
    await expect(c.getByRole('button', { name: /^Hora/i })).toBeDisabled()
    const d = await openComplexSheet(canvasElement)
    await userEvent.click(d.getByRole('button', { name: /Complejo Sur/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(c.getByRole('button', { name: 'Elegí la hora' })).toBeDisabled()
    await pickHour(canvasElement, '21:00 hs')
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
    await expect(within(canvasElement).getByText('Complejo Sur')).toBeVisible()
  },
}

/** El complejo figura cerrado ese día: se avisa dentro de la hoja de hora y deja elegir igual. */
export const ComplejoCerrado: Story = {
  args: {
    options: { ...sinTurno, tenants: [{ ...sinTurno.tenants[0]!, closedDates: ['2026-12-14'] }] },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const d = await openDialog(c.getByRole('button', { name: /^Hora/i }))
    await expect(d.getByText(/Ese día el complejo figura cerrado/)).toBeVisible()
  },
}

/** Miembro de un Fijo fuera de la lista: solo su Fijo, con día y hora del grupo. */
export const MiembroDeFijo: Story = {
  args: { options: { ...sinTurno, canCreateAny: false, fijos: [fijo], tenants: [] } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Complejo Norte')).toBeVisible()
    await expect(c.getByRole('button', { name: /Día.*Mañana · Mar 15/i })).toBeVisible()
    await expect(c.getByRole('button', { name: /Hora.*21:00 hs/i })).toBeDisabled()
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

/** 1A: lo encuentra solo. El formato sale de la cancha y el badge pasa a Turno confirmado. */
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
    await expect(await c.findByText('Turno confirmado')).toBeVisible()
    // F7: el cupo se acomoda al formato de la cancha encontrada.
    await expect(c.getByRole('button', { name: 'Formato y cupos: F7 · 14 jug.' })).toBeVisible()

    // En la hoja de complejo se ve el detalle encontrado.
    const d = await openComplexSheet(canvasElement)
    await expect(d.getByText('Encontramos tu turno')).toBeVisible()
    await expect(d.getByText('Te lo anotó el complejo a tu nombre.')).toBeVisible()
    await userEvent.click(d.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(c.getByRole('button', { name: 'Crear y pasar el link' }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = sent(args.createAction)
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
    await expect(await c.findByText('Turno confirmado')).toBeVisible()
    const d = await openComplexSheet(canvasElement)
    await userEvent.click(d.getByRole('button', { name: 'No es mi turno' }))
    await userEvent.click(d.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(c.getByText('Sin turno')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Crear partido sin turno' }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = sent(args.createAction)
    await expect(fd.get('linkMode')).toBe('none')
  },
}

/** 1B, estado final: no hay turno a nombre de la cuenta y queda abierto el campo de nombre (axe lo revisa). */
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
    await expect(await c.findByRole('button', { name: 'Crear partido sin turno' })).toBeVisible()
    const d = await openComplexSheet(canvasElement)
    await expect(d.getByLabelText('¿A nombre de quién lo anotó el encargado?')).toBeVisible()
    await expect(d.getByRole('button', { name: 'Buscar' })).toBeVisible()
  },
}

/** 1B: no coincide el nombre de la cuenta; busca por el nombre que escribe dentro de la hoja. */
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
    await expect(await c.findByRole('button', { name: 'Crear partido sin turno' })).toBeVisible()
    const d = await openComplexSheet(canvasElement)
    await expect(
      d.getByText('No encontramos un turno con tu nombre y apellido a esa hora en Complejo Norte.'),
    ).toBeVisible()
    await userEvent.type(d.getByLabelText('¿A nombre de quién lo anotó el encargado?'), 'Lucho')
    await userEvent.click(d.getByRole('button', { name: 'Buscar' }))
    await expect(await d.findByText('Lo anotó el complejo a ese nombre.')).toBeVisible()
    await userEvent.click(d.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await userEvent.click(c.getByRole('button', { name: 'Crear y pasar el link' }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = sent(args.createAction)
    await expect(fd.get('linkName')).toBe('Lucho')
  },
}

/** 1C: dos turnos posibles. Se eligen dentro de la hoja de complejo, nunca mostrando el nombre anotado. */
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
    await expect(await c.findByText(/2 turnos/)).toBeVisible()
    const d = await openComplexSheet(canvasElement)
    await expect(d.getByText('¿Cuál es tu turno?')).toBeVisible()
    await expect(d.getByRole('radio', { name: /Cancha 2 · Fútbol 5/ })).toBeChecked()
    await userEvent.click(d.getByText('Cancha 4 · Fútbol 7'))
    await expect(d.getByRole('radio', { name: /Cancha 4 · Fútbol 7/ })).toBeChecked()
    await userEvent.click(d.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await userEvent.click(c.getByRole('button', { name: 'Crear y pasar el link' }))
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = sent(args.createAction)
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
    await expect(await c.findByText('Turno confirmado')).toBeVisible()
    await waitFor(() =>
      expect(args.findAction).toHaveBeenCalledWith(
        expect.objectContaining({ fijoId: fijo.id, name: null }),
      ),
    )
    const d = await openComplexSheet(canvasElement)
    await expect(d.getByText('Es el mismo turno fijo del grupo.')).toBeVisible()
  },
}

/** Tope del día: se arma sin turno, con el aviso en la hoja. */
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
    await expect(await c.findByRole('button', { name: 'Crear partido sin turno' })).toBeVisible()
    const d = await openComplexSheet(canvasElement)
    await expect(d.getByText(/Ya buscaste muchas veces hoy/)).toBeVisible()
  },
}

/** Capitán de un club oficial: "Mi Club", sin lista ni cupo manual. */
export const PartidoDeMiClub: Story = {
  args: { options: sinTurno, club: { name: 'Deportivo Potrero' }, initialClub: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Mi Club · Deportivo Potrero')).toBeVisible()
    await expect(c.queryByRole('button', { name: /Pegar lista/ })).not.toBeInTheDocument()
    await expect(c.getByText(/Juegan hasta 7 por club/)).toBeVisible()
  },
}

// ─── La cancha dibujada y la lista de WhatsApp ───────────────────────────────

const LISTA =
  'Fulbito jueves 21 hs ⚽\n1. Fede 🧤\n2. Juanma\n3- Tomi\n4) Leo\n5. Rama 🧤\n6. Gonza\n7. Facu\n8. Mati\n9. Lucho\n10. Nico'

/** Tocar un arco es atajar; "Solo lo armo, no juego" saca mi ficha. */
export const TocarMiLugar: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    await expect(c.getByRole('button', { name: 'Lugar 1, vos' })).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Solo lo armo, no juego' }))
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
    const d = await openDialog(within(canvasElement).getByRole('button', { name: /Pegar lista/ }))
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
    await waitFor(() => expect(c.getByText(/Cancha completa · 10\/10/)).toBeVisible())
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
    const d = await openDialog(within(canvasElement).getByRole('button', { name: /Pegar lista/ }))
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
    await userEvent.click(c.getByRole('button', { name: 'Solo lo armo, no juego' }))
    const d = await openDialog(c.getByRole('button', { name: /Pegar lista/ }))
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

    // Sumo 2 lugares desde la hoja de Formato y cupos.
    const fmt = await openFormatSheet(canvasElement)
    for (let i = 0; i < 2; i++) await userEvent.click(fmt.getByRole('button', { name: 'Uno más' }))
    await userEvent.click(fmt.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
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
    const fmt = await openFormatSheet(canvasElement)
    await userEvent.click(fmt.getByRole('button', { name: /F11/ }))
    for (let i = 0; i < 4; i++) await userEvent.click(fmt.getByRole('button', { name: 'Uno más' }))
    await expect(
      within(fmt.getByRole('group', { name: 'Cuántos en cancha' })).getByRole('status'),
    ).toHaveTextContent('26')
    await userEvent.click(fmt.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(c.getAllByRole('button', { name: /, (libre|vos)$/ })).toHaveLength(26)
  },
}

/** Un partido suelto abre con arqueros; al rotar, no hay arcos ni guantes, y nadie va de arquero. */
export const RotamosElArco: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await pickHour(canvasElement)
    const gkBtn = c.getByRole('button', { name: 'Con arqueros' })
    await expect(gkBtn).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(c.getByRole('button', { name: 'Arco 1, libre' }))
    await userEvent.click(gkBtn)
    await expect(c.getByRole('button', { name: 'Rotamos el arco' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(c.queryByRole('button', { name: /^Arco/ })).not.toBeInTheDocument()
    await expect(c.getAllByRole('button', { name: /^Lugar \d+, / })).toHaveLength(10)
    await userEvent.click(c.getByRole('button', { name: 'Lugar 10, libre' }))
    await expect(c.getByRole('button', { name: 'Lugar 10, vos' })).toBeVisible()

    const d = await openDialog(c.getByRole('button', { name: /Pegar lista/ }))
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
    await pickKind(canvasElement, /Fijo nuevo/)
    await expect(c.getByRole('button', { name: 'Rotamos el arco' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await pickKind(canvasElement, new RegExp(fijo.name))
    await expect(c.getByRole('button', { name: 'Con arqueros' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // Lo que se toca manda, aunque después cambie de partido.
    await userEvent.click(c.getByRole('button', { name: 'Con arqueros' }))
    await expect(c.getByRole('button', { name: 'Rotamos el arco' })).toBeVisible()
    await pickKind(canvasElement, /Partido suelto/)
    await expect(c.getByRole('button', { name: 'Rotamos el arco' })).toBeVisible()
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
    await pickKind(canvasElement, /Fijo nuevo/)
    await expect(c.getByRole('button', { name: 'Con arqueros' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  },
}
