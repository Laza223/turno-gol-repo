import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import { UnifiedPerfilView } from './UnifiedPerfilView'

const meta = {
  title: 'Player/Perfil/UnifiedPerfilView',
  component: UnifiedPerfilView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/perfil' } },
  },
  decorators: [
    (Story) => (
      <div data-portal-glass>
        <Story />
      </div>
    ),
  ],
  args: {
    profile: {
      firstName: 'Tomás',
      lastName: 'Ibáñez',
      phone: '+54 9 2323 445566',
      preferredArea: 'Luján, Buenos Aires',
    },
    email: 'tomas.ibanez@example.com',
    avatarUrl: null,
    favorites: [
      { id: 't1', slug: 'complejo-norte', name: 'Complejo Norte', city: 'Luján' },
      { id: 't2', slug: 'el-galpon', name: 'El Galpón', city: 'Open Door' },
    ],
    activity: { played: 12, venues: 3, streakWeeks: 4 },
    rivalEnabled: true,
    rivalCard: { nickname: 'Tomi', position: 'midfielder', hasPhoto: false },
    blocked: [{ blockId: 'b-1', nickname: 'Rulo' }],
    updateProfileAction: fn(async () => ({ success: true as const })),
    signOutAction: fn(async () => {}),
    rivalPhoto: {
      url: null,
      uploadAction: fn(async () => ({ success: true as const, url: null })),
      removeAction: fn(async () => ({ success: true as const, url: null })),
    },
    rivalAlerts: {
      alerts: [
        {
          tenantId: 't1',
          tenantName: 'Complejo Norte',
          onlyGoalkeeper: false,
        },
      ],
      unsubscribeAction: fn(async () => ({ success: true as const })),
    },
    unblockAction: fn(async () => ({ success: true as const })),
  },
} satisfies Meta<typeof UnifiedPerfilView>

export default meta
type Story = StoryObj<typeof meta>

export const Completo: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Tomi')).toBeVisible()
    await expect(c.getByText('Tomás Ibáñez')).toBeVisible()
    await expect(c.getByText('12')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Ver y compartir mi Carta' })).toBeVisible()
    await expect(c.getByText('Complejo Norte')).toBeVisible()
    // Prohibiciones IA-RIVAL §3.4: sin Próxima reserva, sin botón Cuenta, sin Álbum.
    await expect(c.queryByText('Próxima reserva')).toBeNull()
    await expect(c.queryByRole('link', { name: 'Cuenta' })).toBeNull()
    await expect(c.queryByText('Álbum')).toBeNull()
  },
}

export const PrivacidadYBloqueados: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Privacidad y cuenta' }),
    )
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByText('Personas bloqueadas')).toBeVisible())
    await expect(within(dialog).getByText('Rulo')).toBeVisible()
    await expect(within(dialog).getByRole('button', { name: 'Desbloquear' })).toBeVisible()
    await expect(within(dialog).getByRole('link', { name: 'Reglas de RIVAL' })).toHaveAttribute(
      'href',
      '/rival/reglas',
    )
    await expect(within(dialog).getByRole('link', { name: 'Eliminar la cuenta' })).toHaveAttribute(
      'href',
      '/eliminar-cuenta',
    )
  },
}

export const EditarDatosUnificado: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getAllByRole('button', { name: 'Editar mis datos' })[0]!,
    )
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByLabelText('Apodo en RIVAL')).toHaveValue('Tomi'))
    await expect(within(dialog).getByRole('button', { name: 'Mediocampista' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  },
}

export const SinCartaNiFavoritos: Story = {
  args: {
    rivalCard: null,
    favorites: [],
    activity: { played: 0, venues: 0, streakWeeks: 0 },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: 'Elegir apodo y activar mi Carta' }),
    ).toBeVisible()
  },
}
