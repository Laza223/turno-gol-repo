import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import type { Home, HomeFijo, HomeMatch } from '@/modules/rival/hoy.types'
import { RefundDialogProvider } from '../mis-reservas/RefundDialogProvider'
import type { HoyBookingRow } from './hoy-unified'
import { UnifiedHoyView } from './UnifiedHoyView'

const NOW = new Date('2026-12-15T15:00:00Z') // martes 15 dic, 12:00 ART
const TODAY = '2026-12-15'
const art = (day: number, time: string) =>
  new Date(`2026-12-${String(day).padStart(2, '0')}T${time}:00-03:00`)

const match: HomeMatch = {
  code: 'K7M2PQRSTVWX',
  fijoId: '00000000-0000-4000-8000-000000000001',
  fijoName: 'Los del martes',
  nameIsCustom: true,
  tenantName: 'Complejo Norte',
  courtName: 'Cancha 2',
  format: 5,
  startsAt: art(15, '21:00'),
  maxStarters: 10,
  startersCount: 8,
  goalkeepersCount: 1,
  myStatus: null,
  myTeam: null,
  bookingState: 'verified',
  moved: false,
}

const linkedBooking: HoyBookingRow = {
  id: '11111111-1111-4111-8111-111111111111',
  date: TODAY,
  starts_on: TODAY,
  starts_at: art(15, '21:00').toISOString(),
  time_start: '21:00:00',
  time_end: '22:00:00',
  type: 'spontaneous',
  status: 'confirmed',
  price_snapshot: 4500000,
  court_name: 'Cancha 2',
  court_format: 5,
  tenant_name: 'Complejo Norte',
  tenant_slug: 'complejo-norte',
  address: 'Av. del Libertador 1240, Luján',
  directions_href: 'https://maps.google.com/?q=Complejo+Norte',
  share_href: 'https://wa.me/?text=Turno',
  rival_match_code: 'K7M2PQRSTVWX',
  rival_match_source: 'matchday',
  ended: false,
  canceled_by: null,
  has_review: false,
  cancellation_outcome: 'refund',
  deposit_amount: 1500000,
  deposit_status: 'captured',
  cancellation_policy_hours: 12,
  tenant_contact: { whatsapp: '+5492323123456', phone: '', email: '' },
}

const standaloneBooking: HoyBookingRow = {
  ...linkedBooking,
  id: '22222222-2222-4222-8222-222222222222',
  date: '2026-12-18',
  starts_on: '2026-12-18',
  starts_at: art(18, '20:00').toISOString(),
  time_start: '20:00:00',
  time_end: '21:00:00',
  court_name: 'Cancha 1',
  tenant_name: 'El Galpón',
  tenant_slug: 'el-galpon',
  rival_match_code: null,
  rival_match_source: null,
}

const fijo: HomeFijo = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Los del martes',
  nameIsCustom: true,
  weekday: 2,
  localTime: '21:00',
  tenantName: 'Complejo Norte',
  unarmedAt: null,
  rank: 2,
  points: 23,
  dates: 12,
}

const emptyHome: Home = {
  matches: [],
  canceled: [],
  pendingResult: null,
  booking: null,
  fijos: [],
}

const okJoin = {
  success: true as const,
  outcome: 'joined' as const,
  askProfile: false,
  status: 'starter' as const,
  completedQuota: false,
}

const meta = {
  title: 'Player/Hoy/UnifiedHoyView',
  component: UnifiedHoyView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div data-portal-glass>
        <RefundDialogProvider>
          <Story />
        </RefundDialogProvider>
      </div>
    ),
  ],
  args: {
    bookings: [linkedBooking, standaloneBooking],
    home: {
      ...emptyHome,
      matches: [match],
      pendingResult: {
        code: 'K7M2PQRSTVWZ',
        fijoName: 'Los del martes',
        tenantName: 'Complejo Norte',
        startsAt: art(8, '21:00'),
      },
      fijos: [fijo],
    },
    board: [],
    applied: [],
    played: [],
    tab: 'proximos',
    today: TODAY,
    now: NOW,
    page: 0,
    totalBookings: 2,
    pageSize: 20,
    upcomingBookingsCount: 2,
    rivalEnabled: true,
    myName: 'Nico',
    cancelAction: fn(async () => ({ success: false as const, error: 'mock' })),
    joinAction: fn(async () => okJoin),
    acceptCardAndJoinAction: fn(async () => okJoin),
  },
} satisfies Meta<typeof UnifiedHoyView>

export default meta
type Story = StoryObj<typeof meta>

/** Reserva + partido RIVAL vinculados: UNA sola tarjeta protagonista deduplicada + Después + Tus Fijos. */
export const AgendaUnificada: Story = {
  play: async ({ args, canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { level: 1, name: 'Hoy' })).toBeVisible()
    await expect(c.getByRole('link', { name: 'Armar' })).toHaveAttribute('href', '/rival/armar')
    // Deduplicación estricta: Complejo Norte 21:00 aparece UNA sola vez (en la protagonista), no duplicado en Después.
    await expect(c.getByRole('heading', { name: 'Hoy 21:00' })).toBeVisible()
    await expect(c.getByText('Cancha reservada')).toBeVisible()
    await expect(c.getByText('Faltan 2')).toBeVisible()
    await expect(c.getByText('Falta el resultado')).toBeVisible()
    await expect(c.getByText('Tus Fijos')).toBeVisible()
    await expect(c.getByText('El Galpón')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Voy' }))
    await expect(args.joinAction).toHaveBeenCalledWith('K7M2PQRSTVWX', 'field')
  },
}

/** Reserva confirmada sin partido armado: CTA primario "Armar lista para el grupo". */
export const ReservaSinPartido: Story = {
  args: {
    bookings: [standaloneBooking],
    home: emptyHome,
    totalBookings: 1,
    upcomingBookingsCount: 1,
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('link', { name: 'Armar lista para el grupo' })).toHaveAttribute(
      'href',
      `/rival/armar?reserva=${standaloneBooking.id}`,
    )
  },
}

/** Estado vacío limpio: Reservar cancha (primario) + Armar partido (secundario). */
export const SinProximos: Story = {
  args: {
    bookings: [],
    home: emptyHome,
    totalBookings: 0,
    upcomingBookingsCount: 0,
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('link', { name: 'Reservar cancha' })).toHaveAttribute(
      'href',
      '/explorar',
    )
    await expect(c.getByRole('link', { name: 'Armar partido' })).toHaveAttribute(
      'href',
      '/rival/armar',
    )
  },
}

/** Historial unificado: reservas pasadas + partidos RIVAL sin reserva propia. */
export const Historial: Story = {
  args: {
    tab: 'historial',
    bookings: [
      {
        ...standaloneBooking,
        id: '33333333-3333-4333-8333-333333333333',
        date: '2026-12-10',
        starts_on: '2026-12-10',
        starts_at: art(10, '20:00').toISOString(),
        status: 'completed',
        ended: true,
        has_review: false,
      },
    ],
    played: [
      {
        code: 'K7M2PQRSTVW9',
        startsAt: art(12, '21:00'),
        tenantName: 'Open Door',
      },
    ],
    home: emptyHome,
    totalBookings: 1,
    upcomingBookingsCount: 0,
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Open Door')).toBeVisible()
    await expect(c.getByText('El Galpón')).toBeVisible()
  },
}
