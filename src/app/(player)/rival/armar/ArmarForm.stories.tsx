import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { ArmarOptions, MyFijo } from '@/modules/rival/matchday.types'
import type { CreateMatchdayAction } from '../matchday-actions'
import { GlassRivalRoot } from '../stadium/GlassRivalRoot'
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
    createAction: fn<CreateMatchdayAction>(async () => ({ success: true as const })),
    acceptCardAction: fn(async () => ({ success: true as const })),
  },
  decorators: [
    (Story) => (
      <div data-portal-glass="" className="min-h-dvh bg-portal-bg">
        <GlassRivalRoot>
          <Story />
        </GlassRivalRoot>
      </div>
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

/** B: sin turno reservado. Sin avisos ámbar ni jerga de grilla; linkMode=auto silencioso. */
export const SinTurno: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Complejo Norte')).toBeVisible()
    await expect(c.queryByText(/Sin turno/i)).not.toBeInTheDocument()
    await expect(c.getByText('Quedás anotado · Faltan 9 lugares')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Elegí la hora' })).toBeDisabled()

    await pickHour(canvasElement, '20:00 hs')
    const submitBtn = c.getByRole('button', { name: 'Crear y pasar el link' })
    await expect(submitBtn).toBeEnabled()

    const fijoSwitch = c.getByRole('switch', { name: /Turno fijo/ })
    await expect(fijoSwitch).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(fijoSwitch)
    await expect(fijoSwitch).toHaveAttribute('aria-checked', 'true')

    const fmtDialog = await openFormatSheet(canvasElement)
    await userEvent.click(fmtDialog.getByRole('button', { name: /F7/ }))
    await userEvent.click(fmtDialog.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(submitBtn)
    await waitFor(() => expect(args.createAction).toHaveBeenCalledTimes(1))
    const fd = sent(args.createAction)
    await expect(fd.get('linkMode')).toBe('auto')
  },
}

const otroComplejo = {
  ...sinTurno.tenants[0]!,
  id: '00000000-0000-4000-8000-0000000000a2',
  name: 'Complejo Sur',
}

/** Dos complejos y ninguno conocido: el CTA indica exactamente qué falta elegir. */
export const SinComplejoElegido: Story = {
  args: { options: { ...sinTurno, tenants: [...sinTurno.tenants, otroComplejo] } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: 'Elegí el complejo' })).toBeDisabled()
    const d = await openComplexSheet(canvasElement)
    await userEvent.click(d.getByRole('button', { name: /Complejo Sur/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(c.getByRole('button', { name: 'Elegí la hora' })).toBeDisabled()
  },
}

/** Primera vez en RIVAL: pide el apodo al confirmar, sin pantalla aparte. */
export const PideApodo: Story = {
  args: {
    createAction: fn<CreateMatchdayAction>(async () => ({
      success: false as const,
      error: 'Elegí tu apodo.',
      code: 'welcome_required' as const,
    })),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Crear y pasar el link' }))
    await expect(await screen.findByRole('dialog')).toBeVisible()
  },
}

/** Pegar lista de WhatsApp y ver los jugadores en la cancha. */
export const PegarLaLista: Story = {
  args: { options: sinTurno },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const d = await openDialog(c.getByRole('button', { name: 'Pegar lista' }))
    await userEvent.type(d.getByLabelText('La lista de WhatsApp'), '1. Fede\n2. Juanma\n3. Tomi')
    await userEvent.click(d.getByRole('button', { name: 'Sumar a los 3' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(c.getByRole('button', { name: 'Lista · 3' })).toBeVisible()
  },
}
