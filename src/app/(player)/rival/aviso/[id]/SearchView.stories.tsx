import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { SearchPublic } from '@/modules/rival/search.types'
import { LOOK } from '../../club/club-fixtures'
import { SearchView } from './SearchView'

const NOW = new Date('2026-12-15T15:00:00Z') // martes 15 dic, 12:00 ART
const ok = async () => ({ success: true as const })

const search: SearchPublic = {
  tenantName: 'Complejo Norte',
  courtName: 'Cancha 2',
  startsAt: new Date('2026-12-15T21:00:00-03:00'),
  format: 5,
  maxStarters: 10,
  startersCount: 7,
  isOpen: true,
  club: null,
  myStatus: null,
  myRole: null,
  canManage: false,
  amIn: false,
  canChallenge: false,
  code: null,
  rival: false,
  needPlayers: 2,
  needGoalkeeper: true,
}

const rival: SearchPublic = {
  ...search,
  rival: true,
  needPlayers: 0,
  needGoalkeeper: false,
  club: { name: 'Deportivo Potrero', look: LOOK },
}

const meta = {
  title: 'Player/Rival/Fase1/SearchView',
  component: SearchView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    id: '00000000-0000-4000-8000-000000000001',
    search,
    signedIn: true,
    now: NOW,
    whatsappHref: null,
    nickname: 'Nico',
    gates: null,
    actions: {
      applyAction: fn(ok),
      acceptCardAndApplyAction: fn(ok),
      withdrawAction: fn(ok),
      reportAction: fn(ok),
    },
  },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient min-h-dvh text-portal-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SearchView>

export default meta
type Story = StoryObj<typeof meta>

export const FaltanJugadoresYArquero: Story = {
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: 'Ir de jugador' })).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Ir de arquero' }))
    await expect(args.actions.applyAction).toHaveBeenCalledWith(args.id, 'goalkeeper')
  },
}

export const YaTePostulaste: Story = {
  args: { search: { ...search, myStatus: 'pending', myRole: 'field' } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: 'Retirar mi postulación' })).toBeVisible()
    await expect(
      c.getByRole('link', { name: /Ver (otros avisos|partidos abiertos)/ }),
    ).toBeVisible()
    await expect(c.getByRole('link', { name: 'Volver' })).toBeVisible()
  },
}

export const TeAceptaron: Story = {
  args: {
    search: {
      ...search,
      myStatus: 'accepted',
      myRole: 'field',
      amIn: true,
      code: 'K7M2PQRSTVWX',
    },
    whatsappHref: '#whatsapp',
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Estás adentro' })).toBeVisible()
    await expect(c.getByRole('link', { name: 'Escribirle por WhatsApp' })).toBeVisible()
  },
}

export const YaNoEsta: Story = {
  args: { search: { ...search, isOpen: false } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('heading', { name: 'Ese lugar ya no está' }),
    ).toBeVisible()
  },
}

export const BuscanRivalSoyCapitan: Story = {
  args: { search: { ...rival, canChallenge: true } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Jugarles' })).toBeVisible()
  },
}

export const BuscanRivalNoSoyCapitan: Story = {
  args: { search: rival },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('button', { name: 'Jugarles' })).not.toBeInTheDocument()
    await expect(c.getByText(/Para jugarles tenés que ser capitán/)).toBeVisible()
    await expect(
      c.getByRole('link', { name: /Ver (otros avisos|partidos abiertos)/ }),
    ).toBeVisible()
  },
}

export const DenunciarElAviso: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Más opciones' }))
    const reportBtn = await screen.findByRole('button', { name: 'Denunciar aviso' })
    await waitFor(() => expect(reportBtn).toBeVisible())
    await userEvent.click(reportBtn)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'El partido no existe' })).toBeVisible(),
    )
  },
}
