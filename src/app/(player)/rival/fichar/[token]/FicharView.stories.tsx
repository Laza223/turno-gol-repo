import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { days, invite, NOW, OTHER_LOOK } from '../../club/club-fixtures'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { FicharView } from './FicharView'

const meta = {
  title: 'Player/Rival/Fase1/FicharView',
  component: FicharView,
  parameters: { layout: 'fullscreen' },
  args: { now: NOW, view: { kind: 'broken' } },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof FicharView>

export default meta
type Story = StoryObj<typeof meta>

/** i1: sin sesión no se ve qué club es. */
export const SinCuenta: Story = {
  args: { view: { kind: 'login', href: '/ingresar?next=%2Frival%2Ffichar%2FX' } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Te pasaron un link para fichar' })).toBeVisible()
    await expect(c.queryByText('Deportivo Potrero')).not.toBeInTheDocument()
  },
}

/** i2: elegir número y fichar. */
export const ElegirNumero: Story = {
  args: {
    view: {
      kind: 'pick',
      invite,
      token: 'K3P9ABCDEFGHJKMNPQRSTUVWXYZ23456',
      needsCard: false,
      nickname: 'Nico',
      joinAction: fn(() =>
        Promise.resolve({
          success: true as const,
          clubId: invite.clubId,
          activated: false,
          members: 4,
        }),
      ),
      acceptAction: fn(() => Promise.resolve({ success: true as const })),
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: /^1, ya lo tiene alguien$/ })).toBeDisabled()
    await userEvent.click(c.getByRole('button', { name: '7' }))
    await userEvent.click(c.getByRole('button', { name: 'Fichar con el 7' }))
    await expect(await c.findByRole('dialog', { name: /Sos el 7 de/ })).toBeVisible()
  },
}

/** i3: ya juega en otro club. */
export const OtroClub: Story = {
  args: {
    view: {
      kind: 'other',
      invite: { ...invite, myStatus: 'other_club' },
      other: { name: 'La Quinta', look: OTHER_LOOK, official: true },
    },
  },
}

/** i4: pase en espera. */
export const PaseEnEspera: Story = {
  args: { view: { kind: 'wait', invite: { ...invite, myStatus: 'wait' }, until: days(4) } },
}

/** i5: plantel completo. */
export const PlantelCompleto: Story = {
  args: { view: { kind: 'full', invite: { ...invite, myStatus: 'full', members: 25 } } },
}

/** i6: link que no anda. */
export const LinkVencido: Story = {}
