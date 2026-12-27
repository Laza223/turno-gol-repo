import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { Button } from '@/components/ui/button'
import { joinLabel } from '@/modules/match-calls/match-call-display'
import type { PublicMatchCall } from '@/modules/match-calls/match-call.types'
import { MatchCallView } from './MatchCallView'

const call: PublicMatchCall = {
  id: '22222222-2222-4222-8222-222222222222',
  tenantId: '11111111-1111-4111-8111-111111111111',
  tenantSlug: 'la-redonda',
  tenantName: 'La Redonda',
  tenantAddress: 'Av. Siempreviva 742',
  tenantCity: 'Buenos Aires',
  courtName: 'Cancha 1',
  format: 5,
  kind: 'rival',
  playersWanted: null,
  startsAt: new Date('2026-12-27T00:00:00Z'),
  isOpen: true,
  isFull: false,
  viewer: null,
}

/** La página del link de un aviso que publicó el complejo. Sin personas ni números. */
const meta = {
  title: 'Player/SeBusca/MatchCallView',
  component: MatchCallView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    call,
    now: new Date('2026-12-26T15:00:00Z'),
    gate: null,
    contact: null,
    joinAction: fn(async () => ({ success: true as const })),
    leaveAction: fn(async () => ({ success: true as const })),
  },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient min-h-dvh text-portal-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MatchCallView>

export default meta
type Story = StoryObj<typeof meta>

/** Sin cuenta: el botón es el mismo y abre el ingreso. */
export const SinCuenta: Story = {
  args: {
    gate: (
      <Button variant="pill" size="pill" className="w-full">
        {joinLabel(call)}
      </Button>
    ),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Rival para hoy' })).toBeVisible()
    await expect(c.getByText(/Entrás con tu cuenta/)).toBeVisible()
  },
}

/** Con cuenta se anota de un toque. */
export const ConCuenta: Story = {
  args: { call: { ...call, kind: 'players', playersWanted: 3 } },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Me sumo' }))
    await waitFor(() => expect(args.joinAction).toHaveBeenCalled())
  },
}

/** Ya anotado: recién acá aparece el WhatsApp, como link real. */
export const Anotado: Story = {
  args: {
    call: { ...call, viewer: 'joined' },
    contact: { whatsappUrl: 'http://localhost:3000/whatsapp', toTenant: false },
  },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'Escribirle por WhatsApp' })
    await expect(link).toHaveAttribute('href', 'http://localhost:3000/whatsapp')
  },
}

/** Nadie cargó un número y el complejo tampoco tiene: no queda un botón que no lleva a nada. */
export const AnotadoSinWhatsapp: Story = {
  args: { call: { ...call, viewer: 'joined' }, contact: { whatsappUrl: null, toTenant: true } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('link', { name: /WhatsApp/ })).toBeNull()
    await expect(c.getByRole('link', { name: 'Ver el complejo' })).toBeVisible()
  },
}

export const Completo: Story = { args: { call: { ...call, isFull: true } } }

/** Se bajó y se arrepintió: su lugar sigue contado, así que puede volver aunque esté completo. */
export const CompletoPeroSeBajo: Story = {
  args: { call: { ...call, isFull: true, viewer: 'left' } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: 'Me sumo con mi equipo' }),
    ).toBeEnabled()
  },
}

export const TurnoPropio: Story = { args: { call: { ...call, viewer: 'own' } } }

export const Cerrado: Story = {
  args: { call: { ...call, isOpen: false } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Este aviso ya se cerró' })).toBeVisible()
    await expect(c.queryByRole('button')).toBeNull()
  },
}
