import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { ClubMatchPlayer, ClubMatchView as View } from '@/modules/rival/club-match.types'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'
import { StadiumRoot } from '../../../stadium/StadiumRoot'
import { ClubMatchView } from './ClubMatchView'

const NOW = new Date('2026-12-14T15:00:00Z')
const STARTS = new Date('2026-12-18T01:00:00Z') // jueves 17 dic, 22:00 ART
const PLAYED = new Date('2026-12-14T00:00:00Z') // anoche

const POTRERO = {
  name: 'Deportivo Potrero',
  look: { initials: 'DP', shield: 'swiss', pattern: 'sash', colorA: 'blue', colorB: 'yellow' },
} as const
const BRAVOS = {
  name: 'Los Bravos',
  look: { initials: 'LB', shield: 'modern', pattern: 'stripes', colorA: 'red', colorB: 'white' },
} as const

const match: MatchdayPublic = {
  id: '00000000-0000-4000-8000-000000000001',
  code: 'K7M2PQRSTVWX',
  tenantName: 'Complejo Norte',
  tenantSlug: 'complejo-norte',
  tenantCity: 'Ciudad',
  courtName: 'Cancha 2',
  startsAt: STARTS,
  format: 5,
  maxStarters: 14,
  startersCount: 6,
  goalkeepersCount: 1,
  benchCount: 0,
  status: 'open',
  bookingState: 'verified',
  kind: 'club',
  fijoName: null,
  myStatus: 'starter',
  myRole: 'field',
  canManage: false,
}

const view: View = {
  home: { ...POTRERO, signed: 4 },
  away: null,
  cap: 7,
  minPlayers: 3,
  mySide: 'home',
  myClubRole: 'captain',
  myEntryId: 'e1',
  rivalToken: 'ZZZZABCDEFGHJKMNPQRSTUVWXYZ23456',
  result: null,
  // Los que ya se jugaron (`played`) terminaron anoche: el resultado ya se carga.
  resultFrom: new Date(PLAYED.getTime() + 3_600_000),
  resultUntil: new Date('2026-12-21T00:00:00Z'),
  canPropose: false,
  canConfirm: false,
  official: false,
}

let seq = 0
const p = (
  side: 'home' | 'away',
  nickname: string,
  number: number,
  extra: Partial<ClubMatchPlayer> = {},
): ClubMatchPlayer => ({
  entryId: `e${++seq}`,
  side,
  nickname,
  number,
  role: 'field',
  clubRole: null,
  goals: 0,
  isMe: false,
  ...extra,
})

seq = 0
const homeRoster = [
  p('home', 'Nico', 10, { isMe: true, clubRole: 'captain' }),
  p('home', 'Fede', 5, { clubRole: 'vice' }),
  p('home', 'Tincho', 1, { role: 'goalkeeper' }),
  p('home', 'Juanchi', 7),
]
const awayRoster = [p('away', 'Tano', 9), p('away', 'Gordo', 4), p('away', 'Lucho', 11)]

const ok = () => Promise.resolve({ success: true as const })

const meta = {
  title: 'Player/Rival/Fase1/ClubMatchView',
  component: ClubMatchView,
  parameters: { layout: 'fullscreen' },
  args: {
    match,
    view,
    roster: homeRoster,
    now: NOW,
    shareUrl: '/rival/p/K7M2PQRSTVWX',
    offer: null,
    linkInfo: null,
    justCreated: false,
    actions: {
      acceptAction: fn(ok),
      joinAction: fn(ok),
      leaveAction: fn(ok),
      cancelAction: fn(ok),
      proposeAction: fn(() => Promise.resolve({ success: true as const, noAgreement: false })),
      confirmAction: fn(ok),
      linkAction: fn(() => Promise.resolve({ success: false as const, error: 'No' })),
    },
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof ClubMatchView>

export default meta
type Story = StoryObj<typeof meta>

/** 3L: falta rival, el capitán pasa el link al otro capitán. */
export const FaltaRival: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Falta rival')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Pasar link al otro capitán' }))
    await expect(await screen.findByText(/los desafía/)).toBeVisible()
  },
}

/** El otro capitán entra con el link del desafío. */
export const AceptarDesafio: Story = {
  args: {
    view: { ...view, mySide: null, myClubRole: null, myEntryId: null, rivalToken: null },
    roster: [],
    offer: { token: 'ZZZZABCDEFGHJKMNPQRSTUVWXYZ23456', status: 'ok', myClubName: 'Los Bravos' },
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Aceptar el partido' }))
    await expect(args.actions.acceptAction).toHaveBeenCalled()
  },
}

/** Con rival: cada uno se anota por su club. */
export const ConRival: Story = {
  args: {
    view: { ...view, away: { ...BRAVOS, signed: 3 }, rivalToken: null },
    roster: [...homeRoster, ...awayRoster],
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Van por Los Bravos' })).toBeVisible()
    // Con 3 firmas por club alcanza: no avisa que faltan.
    await userEvent.click(c.getByRole('button', { name: 'Me bajo' }))
    await expect(
      await screen.findByRole('dialog', { name: '¿Te bajás del partido?' }),
    ).toBeVisible()
    await expect(args.actions.leaveAction).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Sí, me bajo' }))
    await waitFor(() => expect(args.actions.leaveAction).toHaveBeenCalledTimes(1))
  },
}

/** Antes de la hora, con pocos anotados: avisa que así no va a contar. */
export const FaltanAnotados: Story = {
  args: {
    view: {
      ...view,
      away: { ...BRAVOS, signed: 1 },
      rivalToken: null,
      // Todavía no se jugó: el resultado se carga una hora después de empezar.
      resultFrom: new Date(STARTS.getTime() + 3_600_000),
    },
    roster: homeRoster,
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/Para que el resultado cuente, cada club necesita/),
    ).toBeVisible()
  },
}

const played = { ...match, startsAt: PLAYED }

/** 3M: ya se jugó, el capitán carga el resultado. */
export const CargarResultado: Story = {
  args: {
    match: played,
    view: { ...view, away: { ...BRAVOS, signed: 3 }, rivalToken: null, canPropose: true },
    roster: [...homeRoster, ...awayRoster],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Cargar resultado' }))
    await expect(await screen.findByRole('button', { name: 'Guardar resultado' })).toBeVisible()
  },
}

/** 3N: el otro club lo cargó; "¿Salió así?". */
export const SalioAsi: Story = {
  args: {
    match: played,
    view: {
      ...view,
      mySide: 'away',
      away: { ...BRAVOS, signed: 3 },
      rivalToken: null,
      canPropose: true,
      canConfirm: true,
      result: {
        status: 'pending',
        home: 3,
        away: 1,
        round: 1,
        proposedBy: 'home',
        figuraEntryId: 'e2',
      },
    },
    roster: [...homeRoster, ...awayRoster],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: '¿Salió así?' })).toBeVisible()
    await expect(c.getByRole('button', { name: 'Corregir marcador' })).toBeVisible()
    // El segundo paso dice que falta un toque: cerrarlo no confirma.
    await userEvent.click(c.getByRole('button', { name: 'Sí, salió así' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Falta un toque: 3 a 1' }))
    await expect(sheet.getByRole('button', { name: 'Confirmar resultado' })).toBeEnabled()
  },
}

/** 3O: oficial verificado. */
export const Oficial: Story = {
  args: {
    match: played,
    view: {
      ...view,
      away: { ...BRAVOS, signed: 3 },
      rivalToken: null,
      official: true,
      result: {
        status: 'confirmed',
        home: 3,
        away: 1,
        round: 1,
        proposedBy: 'home',
        figuraEntryId: 'e2',
      },
    },
    roster: [...homeRoster, ...awayRoster],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Oficial verificado')).toBeVisible()
    await expect(c.getByRole('link', { name: 'Ver historial oficial' })).toBeVisible()
  },
}

/** 3P: sin acuerdo. */
export const SinAcuerdo: Story = {
  args: {
    match: played,
    view: {
      ...view,
      away: { ...BRAVOS, signed: 3 },
      rivalToken: null,
      canPropose: true,
      result: {
        status: 'no_agreement',
        // Sin acuerdo, la base no devuelve nada de la propuesta.
        home: null,
        away: null,
        round: 2,
        proposedBy: 'away',
        figuraEntryId: null,
      },
    },
    roster: [...homeRoster, ...awayRoster],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Los capitanes no coinciden')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Cargar de nuevo' })).toBeVisible()
  },
}

/** Un jugador del club (no capitán) con el resultado sin confirmar: no ve el marcador propuesto. */
export const EsperandoConfirmacion: Story = {
  args: {
    match: played,
    view: {
      ...view,
      myClubRole: 'player',
      away: { ...BRAVOS, signed: 3 },
      rivalToken: null,
      result: {
        status: 'pending',
        home: null,
        away: null,
        round: 1,
        proposedBy: 'home',
        figuraEntryId: null,
      },
    },
    roster: [...homeRoster, ...awayRoster],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Falta que Los Bravos confirme el resultado.')).toBeVisible()
    await expect(c.queryByText('3–1')).not.toBeInTheDocument()
    await expect(c.queryByRole('button', { name: 'Avisarle por WhatsApp' })).not.toBeInTheDocument()
  },
}
