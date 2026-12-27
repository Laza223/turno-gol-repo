import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import { uid } from '@/test/fixtures/ids'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'
import { BookingSuccessCard, type ConfirmedBooking } from './BookingSuccessCard'
import { groupShareHrefFor } from './group-share-href'
import { RivalBridge } from './RivalBridge'

const BOOKING_ID = uid(1001)
const COMPLEX_URL = 'https://turnogol.test/complejo-fenix'

const booking: ConfirmedBooking = {
  tenantName: 'Complejo Fénix',
  tenantSlug: 'complejo-fenix',
  courtName: 'Cancha 1',
  courtFormat: 5,
  address: 'Av. Rivadavia 4820',
  city: 'Ciudad Autónoma de Buenos Aires',
  latitude: -34.6083,
  longitude: -58.4386,
  startsOn: '2026-03-14',
  timeStart: '18:00',
  timeEnd: '19:00',
  priceSnapshot: 1500000,
  depositAmount: 0,
  depositStatus: 'not_required',
  hidePrices: false,
}

const match: MatchdayPublic = {
  id: uid(2001),
  code: 'K7M2PQRSTVWX',
  tenantName: 'Complejo Fénix',
  tenantSlug: 'complejo-fenix',
  tenantCity: 'Ciudad Autónoma de Buenos Aires',
  courtName: 'Cancha 1',
  startsAt: new Date('2026-03-14T21:00:00Z'),
  format: 5,
  maxStarters: 10,
  startersCount: 4,
  goalkeepersCount: 1,
  benchCount: 0,
  status: 'open',
  bookingState: 'verified',
  kind: 'casual',
  fijoName: null,
  myStatus: 'starter',
  myRole: 'field',
  canManage: true,
}

const groupShareHref = groupShareHrefFor(booking, COMPLEX_URL)

/**
 * El puente de RIVAL Fase 1 en la reserva confirmada (entrega 4): ocupa el lugar de las acciones
 * (`primaryAction`) con el vidrio de la pantalla. La página lo arma solo con la lista cargada y
 * para quien puede armar; si no, la tarjeta queda como en `BookingSuccessCard` (sin el puente).
 */
const meta = {
  title: 'Player/BookingResult/RivalBridge',
  component: BookingSuccessCard,
  parameters: { layout: 'fullscreen' },
  args: {
    bookingId: BOOKING_ID,
    complexUrl: COMPLEX_URL,
    booking,
    celebrated: true,
    rivalEnabled: true,
  },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient min-h-dvh text-portal-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BookingSuccessCard>

export default meta
type Story = StoryObj<typeof meta>

/** Sin partido: "Armar lista para el grupo" es el CTA primario único y los otros dos quedan discretos. */
export const SinPartido: Story = {
  args: {
    primaryAction: (
      <RivalBridge
        bridge={{ kind: 'none' }}
        bookingId={BOOKING_ID}
        groupShareHref={groupShareHref}
        inviteMessage={null}
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const armar = canvas.getByRole('link', { name: 'Armar lista para el grupo' })
    await expect(armar).toHaveAttribute('href', `/rival/armar?reserva=${BOOKING_ID}`)
    await expect(armar).toHaveAccessibleDescription(/cada uno confirma con un toque/)
    const grupo = canvas.getByRole('link', { name: 'Avisar datos del turno por WhatsApp' })
    await expect(grupo.getAttribute('href')).toBe(groupShareHref)
    await expect(canvas.getAllByRole('link', { name: 'Armar lista para el grupo' })).toHaveLength(1)
    await expect(canvas.getByRole('link', { name: 'Ver en Hoy' })).toHaveAttribute('href', '/hoy')
  },
}

/** Con partido nuevo: el cupo real, CTA primario "Pasar link por WhatsApp" y secundario "Ver partido". */
export const ConPartido: Story = {
  args: {
    primaryAction: (
      <RivalBridge
        bridge={{ kind: 'matchday', match }}
        bookingId={BOOKING_ID}
        groupShareHref={groupShareHref}
        inviteMessage={
          '⚽ *Sábado 14 · 18:00 · Complejo Fénix*\nYa estamos 4/10. Confirmá con "Voy" acá:\nhttps://turnogol.test/rival/p/K7M2PQRSTVWX'
        }
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText(/4\/10 en cancha · faltan 6/)).toBeInTheDocument()
    const pass = canvas.getByRole('link', { name: 'Pasar link por WhatsApp' }).getAttribute('href')!
    await expect(decodeURIComponent(pass)).toContain('/rival/p/K7M2PQRSTVWX')
    await expect(canvas.getByRole('link', { name: 'Ver partido' })).toHaveAttribute(
      'href',
      '/rival/p/K7M2PQRSTVWX',
    )
    await expect(canvas.getByRole('link', { name: 'Ver en Hoy' })).toHaveAttribute('href', '/hoy')
    await expect(canvas.queryByRole('link', { name: /Armar/ })).not.toBeInTheDocument()
  },
}

/** Con partido de v1 en esa reserva: el link a ese, no se arma otro. */
export const ConPartidoV1: Story = {
  args: {
    primaryAction: (
      <RivalBridge
        bridge={{ kind: 'v1', code: 'ABCDEFGH23' }}
        bookingId={BOOKING_ID}
        groupShareHref={groupShareHref}
        inviteMessage={null}
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('link', { name: 'Ver tu partido' })).toHaveAttribute(
      'href',
      '/rival/p/ABCDEFGH23',
    )
    await expect(
      canvas.getByRole('link', { name: 'Avisar datos del turno por WhatsApp' }),
    ).toBeInTheDocument()
  },
}
