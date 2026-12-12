import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { ArmarOptions, MyFijo } from '@/modules/rival/matchday.types'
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
    acceptCardAction: fn(async () => ({ success: true as const })),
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
