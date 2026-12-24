import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import type { ReviewQueue } from '@/modules/super-admin/rival-review.service'
import { RivalReviewView } from './rival-review-view'

// Personas y complejo inventados.
const queue: ReviewQueue = {
  reports: [
    {
      kind: 'player',
      targetId: 'p1',
      name: 'Rulo',
      photoUrl: null,
      reasons: ['aggression', 'whatsapp_spam'],
      reporters: 2,
      urgent: true,
      latestAt: new Date('2026-12-22T22:10:00Z'),
      acted: false,
      reportIds: ['r1', 'r2'],
      canRemoveNickname: true,
      canRemovePhoto: false,
      canRemoveName: false,
    },
    {
      kind: 'club',
      targetId: 'c1',
      name: 'Club de prueba',
      photoUrl: null,
      reasons: ['offensive_name'],
      reporters: 1,
      urgent: false,
      latestAt: new Date('2026-12-21T15:00:00Z'),
      acted: false,
      reportIds: ['r3'],
      canRemoveNickname: false,
      canRemovePhoto: false,
      canRemoveName: true,
    },
  ],
  searches: [
    {
      searchId: 's1',
      rival: false,
      needPlayers: 2,
      needGoalkeeper: false,
      clubName: null,
      tenantName: 'Complejo de prueba',
      startsAt: new Date('2026-12-28T00:00:00Z'),
      reasons: ['spam'],
      reports: 3,
      hidden: true,
      reportIds: ['s-r1', 's-r2', 's-r3'],
    },
  ],
}

const meta = {
  title: 'SuperAdmin/RivalParaRevisar',
  component: RivalReviewView,
  parameters: { layout: 'padded', nextjs: { appDirectory: true } },
  args: {
    queue,
    actions: {
      review: fn(async () => ({ success: true as const })),
      reviewSearch: fn(async () => ({ success: true as const })),
      suspend: fn(async () => ({ success: true as const })),
    },
  },
} satisfies Meta<typeof RivalReviewView>

export default meta
type Story = StoryObj<typeof meta>

export const ConPendientes: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Urgente')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Volver a mostrar' })).toBeVisible()
    // Una sola: la denuncia a una persona. A un nombre no se lo suspende.
    await expect(c.getByRole('button', { name: /Suspender/ })).toBeVisible()
  },
}

export const ConfirmarSacarApodo: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Sacar apodo' }))
    const dialog = within(await within(document.body).findByRole('dialog'))
    // El diálogo entra con animación: el título no se ve en el primer cuadro.
    await waitFor(() => expect(dialog.getByText('Sacar el apodo «Rulo»')).toBeVisible())
  },
}

export const SinNada: Story = {
  args: { queue: { reports: [], searches: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('No hay nada sin revisar.')).toBeVisible()
  },
}
