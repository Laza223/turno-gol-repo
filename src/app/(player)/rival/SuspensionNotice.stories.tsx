import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { SuspensionNotice } from './SuspensionNotice'

const meta = {
  title: 'Player/Rival/SuspensionNotice',
  component: SuspensionNotice,
  parameters: { layout: 'fullscreen' },
  args: {
    suspension: { reason: 'foreign_booking', endsAt: new Date('2026-12-30T15:00:00Z') },
  },
} satisfies Meta<typeof SuspensionNotice>

export default meta
type Story = StoryObj<typeof meta>

export const ConFecha: Story = {}
export const SinFecha: Story = { args: { suspension: { reason: 'aggression', endsAt: null } } }
