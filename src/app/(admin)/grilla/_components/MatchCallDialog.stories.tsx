import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test'
import type { MatchCallDetail, StaffMatchCall } from '@/modules/match-calls/match-call.types'
import { MatchCallDialog } from './MatchCallDialog'

/** Un PNG de 1×1 píxel: la imagen real la dibuja el servidor (`tests/unit/match-call-plate`). */
const PIXEL = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHr6ZCwAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
)

const call: StaffMatchCall = {
  id: '22222222-2222-4222-8222-222222222222',
  kind: 'rival',
  playersWanted: null,
  signups: 0,
  url: 'http://localhost:3000/la-redonda/se-busca/22222222-2222-4222-8222-222222222222',
  requesterWhatsappUrl: 'http://localhost:3000/whatsapp',
}
const empty: MatchCallDetail = { call: null, suggestedPhone: null, requesterName: null }

const actions = (detail: MatchCallDetail) => ({
  getDetailAction: fn(async () => ({ success: true as const, detail })),
  publishAction: fn(async () => ({ success: true as const, detail: { ...detail, call } })),
  closeAction: fn(async () => ({ success: true as const })),
  trackShareAction: fn(async () => ({ success: true as const })),
})

/**
 * "Buscar rival o jugadores" desde un turno: el formulario y, ya publicado, la imagen para el
 * estado, el link, el aviso a quien lo pidió y "Ya conseguí".
 */
const meta = {
  title: 'Admin/Grilla/MatchCallDialog',
  component: MatchCallDialog,
  parameters: { layout: 'fullscreen' },
  args: {
    bookingId: '11111111-1111-4111-8111-111111111111',
    startsAtMs: Date.parse('2026-12-27T00:00:00Z'),
    nowMs: Date.parse('2026-12-26T15:00:00Z'),
    courtName: 'Cancha 1',
    format: 5,
    actions: actions(empty),
    onClose: fn(),
    onMutated: fn(),
  },
  beforeEach: () => {
    const original = window.fetch
    window.fetch = async (input) =>
      String(input).startsWith('/api/public/match-call-image')
        ? new Response(new Blob([PIXEL], { type: 'image/png' }), { status: 200 })
        : original(input)
    return () => {
      window.fetch = original
    }
  },
} satisfies Meta<typeof MatchCallDialog>

export default meta
type Story = StoryObj<typeof meta>

/** Faltan jugadores: aparece cuántos, y sale lo elegido con el número que ya tenía el turno. */
export const PublicarJugadores: Story = {
  args: { actions: actions({ ...empty, suggestedPhone: '2323 55-0142', requesterName: 'Nico' }) },
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole('radio', { name: 'Jugadores' }))
    await userEvent.click(screen.getByRole('button', { name: 'Más, jugadores que faltan' }))
    await waitFor(async () =>
      expect(screen.getByText(/te dio el OK para pasar su número/)).toBeVisible(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Publicar' }))
    await waitFor(() =>
      expect(args.actions.publishAction).toHaveBeenCalledWith({
        bookingId: args.bookingId,
        kind: 'players',
        playersWanted: 2,
        phone: expect.stringContaining('0142'),
      }),
    )
    await waitFor(async () =>
      expect(await screen.findByRole('link', { name: 'Avisarle a Nico' })).toBeVisible(),
    )
    await expect(args.onMutated).toHaveBeenCalled()
  },
}

/** Sin número no hay a quién pedirle permiso: la aclaración no aparece. */
export const SinNumero: Story = {
  play: async () => {
    await expect(await screen.findByRole('button', { name: 'Publicar' })).toBeEnabled()
    await expect(screen.queryByText(/te dio el OK/)).toBeNull()
  },
}

/** El motivo del rechazo se ve y el botón queda listo para otro intento. */
export const RechazoDelServidor: Story = {
  args: {
    actions: {
      ...actions(empty),
      publishAction: fn(async () => ({
        success: false as const,
        error: 'Ese turno ya empezó o se canceló.',
      })),
    },
  },
  play: async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Publicar' }))
    await screen.findByText('Ese turno ya empezó o se canceló.')
    await expect(screen.getByRole('button', { name: 'Publicar' })).toBeEnabled()
  },
}

/** Con un aviso abierto entra directo a compartir; "Ya conseguí" lo cierra y sale. */
export const Publicado: Story = {
  args: { actions: actions({ ...empty, call: { ...call, signups: 2 }, requesterName: 'Nico' }) },
  play: async ({ args }) => {
    await waitFor(async () =>
      expect(await screen.findByText(/Se anotaron 2 equipos/)).toBeVisible(),
    )
    await waitFor(async () =>
      expect(await screen.findByRole('img', { name: /se busca rival/ })).toBeVisible(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Ya conseguí' }))
    await waitFor(() => expect(args.actions.closeAction).toHaveBeenCalledWith(call.id))
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}

/** Sin conexión al abrir: se puede reintentar. */
export const NoCarga: Story = {
  args: {
    actions: {
      ...actions(empty),
      getDetailAction: fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    },
  },
  play: async () => {
    await waitFor(async () => expect(await screen.findByText(/Revisá tu internet/)).toBeVisible())
    await expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
  },
}
