import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, within } from 'storybook/test'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { bigRoster, days, forming, noClub, NOW, official, roster } from './club-fixtures'
import { ClubView } from './ClubView'

const ok = () => Promise.resolve({ success: true as const })

const meta = {
  title: 'Player/Rival/Fase1/ClubView',
  component: ClubView,
  parameters: { layout: 'fullscreen' },
  args: {
    state: noClub,
    roster: [],
    now: NOW,
    myName: 'Nico',
    canFound: true,
    inviteUrl: null,
    actions: {
      checkNameAction: fn(() => Promise.resolve({ success: true as const, free: true })),
      renameAction: fn(ok),
      setNumberAction: fn(ok),
      setRoleAction: fn(ok),
      removeAction: fn(ok),
      leaveAction: fn(ok),
      rotateAction: fn(() =>
        Promise.resolve({ success: true as const, token: 'ZZZZABCDEFGHJKMNPQRSTUVWXYZ23456' }),
      ),
      pauseAction: fn(ok),
    },
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof ClubView>

export default meta
type Story = StoryObj<typeof meta>

/** 3A: sin club, en la lista. */
export const SinClub: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Fundá tu club' })).toBeVisible()
    await expect(c.getByRole('link', { name: 'Fundar club' })).toHaveAttribute(
      'href',
      '/rival/club/fundar',
    )
    await expect(c.getByRole('link', { name: 'Mi Club' })).toHaveAttribute('aria-current', 'page')
  },
}

/** g6: fundó, se fue y espera 30 días para fundar otro. */
export const FundarEnEspera: Story = {
  args: { state: { club: null, transferUntil: null, foundUntil: days(26) } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('26')).toBeVisible()
    await expect(c.getByRole('heading', { name: /Podés fundar otro el/ })).toBeVisible()
    await expect(c.queryByRole('button', { name: /Fundar club/ })).not.toBeInTheDocument()
  },
}

/** Sin la lista, espera su pase después de irse de un club oficial. */
export const PaseEnEspera: Story = {
  args: { canFound: false, state: { club: null, transferUntil: days(4), foundUntil: null } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: /Tu pase se habilita el/ })).toBeVisible()
    await expect(c.queryByRole('button', { name: /Fundar club/ })).not.toBeInTheDocument()
  },
}

/** 3E: en formación, capitán. */
export const EnFormacion: Story = {
  args: {
    state: { club: forming, transferUntil: null, foundUntil: null },
    roster,
    inviteUrl: 'http://localhost:3000/rival/fichar/K3P9ABCDEFGHJKMNPQRSTUVWXYZ23456',
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Quedan 11 días')).toBeVisible()
    await expect(c.getByRole('link', { name: 'Pasar link para fichar' })).toHaveAttribute(
      'href',
      expect.stringContaining('wa.me/?text='),
    )
  },
}

/** 3G: oficial, con el menú de un jugador (3J) y la confirmación de capitanía (g5). */
export const OficialCapitan: Story = {
  args: {
    state: { club: official, transferUntil: null, foundUntil: null },
    roster: bigRoster,
    inviteUrl: 'http://localhost:3000/rival/fichar/K3P9ABCDEFGHJKMNPQRSTUVWXYZ23456',
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByText(/Club oficial · 7 jugadores/)).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Opciones de Tincho' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Pasarle la capitanía' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Sí, pasarla' }))
    await expect(args.actions.setRoleAction).toHaveBeenCalledWith(
      official.id,
      bigRoster[2]?.memberId,
      'captain',
    )
  },
}

/** Ajustes → link para fichar (g1). */
export const LinkParaFichar: Story = {
  args: OficialCapitan.args,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Ajustes del club' }))
    await userEvent.click(await screen.findByRole('button', { name: /Link para fichar/ }))
    await expect(await screen.findByRole('link', { name: 'Pasar por WhatsApp' })).toBeVisible()
    await expect(screen.getByRole('switch', { name: /Pausar el link/ })).toHaveAttribute(
      'aria-checked',
      'false',
    )
  },
}

/** Un jugador del plantel: ve el club, no maneja nada. */
export const OficialJugador: Story = {
  args: {
    state: {
      club: { ...official, myRole: 'player', invite: null, myNumber: 9 },
      transferUntil: null,
      foundUntil: null,
    },
    roster: bigRoster.map((x) => ({ ...x, isMe: x.nickname === 'Tincho' })),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('button', { name: /Opciones de/ })).not.toBeInTheDocument()
    await expect(c.queryByRole('link', { name: 'Pasar link para fichar' })).not.toBeInTheDocument()
  },
}

/** m3: llegaron a 5 hace un rato; el festejo sale una vez. */
export const RecienOficial: Story = {
  args: {
    state: {
      club: { ...official, members: 5, activatedAt: new Date(NOW.getTime() - 3_600_000) },
      transferUntil: null,
      foundUntil: null,
    },
    roster: bigRoster.slice(0, 5),
  },
  play: async () => {
    await expect(screen.getByRole('dialog', { name: /ya es oficial/ })).toBeVisible()
  },
}

/** 3H: capitán de un club oficial con resultados oficiales. */
export const HistorialOficial: Story = {
  args: {
    state: { club: official, transferUntil: null, foundUntil: null },
    roster: bigRoster,
    inviteUrl: 'http://localhost:3000/rival/fichar/K3P9ABCDEFGHJKMNPQRSTUVWXYZ23456',
    canArmMatch: true,
    history: [
      {
        code: 'K7M2PQRSTVWX',
        startsAt: days(-5),
        rival: {
          name: 'Los Bravos',
          look: {
            initials: 'LB',
            shield: 'modern',
            pattern: 'stripes',
            colorA: 'red',
            colorB: 'white',
          },
        },
        myScore: 3,
        rivalScore: 1,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Historial oficial' })).toBeVisible()
    await expect(c.getByRole('link', { name: 'Armar partido del club' })).toHaveAttribute(
      'href',
      '/rival/armar?club=1',
    )
  },
}
