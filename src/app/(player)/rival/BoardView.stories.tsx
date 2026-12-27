import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { GateState } from '@/app/(public)/[slug]/reservar/actions'
import type { UnifiedBoardItem } from '@/modules/rival/board-unified'
import type { RivalFormResult } from './actions'
import { BoardView } from './BoardView'

// Reloj congelado: sábado 2026-03-14, 15:30 ART.
const NOW = new Date('2026-03-14T18:30:00Z')

const items: UnifiedBoardItem[] = [
  {
    id: 'search-s1',
    source: 'player',
    href: '/rival/aviso/s1',
    tenantId: 't1',
    tenantName: 'El Galpón',
    startsAt: new Date('2026-03-14T22:00:00Z'), // hoy 19:00
    format: 5,
    badge: 'Faltan 2 jugadores',
    isRival: false,
    needsPlayer: true,
    needsGoalkeeper: false,
    ctaLabel: 'Quiero sumarme',
  },
  {
    id: 'call-c1',
    source: 'complex',
    href: '/open-door/se-busca/c1',
    tenantId: 't2',
    tenantName: 'Open Door',
    startsAt: new Date('2026-03-14T23:00:00Z'), // hoy 20:00
    format: 5,
    badge: 'Falta arquero',
    isRival: false,
    needsPlayer: false,
    needsGoalkeeper: true,
    ctaLabel: 'Quiero sumarme',
  },
  {
    id: 'call-c2',
    source: 'complex',
    href: '/el-galpon/se-busca/c2',
    tenantId: 't1',
    tenantName: 'El Galpón',
    startsAt: new Date('2026-03-15T22:00:00Z'), // mañana 19:00
    format: 7,
    badge: 'Buscan rival',
    isRival: true,
    needsPlayer: false,
    needsGoalkeeper: false,
    ctaLabel: 'Jugarles',
  },
  {
    id: 'search-s2',
    source: 'player',
    href: '/rival/aviso/s2',
    tenantId: 't2',
    tenantName: 'Open Door',
    startsAt: new Date('2026-03-18T22:30:00Z'), // miércoles 18 · 19:30
    format: 5,
    badge: 'Falta 1 jugador',
    isRival: false,
    needsPlayer: true,
    needsGoalkeeper: false,
    ctaLabel: 'Quiero sumarme',
  },
]

const idle = async (): Promise<GateState> => ({ status: 'idle' })

const tenants = [
  { id: 't1', name: 'El Galpón' },
  { id: 't2', name: 'Open Door' },
]

const meta = {
  title: 'Player/Rival/BoardView',
  component: BoardView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/rival' } },
  },
  args: {
    items,
    tenants,
    selectedTenantId: null,
    selectedRole: 'all',
    now: NOW,
    alert: {
      alertTenants: tenants,
      signedIn: true,
      subscribed: [],
      subscribeAction: fn(async (): Promise<RivalFormResult> => ({ success: true })),
      unsubscribeAction: fn(async (): Promise<RivalFormResult> => ({ success: true })),
    },
    entry: { sendMagicLink: fn(idle), startGoogle: fn(idle) },
  },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient min-h-dvh text-portal-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardView>

export default meta
type Story = StoryObj<typeof meta>

/** Feed único mezclando avisos de jugadores y `match_calls` con badge "Publicado por el complejo". */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 1, name: 'Rival' })).toBeInTheDocument()
    await expect(canvas.getByRole('heading', { name: 'Hoy' })).toBeInTheDocument()
    await expect(canvas.getByRole('heading', { name: 'Mañana' })).toBeInTheDocument()
    await expect(canvas.getByRole('heading', { name: 'Próximos días' })).toBeInTheDocument()
    await expect(canvas.getAllByText('Publicado por el complejo')).toHaveLength(2)
    await expect(
      canvas.getByRole('link', { name: /Faltan 2 jugadores.*El Galpón/ }),
    ).toHaveAttribute('href', '/rival/aviso/s1')
    await expect(canvas.getByRole('link', { name: /Falta arquero.*Open Door/ })).toHaveAttribute(
      'href',
      '/open-door/se-busca/c1',
    )
    await expect(canvas.getByRole('link', { name: 'Arquero' })).toHaveAttribute(
      'href',
      '/rival?rol=arquero',
    )
  },
}

/** Sin sesión, "+ Armar" abre el modal de ingreso de RIVAL. */
export const SinSesion: Story = {
  args: { alert: { ...meta.args.alert, signedIn: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: '+ Armar' }))
    const dialog = await screen.findByRole('dialog')
    await expect(dialog.querySelector('input[name="next"]')).toHaveValue('/rival/armar')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  },
}

export const FiltradoPorComplejo: Story = {
  args: { items: items.filter((i) => i.tenantId === 't2'), selectedTenantId: 't2' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('link', { name: 'Open Door' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(canvas.queryByText('Faltan 2 jugadores')).toBeNull()
  },
}

export const Vacio: Story = {
  args: { items: [], tenants: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('heading', { name: 'Todavía no hay partidos abiertos.' }),
    ).toBeInTheDocument()
    await expect(canvas.getByRole('link', { name: 'Avisame cuando haya' })).toHaveAttribute(
      'href',
      '#avisame',
    )
    await expect(canvas.getByRole('link', { name: 'Armar partido' })).toHaveAttribute(
      'href',
      '/rival/armar',
    )
  },
}

export const FiltradoSinPartidos: Story = {
  args: { items: [], selectedTenantId: 't2' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('No hay avisos con ese filtro por ahora.')).toBeInTheDocument()
    await expect(canvas.getByRole('button', { name: 'Avisame de partidos en' })).toHaveTextContent(
      'Open Door',
    )
    await expect(canvas.getByRole('button', { name: 'Avisarme por mail' })).toBeEnabled()
  },
}
