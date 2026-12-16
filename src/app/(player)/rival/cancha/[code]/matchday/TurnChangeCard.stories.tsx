import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { StadiumRoot } from '../../../stadium/StadiumRoot'
import { TurnChangeCard } from './TurnChangeCard'

const art = (day: number, time: string) => new Date(`2026-12-${day}T${time}:00-03:00`)

const meta = {
  title: 'Player/Rival/Fase1/TurnChangeCard',
  component: TurnChangeCard,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    code: 'K7M2PQRSTVWX',
    change: {
      kind: 'moved',
      seenStartsAt: art(22, '21:00'),
      seenCourtName: 'Cancha 2',
      startsAt: art(22, '22:00'),
      courtId: '00000000-0000-4000-8000-000000000003',
      courtName: 'Cancha 3',
      format: 5,
      formatChanged: false,
    },
    tenantName: 'Complejo Norte',
    shareUrl: 'https://example.com/rival/p/K7M2PQRSTVWX',
    isFijo: true,
    canManage: true,
    rearmHref: '/rival/armar',
    ackAction: fn(async () => ({ success: true as const })),
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <main className="rs-screen">
          <Story />
        </main>
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof TurnChangeCard>

export default meta
type Story = StoryObj<typeof meta>

export const Movido: Story = {
  play: async ({ args, canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('link', { name: 'Avisar al grupo' })).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Ya avisé' }))
    await expect(args.ackAction).toHaveBeenCalledWith(
      'K7M2PQRSTVWX',
      '2026-12-23T01:00:00.000Z',
      '00000000-0000-4000-8000-000000000003',
    )
  },
}

export const Cancelado: Story = {
  args: { change: { kind: 'canceled', startsAt: art(22, '21:00'), byPlayer: false } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'El complejo canceló el turno' })).toBeVisible()
    await expect(c.getByRole('link', { name: 'Armar en otro horario' })).toBeVisible()
  },
}

/** Un anotado que no gestiona ve el cambio, sin botones. */
export const SinGestionar: Story = {
  args: { canManage: false },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button')).toBeNull()
  },
}
