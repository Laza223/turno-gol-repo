import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import { PendingSetupBanner } from './pending-setup-banner'

const meta = {
  title: 'Layout/PendingSetupBanner',
  component: PendingSetupBanner,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof PendingSetupBanner>

export default meta
type Story = StoryObj<typeof meta>

export const FaltanLosDos: Story = {
  globals: { viewport: { value: 'mobile-primary', isRotated: false } },
  args: { hours: true, prices: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Faltan tu horario y el precio de tus canchas.',
    )
    await expect(canvas.getByRole('link', { name: 'Cargar' })).toHaveAttribute(
      'href',
      '/settings/horarios',
    )
  },
}

export const FaltaElPrecio: Story = { args: { hours: false, prices: true } }

/** En Horarios no se repite: la pantalla ya pide lo que falta. */
export const EnHorarios: Story = {
  args: { hours: true, prices: true },
  parameters: { nextjs: { navigation: { pathname: '/settings/horarios' } } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('status')).toBeNull()
  },
}
