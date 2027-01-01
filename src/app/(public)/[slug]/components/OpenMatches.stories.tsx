import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import type { OpenSearchItem } from '@/modules/rival/search.types'
import OpenMatches from './OpenMatches'

const TENANT_ID = '11111111-1111-4111-8111-111111111111'

const search = (o: Partial<OpenSearchItem> & { id: string }): OpenSearchItem => ({
  tenantId: TENANT_ID,
  tenantName: 'Complejo Fénix',
  startsAt: new Date('2026-03-15T00:00:00Z'),
  format: 5,
  rival: false,
  needPlayers: 1,
  needGoalkeeper: false,
  clubName: null,
  href: `/rival/aviso/${o.id}`,
  ...o,
})

/** "Partidos abiertos" de la ficha: avisos de jugadores y del complejo en vidrio pintado. */
const meta = {
  title: 'Player/TenantProfile/OpenMatches',
  component: OpenMatches,
  parameters: { layout: 'fullscreen' },
  args: { tenantId: TENANT_ID, slug: 'la-redonda' },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient p-4 text-portal-ink">
        <div className="mx-auto max-w-[566px]">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof OpenMatches>

export default meta
type Story = StoryObj<typeof meta>

/** Dos avisos: uno que busca jugadores y uno que busca rival; cada tarjeta lleva al aviso. */
export const ConPartidos: Story = {
  args: {
    searches: [
      search({ id: 'a', needPlayers: 1 }),
      search({
        id: 'b',
        rival: true,
        needPlayers: 0,
        format: 7,
        startsAt: new Date('2026-03-21T23:00:00Z'),
      }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 2, name: 'Partidos abiertos' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Ver partidos abiertos' })).toHaveAttribute(
      'href',
      `/rival?complejo=${TENANT_ID}`,
    )
    await expect(canvas.getByText('Falta 1 jugador')).toBeVisible()
    await expect(canvas.getByText('Buscan rival')).toBeVisible()
    await expect(canvas.getByRole('link', { name: /Quiero sumarme/ })).toHaveAttribute(
      'href',
      '/rival/aviso/a',
    )
    await expect(canvas.getByRole('link', { name: /Jugarles/ })).toHaveAttribute(
      'href',
      '/rival/aviso/b',
    )
  },
}

/** Sin avisos no hay sección: ni título ni link. */
export const SinPartidos: Story = {
  args: { searches: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('heading')).toBeNull()
    await expect(within(canvasElement).queryByRole('link')).toBeNull()
  },
}

/** Solo avisos que publicó el complejo: cada uno lleva a su página, sin link a RIVAL. */
export const AvisosDelComplejo: Story = {
  args: {
    searches: [],
    calls: [
      {
        id: 'c1',
        kind: 'rival',
        playersWanted: null,
        format: 5,
        startsAt: new Date('2026-03-15T00:00:00Z'),
      },
      {
        id: 'c2',
        kind: 'players',
        playersWanted: 3,
        format: 7,
        startsAt: new Date('2026-03-16T00:00:00Z'),
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole('link')
    await expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/la-redonda/se-busca/c1',
      '/la-redonda/se-busca/c2',
    ])
  },
}
