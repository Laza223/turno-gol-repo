import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { FijoPage } from '@/modules/rival/fijo.types'
import { GlassRivalRoot } from '../../stadium/GlassRivalRoot'
import { FijoView } from './FijoView'

const NOW = new Date('2026-12-16T15:00:00Z')
const at = (day: number) => new Date(`2026-12-${String(day).padStart(2, '0')}T00:00:00Z`)

const player = (
  nickname: string,
  points: number,
  extra: Partial<FijoPage['table'][number]> = {},
) => ({
  nickname,
  points,
  played: 6,
  wins: Math.floor(points / 3),
  streak: 0,
  goals: 0,
  isMe: false,
  ...extra,
})

const member = (n: number, nickname: string, extra: Partial<FijoPage['roster'][number]> = {}) => ({
  memberId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  nickname,
  avatarUrl: null,
  isAdmin: false,
  isMe: false,
  ...extra,
})

const data: FijoPage = {
  summary: {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Los del martes',
    nameIsCustom: true,
    weekday: 2,
    localTime: '21:00',
    tenantName: 'Complejo Norte',
    isAdmin: true,
    otherAdmin: null,
    heir: 'Lucho',
    countedDates: 6,
    nextCode: null,
    pending: null,
  },
  table: [
    player('Lucho', 15, { streak: 3, goals: 4 }),
    player('Nico', 12, { isMe: true, goals: 7 }),
    player('Un apodo bien largo', 9, { streak: 2 }),
    player('Fede', 4, { goals: 1 }),
  ],
  history: [
    {
      code: 'K7M2PQRSTVWX',
      startsAt: at(16),
      bookingState: 'verified',
      score: { white: 5, bib: 3 },
      figura: 'Lucho',
      canLoad: false,
    },
    {
      code: 'K7M2PQRSTVWY',
      startsAt: at(9),
      bookingState: 'unlinked',
      score: null,
      figura: null,
      canLoad: true,
    },
    {
      code: 'K7M2PQRSTVWZ',
      startsAt: at(2),
      bookingState: 'lost',
      score: { white: 2, bib: 2 },
      figura: null,
      canLoad: false,
    },
  ],
  roster: [
    member(1, 'Nico', { isMe: true, isAdmin: true }),
    member(2, 'Lucho'),
    member(3, 'Un apodo bien largo'),
  ],
}

const ok = { success: true as const }
const meta = {
  title: 'Player/Rival/Fase1/FijoView',
  component: FijoView,
  parameters: { layout: 'fullscreen' },
  args: {
    data,
    now: NOW,
    backHref: '/hoy',
    renameAction: fn(async () => ok),
    setSlotAction: fn(async () => ok),
    setAdminAction: fn(async () => ok),
    removeAction: fn(async () => ok),
    leaveAction: fn(async () => ok),
    historyAction: fn(async () => ({ ...ok, rows: [] })),
  },
  decorators: [
    (Story) => (
      <div data-portal-glass="" className="min-h-dvh bg-portal-bg">
        <GlassRivalRoot>
          <Story />
        </GlassRivalRoot>
      </div>
    ),
  ],
} satisfies Meta<typeof FijoView>

export default meta
type Story = StoryObj<typeof meta>

export const Tabla: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Los del martes' })).toBeVisible()
    await expect(c.getByText('Martes 21:00 · Complejo Norte')).toBeVisible()
    await expect(c.getAllByRole('row')).toHaveLength(5)
    await expect(c.getByRole('link', { name: 'Armar próximo partido' })).toBeVisible()
  },
}

export const Goles: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Goles' }))
    // Solo quienes hicieron goles, más la fila de títulos.
    await expect(c.getAllByRole('row')).toHaveLength(4)
  },
}

export const TablaEnCero: Story = {
  args: {
    data: {
      ...data,
      table: [],
      summary: {
        ...data.summary,
        countedDates: 0,
        pending: { code: 'K7M2PQRSTVWY', startsAt: at(9) },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'La tabla todavía está en cero' })).toBeVisible()
    await expect(c.queryByRole('link', { name: 'Buscar nuestro turno' })).not.toBeInTheDocument()
  },
}

export const Historial: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Historial' }))
    await expect(c.getByText('★ Figura Lucho')).toBeVisible()
    await expect(c.getByText('Turno cancelado. No suma en la tabla.')).toBeVisible()
    await expect(c.getByRole('link', { name: /Cargar el resultado/ })).toBeVisible()
  },
}

export const Plantel: Story = {
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Plantel' }))
    await expect(c.getByText('Vos · Admin')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Opciones de Lucho' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Sacar del grupo' }))
    // Un toque no alcanza: primero dice qué pasa.
    await expect(
      await screen.findByRole('dialog', { name: '¿Sacar a Lucho del grupo?' }),
    ).toBeInTheDocument()
    await expect(args.removeAction).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Sí, sacar del grupo' }))
    await waitFor(() => expect(args.removeAction).toHaveBeenCalledTimes(1))
  },
}

/** Con la tabla ya en marcha, la fecha sin turno se avisa igual. */
export const FechaSinTurno: Story = {
  args: {
    data: {
      ...data,
      summary: { ...data.summary, pending: { code: 'K7M2PQRSTVWY', startsAt: at(9) } },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('link', { name: 'Buscar nuestro turno' })).not.toBeInTheDocument()
    await expect(c.getByRole('table')).toBeVisible()
  },
}

export const Ajustes: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Ajustes del Fijo' }))
    await expect(await screen.findByLabelText('Nombre del grupo')).toHaveValue('Los del martes')
    // Sin tocar el nombre no hay nada para guardar.
    await expect(
      screen.queryByRole('button', { name: 'Guardar el nombre' }),
    ).not.toBeInTheDocument()
  },
}

export const AjustesCambiarDiaYHora: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Ajustes del Fijo' }))
    await userEvent.click(await screen.findByRole('button', { name: /Día y hora/ }))
    await expect(await screen.findByRole('button', { name: 'Mar' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  },
}

export const SalirDelGrupo: Story = {
  args: { data: { ...data, summary: { ...data.summary, isAdmin: false, otherAdmin: 'Lucho' } } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Ajustes del Fijo' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Salir del grupo' }))
    await expect(await screen.findByText(/Lucho sigue como admin/)).toBeVisible()
  },
}
