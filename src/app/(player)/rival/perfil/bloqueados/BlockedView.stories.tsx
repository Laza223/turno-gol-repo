import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, screen, fn, userEvent, waitFor, within } from 'storybook/test'
import type { UnblockPersonAction } from '../../safety-actions'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { BlockedView } from './BlockedView'

// Personas inventadas.
const meta = {
  title: 'Player/Rival/Fase1/PersonasBloqueadas',
  component: BlockedView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    people: [
      { blockId: '11111111-1111-4111-8111-111111111111', nickname: 'Rulo' },
      { blockId: '22222222-2222-4222-8222-222222222222', nickname: 'El Colo' },
    ],
    played: [
      {
        code: 'K7M2PQRSTVWX',
        startsAt: new Date('2026-12-15T21:00:00-03:00'),
        tenantName: 'Complejo Norte',
      },
    ],
    unblockAction: fn<UnblockPersonAction>(async () => ({ success: true as const })),
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof BlockedView>

export default meta
type Story = StoryObj<typeof meta>

export const ConPersonas: Story = {
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('link', { name: /Complejo Norte/ })).toHaveAttribute(
      'href',
      '/rival/p/K7M2PQRSTVWX',
    )
    await userEvent.click(c.getByRole('button', { name: 'Desbloquear a Rulo' }))
    // Pregunta antes: volver a bloquear pide encontrar a esa persona en un partido.
    await expect(args.unblockAction).not.toHaveBeenCalled()
    await userEvent.click(await screen.findByRole('button', { name: 'Sí, desbloquear' }))
    await waitFor(() => expect(args.unblockAction).toHaveBeenCalledWith(args.people[0]!.blockId))
  },
}

export const Vacia: Story = {
  args: { people: [], played: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('No tenés a nadie bloqueado.')).toBeVisible()
  },
}
