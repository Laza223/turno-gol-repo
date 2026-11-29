import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import RivalAlertsList from './RivalAlertsList'

/** "Avisos de partidos" en Cuenta: los avisos por mail de RIVAL, uno por complejo, y su baja. */
const meta = {
  title: 'Player/Configuracion/RivalAlertsList',
  component: RivalAlertsList,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient max-w-[35rem] p-4 text-portal-ink">
        <Story />
      </div>
    ),
  ],
  args: {
    alerts: [
      { tenantId: 't1', tenantName: 'El Potrero Fútbol', onlyGoalkeeper: false },
      { tenantId: 't2', tenantName: 'La Canchita de Fisherton', onlyGoalkeeper: true },
    ],
    unsubscribeAction: fn(async () => ({ success: true as const })),
  },
} satisfies Meta<typeof RivalAlertsList>

export default meta
type Story = StoryObj<typeof meta>

export const ConAvisos: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Solo si buscan arquero')).toBeInTheDocument()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Dejar de avisarme de El Potrero Fútbol' }),
    )
    await expect(
      await canvas.findByText('Listo, no te avisamos más de El Potrero Fútbol.'),
    ).toBeInTheDocument()
    await expect(args.unsubscribeAction).toHaveBeenCalledTimes(1)
    await expect(canvas.queryByText('El Potrero Fútbol')).not.toBeInTheDocument()
  },
}

export const SinAvisos: Story = {
  args: { alerts: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('link', { name: 'Ver partidos abiertos' })).toHaveAttribute(
      'href',
      '/rival',
    )
  },
}
