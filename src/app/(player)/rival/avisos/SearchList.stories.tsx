import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import type { SearchListItem } from '@/modules/rival/search.types'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { SearchList } from './SearchList'

const NOW = new Date('2026-12-15T15:00:00Z') // martes 15 dic, 12:00 ART

const item = (over: Partial<SearchListItem>): SearchListItem => ({
  href: '/rival/aviso/00000000-0000-4000-8000-000000000001',
  tenantName: 'Complejo Norte',
  startsAt: new Date('2026-12-15T21:00:00-03:00'),
  format: 5,
  clubName: null,
  rival: false,
  needPlayers: 2,
  needGoalkeeper: false,
  ...over,
})

const items: SearchListItem[] = [
  item({}),
  item({
    href: '/rival/aviso/00000000-0000-4000-8000-000000000002',
    startsAt: new Date('2026-12-15T22:00:00-03:00'),
    needPlayers: 0,
    needGoalkeeper: true,
    format: 7,
    tenantName: 'La Canchita del Sur',
  }),
  item({
    href: '/rival/aviso/00000000-0000-4000-8000-000000000003',
    startsAt: new Date('2026-12-16T20:00:00-03:00'),
    rival: true,
    needPlayers: 0,
    clubName: 'Deportivo Potrero',
  }),
  item({
    href: '/rival/aviso/00000000-0000-4000-8000-000000000004',
    startsAt: new Date('2026-12-19T19:00:00-03:00'),
    needPlayers: 1,
    needGoalkeeper: true,
    format: 8,
  }),
]

const meta = {
  title: 'Player/Rival/Fase1/SearchList',
  component: SearchList,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: { items, now: NOW },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof SearchList>

export default meta
type Story = StoryObj<typeof meta>

export const ConAvisos: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Hoy' })).toBeVisible()
    await expect(c.getByRole('heading', { name: 'Mañana' })).toBeVisible()
  },
}

export const FiltradoPorArquero: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Arquero' }))
    await expect(c.getByRole('button', { name: 'Arquero' })).toHaveAttribute('aria-pressed', 'true')
    await expect(c.queryByRole('heading', { name: 'Mañana' })).not.toBeInTheDocument()
  },
}

export const SinAvisos: Story = {
  args: { items: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', { name: 'Armar partido' }),
    ).toHaveAttribute('href', '/rival/armar')
  },
}
