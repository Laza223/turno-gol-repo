import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import { RivalEnforcementView } from './rival-enforcement-view'

// Personas y complejo inventados.
const booking = {
  matchdayId: 'm1',
  bookingId: 'b1',
  tenantName: 'Complejo de prueba',
  courtName: 'Cancha 2',
  startsAt: new Date('2026-12-28T00:00:00Z'),
  bookedAs: 'Juan Pérez',
  creatorId: 'p1',
  creatorNickname: 'Rulo',
  creatorName: 'Pedro Gómez',
  creatorSuspended: false,
}

const ok = () => fn(async () => ({ success: true as const }))

const meta = {
  title: 'SuperAdmin/RivalTurnosYSuspensiones',
  component: RivalEnforcementView,
  parameters: { layout: 'padded', nextjs: { appDirectory: true } },
  args: {
    query: '',
    bookings: [
      booking,
      { ...booking, matchdayId: 'm2', bookedAs: 'Los del jueves', creatorSuspended: true },
    ],
    suspensions: [
      {
        id: 's1',
        nickname: 'Tito',
        accountName: 'Ana López',
        reason: 'foreign_booking' as const,
        since: new Date('2026-12-22T15:00:00Z'),
        endsAt: new Date('2026-12-29T15:00:00Z'),
      },
    ],
    actions: { release: ok(), suspend: ok(), lift: ok() },
  },
} satisfies Meta<typeof RivalEnforcementView>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Vacio: Story = { args: { bookings: [], suspensions: [] } }

/** Sin plazo y motivo elegidos no se puede confirmar. */
export const Suspender: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getAllByRole('button', { name: 'Suspender' })[0]!)
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByText('Sus reservas no cambian.')).toBeVisible())
    await userEvent.click(within(dialog).getByRole('radio', { name: '7 días' }))
    await userEvent.click(
      within(dialog).getByRole('radio', { name: 'Usó un turno que no era suyo' }),
    )
    await waitFor(() => expect(within(dialog).getByRole('radio', { name: '7 días' })).toBeChecked())
  },
}
