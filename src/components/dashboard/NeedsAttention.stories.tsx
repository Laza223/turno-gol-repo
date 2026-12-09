import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import { NeedsAttention } from './NeedsAttention'
import type { AttentionItem } from '@/modules/home/home.types'

const meta = {
  title: 'Admin/Dashboard/NeedsAttention',
  component: NeedsAttention,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="max-w-lg">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NeedsAttention>

export default meta
type Story = StoryObj<typeof meta>

/** Reloj FIJO y no `Date.now()`: "hace 5 min" es parte de lo que la story
 *  aserta, y con el reloj real el texto cambia en cada corrida. */
const NOW_MS = new Date('2026-08-02T21:05:00Z').getTime()

const items: AttentionItem[] = [
  {
    kind: 'failed_deposit',
    paymentId: 'p1',
    bookingId: 'b2',
    amountCents: 500000,
    since: new Date('2026-08-02T19:00:00Z'),
    courtName: 'Cancha 2',
    contactName: 'Ana López',
  },
  {
    kind: 'pending_refunds',
    count: 2,
    totalCents: 600000,
    since: new Date('2026-08-01T00:00:00Z'),
  },
]

export const ConAlertas: Story = {
  args: { items, nowMs: NOW_MS, isAdmin: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Necesita tu atención')).toBeVisible()
    await expect(canvas.getByText('2 pendientes')).toBeVisible()
    // El turno terminado sin cobrar NO es una alerta: se cobra desde "Cobrar
    // ahora" en Hoy (2026-09-25), no desde un link a otra pantalla.
    await expect(canvas.queryByRole('link', { name: /Cobrar/ })).toBeNull()
    await expect(canvas.getByRole('link', { name: /^Ver reserva/ })).toBeVisible()
    await expect(canvas.getByRole('link', { name: /^Ver devoluciones/ })).toBeVisible()
    // `since` ya llegaba en los dos kinds y sólo servía para ordenar; el
    // rediseño lo pinta porque es lo que separa "recién pasó" de "se está
    // yendo hace seis horas".
    await expect(canvas.getByText('Seña rechazada · hace 2 h')).toBeVisible()
    await expect(canvas.getByText('La más vieja, hace 1 día')).toBeVisible()
  },
}

const mpDisconnected: AttentionItem = {
  kind: 'mp_disconnected',
  since: new Date('2026-08-02T18:05:00Z'),
}

/** El dueño ve la causa y el botón: `<a>` plano a oauth-start (un `Link` prefetchearía el redirect a MP). */
export const MercadoPagoDesconectadoDueno: Story = {
  args: { items: [mpDisconnected], nowMs: NOW_MS, isAdmin: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Mercado Pago se desconectó')).toBeVisible()
    await expect(canvas.getByText('Las reservas online entran sin seña · hace 3 h')).toBeVisible()
    await expect(canvas.getByRole('link', { name: /^Reconectar/ })).toHaveAttribute(
      'href',
      '/api/mp/oauth-start',
    )
  },
}

/** El Encargado no puede reconectar (oauth-start es solo admin): ve el aviso y a quién pedírselo. */
export const MercadoPagoDesconectadoEncargado: Story = {
  args: { items: [mpDisconnected], nowMs: NOW_MS, isAdmin: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Mercado Pago se desconectó')).toBeVisible()
    await expect(
      canvas.getByText('Avisale al dueño para que lo reconecte · hace 3 h'),
    ).toBeVisible()
    await expect(canvas.queryByRole('link')).toBeNull()
  },
}

/** Singular: el contador del encabezado y el copy de devoluciones cambian. */
export const UnaSolaAlerta: Story = {
  args: { items: [items[0]!], nowMs: NOW_MS, isAdmin: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('1 pendiente')).toBeVisible()
  },
}

/**
 * Vacío no dibuja nada (decisión del dueño, 2026-09-24). La línea verde "Nada
 * pendiente…" decía "todo en orden" arriba de los turnos por cobrar del
 * tablero, en el primer renglón de la pantalla del mostrador.
 */
export const Vacio: Story = {
  args: { items: [], nowMs: NOW_MS, isAdmin: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByText(/Nada pendiente/)).toBeNull()
    await expect(canvas.queryByText('Necesita tu atención')).toBeNull()
    await expect(canvas.queryByRole('status')).toBeNull()
  },
}
