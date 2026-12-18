import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { NOW } from '../club-fixtures'
import { FoundWizard } from './FoundWizard'

const meta = {
  title: 'Player/Rival/Fase1/FoundWizard',
  component: FoundWizard,
  parameters: { layout: 'fullscreen' },
  args: {
    tenants: [
      { id: '00000000-0000-4000-8000-000000000090', name: 'Complejo Norte', city: 'Rosario' },
    ],
    now: NOW,
    needsCard: false,
    defaultNickname: 'Nico',
    checkNameAction: fn(() => Promise.resolve({ success: true as const, free: true })),
    foundAction: fn(() =>
      Promise.resolve({
        success: true as const,
        clubId: '00000000-0000-4000-8000-000000000001',
        inviteUrl: 'http://localhost:3000/rival/fichar/K3P9ABCDEFGHJKMNPQRSTUVWXYZ23456',
        createdAt: NOW.toISOString(),
      }),
    ),
    acceptAction: fn(() => Promise.resolve({ success: true as const })),
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof FoundWizard>

export default meta
type Story = StoryObj<typeof meta>

/** 3B → 3C → 3D → m1. */
export const Fundar: Story = {
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await userEvent.type(c.getByLabelText('Nombre del club'), 'Deportivo Potrero')
    await expect(c.getByLabelText('Siglas del escudo')).toHaveValue('DP')
    await expect(await c.findByText('Está libre')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Seguir' }))
    await userEvent.click(
      within(c.getByRole('group', { name: 'Color principal' })).getByRole('button', {
        name: 'Rojo',
      }),
    )
    await userEvent.click(c.getByRole('button', { name: 'Seguir' }))
    await userEvent.click(c.getByRole('button', { name: 'Fundar club' }))
    await expect(args.foundAction).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Deportivo Potrero', initials: 'DP', number: 10 }),
    )
    await expect(await c.findByRole('dialog', { name: 'Deportivo Potrero' })).toBeVisible()
  },
}
