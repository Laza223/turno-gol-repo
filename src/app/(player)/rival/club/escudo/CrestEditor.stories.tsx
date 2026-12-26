import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, within } from 'storybook/test'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { days, forming, NOW, official } from '../club-fixtures'
import { CrestEditor } from './CrestEditor'

const meta = {
  title: 'Player/Rival/Fase1/CrestEditor',
  component: CrestEditor,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    club: forming,
    tenants: [
      { id: '00000000-0000-4000-8000-000000000090', name: 'Complejo Norte', city: 'Luján' },
      { id: '00000000-0000-4000-8000-000000000091', name: 'La Canchita del Sur', city: 'Morón' },
    ],
    now: NOW,
    saveAction: fn(async () => ({ success: true as const })),
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof CrestEditor>

export default meta
type Story = StoryObj<typeof meta>

export const EnFormacion: Story = {
  play: async ({ canvasElement }) => {
    // Sin cambios no hay nada para guardar.
    await expect(within(canvasElement).getByRole('button', { name: 'Guardar' })).toBeDisabled()
  },
}

export const CambiadoHacePoco: Story = {
  args: { club: { ...official, visualChangeFrom: days(12) } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText(/Lo podés volver a cambiar desde el/)).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
  },
}
