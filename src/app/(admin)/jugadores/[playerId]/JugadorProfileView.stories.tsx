import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, within } from 'storybook/test'
import type { BanCheckResult } from '@/modules/bans/ban.service'
import { uid } from '@/test/fixtures/ids'
import { daysFromNow } from '@/test/fixtures/clock'
import {
  PLAYER_HISTORY_PAGE_SIZE,
  type PlayerProfile,
  type PlayerStats,
  type PlayerBookingRow,
  type PlayerFixedSlotRow,
} from '../queries'
import { JugadorProfileView } from './JugadorProfileView'
import { withAdminHeader } from '@/test/storybook/with-admin-header'

/**
 * `PlayerProfile`/`PlayerStats`/`PlayerBookingRow` vienen de `../queries.ts`
 * (route-local, sin *.types.ts propio) y `BanCheckResult` de
 * `@/modules/bans/ban.service` — ambos con `import type`, se borran al
 * compilar. Mismo patrón que reservas/[id]/BookingDetailCard.stories.tsx.
 */
const profile = (overrides: Partial<PlayerProfile> = {}): PlayerProfile => ({
  playerId: uid(231),
  name: 'Tomás Ibáñez',
  email: 'tomas.ibanez@example.com',
  phone: '+54 9 11 3344-5566',
  status: 'active',
  firstSeenAt: '2025-06-01T00:00:00.000Z',
  lastBookingAt: '2026-03-10T19:00:00.000Z',
  tags: [],
  ...overrides,
})

const stats = (overrides: Partial<PlayerStats> = {}): PlayerStats => ({
  total: 14,
  completed: 12,
  noShow: 2,
  canceled: 1,
  noShowRate: 14,
  ...overrides,
})

/**
 * H128 (auditoría de coherencia 2026-09): por defecto, un turno "Jugada"
 * totalmente cobrado — depositAmount/depositStatus/refundState/pending/
 * totalPaid salen del mismo cálculo que `getPlayerBookingHistory`
 * (`summarizeBookingCharges`), no se inventan acá.
 */
const bookingRow = (overrides: Partial<PlayerBookingRow> = {}): PlayerBookingRow => ({
  id: uid(1901),
  date: '2026-03-10',
  timeStart: '18:00:00',
  timeEnd: '19:00:00',
  status: 'completed',
  type: 'spontaneous',
  priceSnapshot: 1_500_000, // $15.000
  courtName: 'Cancha 1',
  depositAmount: 450_000,
  depositStatus: 'paid',
  refundState: 'none',
  pending: 0,
  totalPaid: 1_500_000,
  writtenOff: 0,
  ...overrides,
})

const HISTORY: PlayerBookingRow[] = [
  bookingRow(),
  bookingRow({
    id: uid(1902),
    date: '2026-03-03',
    status: 'no_show',
    courtName: 'Cancha 2',
    priceSnapshot: 1_600_000,
    depositAmount: 480_000,
    totalPaid: 480_000,
    pending: 1_120_000,
  }),
  bookingRow({
    id: uid(1903),
    date: '2026-02-24',
    status: 'canceled_refunded',
    type: 'fixed',
    priceSnapshot: 450_000,
    depositAmount: 135_000,
    depositStatus: 'refunded',
    refundState: 'settled',
    pending: 0,
    totalPaid: 0,
  }),
]

const NOT_BANNED: BanCheckResult = { banned: false }

/** Softban por reincidencia de no-show (2da ausencia en 90 días → 14 días bloqueado, tenant_player_bans). */
const SOFTBAN: BanCheckResult = {
  banned: true,
  bannedGlobal: false,
  reason: 'Ausencias reiteradas (2+ en 90 días)',
  until: daysFromNow(9),
}

/**
 * Ficha de jugador (admin+manager). `content-area-gradient` reproduce el
 * fondo real del shell admin (en su contenedor de contenido) — mismo patrón que
 * StaffRosterView y JugadoresView.
 */
const meta = {
  title: 'Admin/Jugadores/JugadorProfileView',
  component: JugadorProfileView,
  parameters: { layout: 'fullscreen' },
  args: {
    profile: profile(),
    stats: stats(),
    history: HISTORY,
    historyPage: 0,
    historyTotal: HISTORY.length,
    ban: NOT_BANNED,
    fixedSlots: [],
    banPlayerAction: fn(async () => ({ success: true as const })),
    liftPlayerBanAction: fn(async () => ({ success: true as const })),
    setPlayerTagsAction: fn(async () => ({ success: true as const })),
    unlinkContactAction: fn(async () => ({ success: true as const })),
  },
  decorators: [
    (Story) => (
      <div className="content-area-gradient min-h-screen w-full px-4 py-8 sm:px-6 lg:px-8">
        <Story />
      </div>
    ),
    withAdminHeader,
  ],
} satisfies Meta<typeof JugadorProfileView>

export default meta
type Story = StoryObj<typeof meta>

/** Jugador normal: sin bloqueo, con historial, stats parejas. */
export const JugadorNormal: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { name: 'Tomás Ibáñez' })).toBeInTheDocument()
    // Reservas totales (y el total del historial, que repite la cifra).
    await expect(canvas.getAllByText('14', { exact: true }).length).toBeGreaterThan(0)
    await expect(canvas.queryByText('Bloqueado para reservar online')).not.toBeInTheDocument()
  },
}

/** Softban activo: el indicador de bloqueo tiene que verse, con motivo y fecha de fin. */
export const ConSoftbanActivo: Story = {
  args: { ban: SOFTBAN },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Bloqueado para reservar online')).toBeInTheDocument()
    await expect(canvas.getByText(/ausencias reiteradas \(2\+ en 90 días\)/i)).toBeInTheDocument()
    await expect(canvas.getByText(/hasta el/i)).toBeInTheDocument()
  },
}

/** Sin reservas: el jugador se vinculó pero todavía no jugó (o recién se linkeó a un abonado). */
export const SinHistorial: Story = {
  args: { history: [], historyTotal: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Todavía no tiene reservas.')).toBeInTheDocument()
  },
}

/** Jugador recién vinculado: 0 reservas en todos los contadores, 0% de ausencia (no división por cero). */
export const StatsEnCero: Story = {
  args: {
    stats: stats({ total: 0, completed: 0, noShow: 0, canceled: 0, noShowRate: 0 }),
    history: [],
    historyTotal: 0,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('0%')).toBeInTheDocument() // Tasa de ausencia
    // Reservas totales, Completadas, Ausencias: las 3 quedan en "0".
    await expect(canvas.getAllByText('0', { exact: true })).toHaveLength(3)
  },
}

/**
 * El historial se cortaba en 20 SIN forma de ver las reservas anteriores. Con
 * más de una página, el Pager aparece bajo la lista y numera.
 */
export const ConPaginasDeHistorial: Story = {
  args: { historyPage: 1, historyTotal: PLAYER_HISTORY_PAGE_SIZE + 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const pager = canvas.getByRole('navigation', { name: 'Paginación del historial' })
    await expect(pager).toHaveTextContent('Mostrando')
    await expect(within(pager).getByRole('link', { name: /Anteriores/ })).toHaveAttribute(
      'href',
      `/jugadores/${uid(231)}`,
    )
  },
}

/** Página fuera de rango: no dice "nunca jugó acá" — el historial tiene filas, solo no en esta página. */
export const HistorialPaginaFueraDeRango: Story = {
  args: { history: [], historyPage: 2, historyTotal: PLAYER_HISTORY_PAGE_SIZE + 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Esa página no existe.')).toBeInTheDocument()
    await expect(canvas.getByRole('link', { name: 'Volver al principio' })).toHaveAttribute(
      'href',
      `/jugadores/${uid(231)}`,
    )
  },
}

const FIXED_SLOTS: PlayerFixedSlotRow[] = [
  {
    id: uid(260),
    courtName: 'Cancha 1',
    dayOfWeek: 1,
    timeStart: '20:00:00',
    timeEnd: '21:00:00',
    status: 'active',
    contactName: 'Diego Sosa',
    contactPhone: '+54 9 11 2233-4455',
  },
  {
    id: uid(261),
    courtName: 'Cancha 2',
    dayOfWeek: 4,
    timeStart: '22:00:00',
    timeEnd: '23:00:00',
    status: 'paused',
    contactName: 'Diego Sosa',
    contactPhone: '+54 9 11 2233-4455',
  },
]

/**
 * Jugador con turnos fijos a su nombre (B13). El `contact_name` puede diferir
 * del nombre de la cuenta — es el nombre con el que el complejo lo anotó —, y
 * por eso la card lo muestra: es lo que hace verificable la vinculación.
 */
export const ConTurnosFijos: Story = {
  args: { fixedSlots: FIXED_SLOTS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { name: 'Turnos fijos' })).toBeInTheDocument()
    await expect(canvas.getByText('Lunes 20:00–21:00')).toBeInTheDocument()
    await expect(canvas.getByText('Pausado')).toBeInTheDocument()
    await expect(canvas.getByRole('button', { name: 'Desvincular' })).toBeInTheDocument()
  },
}

/**
 * H135 (auditoría de coherencia 2026-09): sin teléfono en la cuenta, la ficha
 * lo deriva del turno fijo vinculado en vez de mostrar "—" pudiendo saberlo.
 */
export const SinTelefonoConTurnoFijo: Story = {
  args: { profile: profile({ phone: null }), fixedSlots: FIXED_SLOTS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('+54 9 11 2233-4455')).toBeInTheDocument()
  },
}

/** Sin fijos a su nombre: la card entera no se muestra, no queda un bloque vacío. */
export const SinTurnosFijos: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('heading', { name: 'Turnos fijos' })).not.toBeInTheDocument()
    await expect(canvas.queryByRole('button', { name: 'Desvincular' })).not.toBeInTheDocument()
  },
}
