import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import { days, invite, NOW, OTHER_LOOK } from '../../club/club-fixtures'
import { RivalEntryGate } from '../../RivalEntryGate'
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
  args: {
    view: {
      kind: 'login',
      gate: (
        <RivalEntryGate
          next="/rival/fichar/X"
          label="Ingresar"
          purpose="fichar"
          sendMagicLink={fn(async () => ({ status: 'idle' as const }))}
          startGoogle={fn(async () => ({ status: 'idle' as const }))}
          className="rs-cta"
        />
      ),
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Te pasaron un link para fichar' })).toBeVisible()
    await expect(c.queryByText('Deportivo Potrero')).not.toBeInTheDocument()
    // El ingreso de RIVAL, que crea la cuenta: no manda a /ingresar.
    await userEvent.click(c.getByRole('button', { name: 'Ingresar' }))
    // La hoja entra con una animación: recién al terminar se ve.
    const gate = await screen.findByRole('dialog', { name: /fichar en el club/i })
    await waitFor(() => expect(gate).toBeVisible())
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
