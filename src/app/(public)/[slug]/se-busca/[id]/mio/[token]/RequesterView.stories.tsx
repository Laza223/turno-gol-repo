import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import type { ActionResult } from '@/shared/types/action-result'
import type { RequesterMatchCall } from '@/modules/match-calls/match-call.types'
import { RequesterView } from './RequesterView'

const call: RequesterMatchCall = {
  kind: 'rival',
  playersWanted: null,
  startsAt: new Date('2026-12-27T00:00:00Z'),
  isOpen: true,
  found: false,
  signups: 1,
  numberEnding: '0142',
}

/** El link privado de quien pidió el aviso: cerrarlo o sacar su número, sin cuenta. */
const meta = {
  title: 'Player/SeBusca/RequesterView',
  component: RequesterView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    call,
    now: new Date('2026-12-26T15:00:00Z'),
    closeAction: fn(async (): Promise<ActionResult> => ({ success: true })),
    removeNumberAction: fn(async () => ({ success: true as const })),
  },
} satisfies Meta<typeof RequesterView>

export default meta
type Story = StoryObj<typeof meta>

export const Abierto: Story = {
  play: async ({ args, canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Se anotó 1 equipo')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Ya conseguí rival' }))
    await waitFor(() => expect(args.closeAction).toHaveBeenCalled())
    await expect(args.removeNumberAction).not.toHaveBeenCalled()
  },
}

/** Sin número en el aviso no se ofrece sacarlo. */
export const SinNumero: Story = {
  args: { call: { ...call, numberEnding: null } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('button', { name: 'Sacar mi número' })).toBeNull()
  },
}

/** Si el servidor no pudo, se dice y se puede volver a tocar. */
export const NoSePudoCerrar: Story = {
  args: {
    closeAction: fn(async (): Promise<ActionResult> => ({
      success: false,
      error: 'No pudimos guardarlo. Probá de nuevo.',
    })),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Ya conseguí rival' }))
    await expect(await c.findByText('No pudimos guardarlo. Probá de nuevo.')).toBeVisible()
  },
}

export const Cerrado: Story = {
  args: { call: { ...call, isOpen: false, found: true, numberEnding: null } },
}

/** El turno pasó o se canceló y la limpieza todavía no corrió: puede borrarlo ya. */
export const CerradoConNumero: Story = {
  args: { call: { ...call, isOpen: false } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: 'Borrar mi número ahora' }),
    ).toBeEnabled()
  },
}
