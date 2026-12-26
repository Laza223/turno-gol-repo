import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { RivalFormResult } from './actions'
import { AlertOptIn } from './AlertOptIn'

const tenants = [
  { id: 't1', name: 'El Galpón' },
  { id: 't2', name: 'Open Door' },
]

const meta = {
  title: 'Player/Rival/AlertOptIn',
  component: AlertOptIn,
  parameters: { layout: 'padded' },
  args: {
    tenants,
    signedIn: true,
    subscribed: [],
    action: fn(async (): Promise<RivalFormResult> => ({ success: true })),
    unsubscribeAction: fn(async (): Promise<RivalFormResult> => ({ success: true })),
    entry: {
      sendMagicLink: fn(async () => ({ status: 'idle' as const })),
      startGoogle: fn(async () => ({ status: 'idle' as const })),
    },
  },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient min-h-dvh p-4 text-portal-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AlertOptIn>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByLabelText('Solo si buscan arquero')).not.toBeChecked()
    await expect(canvas.getAllByRole('button', { name: 'Avisarme por mail' })).toHaveLength(1)
  },
}

export const GuardaYConfirma: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Avisarme por mail' }))
    await expect(await canvas.findByRole('status')).toHaveTextContent(
      'Listo, te avisamos por mail cuando se publique un partido (máximo uno por día). Te podés dar de baja cuando quieras.',
    )
    await expect(args.action).toHaveBeenCalledTimes(1)
  },
}

export const ConErrorDelServidor: Story = {
  args: {
    action: fn(async (): Promise<RivalFormResult> => ({
      success: false,
      error: 'Elegí un complejo.',
      field: 'tenantId',
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Avisarme por mail' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Elegí un complejo.')
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Avisarme por mail' })).toBeEnabled(),
    )
  },
}

export const YaSuscripto: Story = {
  args: { subscribed: [{ tenantId: 't1', onlyGoalkeeper: true }] },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Avisame de partidos en' }))
    await userEvent.click(
      await within(document.body).findByRole('menuitemradio', { name: 'El Galpón' }),
    )
    await expect(canvas.getByText(/Ya tenés el aviso activado en ese complejo/)).toBeInTheDocument()
    // La casilla toma la preferencia guardada.
    await expect(canvas.getByLabelText('Solo si buscan arquero')).toBeChecked()
    // Se puede actualizar la preferencia y también darse de baja desde la sesión.
    await expect(canvas.getByRole('button', { name: 'Actualizar aviso' })).toBeEnabled()
    await userEvent.click(canvas.getByRole('button', { name: 'Dejar de avisarme' }))
    await expect(
      await canvas.findByText('Listo, no te vamos a avisar más de ese complejo.'),
    ).toBeInTheDocument()
    await expect(args.unsubscribeAction).toHaveBeenCalledTimes(1)
  },
}

/** Llega desde el filtro del tablón: el complejo viene elegido y la preferencia guardada, cargada. */
export const ConComplejoElegido: Story = {
  args: { defaultTenantId: 't1', subscribed: [{ tenantId: 't1', onlyGoalkeeper: true }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', { name: 'Avisame de partidos en' })).toHaveTextContent(
      'El Galpón',
    )
    await expect(canvas.getByLabelText('Solo si buscan arquero')).toBeChecked()
    await expect(canvas.getByRole('button', { name: 'Actualizar aviso' })).toBeEnabled()
  },
}

/** Sin sesión abre el ingreso de RIVAL (crea la cuenta) y vuelve al complejo que estaba mirando. */
export const SinSesion: Story = {
  args: { signedIn: false, defaultTenantId: 't1' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Entrá para activar el aviso' }))
    const dialog = await screen.findByRole('dialog', { name: /activar el aviso/i })
    await expect(dialog.querySelector('input[name="next"]')).toHaveValue('/rival?complejo=t1')
  },
}
