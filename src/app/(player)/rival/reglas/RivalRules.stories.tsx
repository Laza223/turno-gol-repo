import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import { RivalRules } from './RivalRules'

const meta = {
  title: 'Player/Rival/RivalRules',
  component: RivalRules,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/rival/reglas' } },
  },
  args: { version: 'rival-fase1-2026-12-11' },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient min-h-dvh text-portal-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RivalRules>

export default meta
type Story = StoryObj<typeof meta>

export const Reglas: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 1, name: 'Reglas de RIVAL' })).toBeVisible()
    await expect(canvas.getAllByRole('listitem').length).toBeGreaterThan(9)
    await expect(canvas.getByText('Versión rival-fase1-2026-12-11')).toBeVisible()
  },
}
