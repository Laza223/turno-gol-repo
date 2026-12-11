import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import ReservaExitoLoading from './loading'

const meta = {
  title: 'Player/BookingResult/ExitoLoading',
  component: ReservaExitoLoading,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient min-h-dvh text-portal-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ReservaExitoLoading>

export default meta
type Story = StoryObj<typeof meta>

/** Skeleton fijo (gota + título + día y hora + pase + botón), en la columna de la reserva confirmada. */
export const Default: Story = {}
