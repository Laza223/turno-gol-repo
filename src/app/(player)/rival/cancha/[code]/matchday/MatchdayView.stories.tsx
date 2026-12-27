import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { MatchdayPublic, MatchdayRosterEntry } from '@/modules/rival/matchday.types'
import type {
  AddGuestAction,
  ClaimGuestAction,
  DraftTeamsAction,
  JoinMatchdayAction,
  LinkGridBookingAction,
  RemoveGuestAction,
  SaveResultAction,
  SaveTeamsAction,
  UnlinkBookingAction,
} from '../../../matchday-actions'
import { GlassRivalRoot } from '../../../stadium/GlassRivalRoot'
import { MatchdayView } from './MatchdayView'

const NOW = new Date('2026-12-14T15:00:00Z')
const STARTS = new Date('2026-12-16T00:00:00Z') // martes 15 dic, 21:00 ART

const base: MatchdayPublic = {
  id: '00000000-0000-4000-8000-000000000001',
  code: 'K7M2PQRSTVWX',
  tenantName: 'Complejo Norte',
  tenantSlug: 'complejo-norte',
  tenantCity: 'Ciudad',
  courtName: 'Cancha 2',
  startsAt: STARTS,
  format: 5,
  maxStarters: 10,
  startersCount: 8,
  goalkeepersCount: 1,
  benchCount: 0,
  status: 'open',
  bookingState: 'verified',
  kind: 'fijo',
  fijoName: 'Martes 21:00 · Complejo Norte',
  myStatus: null,
  myRole: null,
  canManage: false,
}

let seq = 0
function entry(name: string, extra: Partial<MatchdayRosterEntry> = {}): MatchdayRosterEntry {
  seq += 1
  return {
    entryId: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    origin: 'self',
    role: 'field',
    status: 'starter',
    benchPosition: null,
    displayName: name,
    avatarUrl: null,
    guestRelation: null,
    hostName: null,
    isMe: false,
    isMyGuest: false,
    claimed: false,
    canRemove: false,
    canRevert: false,
    canClaim: false,
    ...extra,
  }
}

const starters8 = [
  entry('Lucho', { role: 'goalkeeper' }),
  entry('Nico', { isMe: true }),
  entry('Tincho'),
  entry('Rahul', { origin: 'guest', guestRelation: 'family', hostName: 'Nico' }),
  entry('Fede'),
  entry('Mati'),
  entry('Santi'),
  entry('Gonza'),
]

const ok = { success: true as const }
const meta = {
  title: 'Player/Rival/Fase1/MatchdayView',
  component: MatchdayView,
  parameters: { layout: 'fullscreen' },
  args: {
    match: base,
    roster: [],
    signedIn: false,
    now: NOW,
    shareUrl: 'https://turnogol.app/rival/p/K7M2PQRSTVWX',
    inviteMessage:
      '⚽ *Martes 21:00 · Complejo Norte*\n📍 Complejo Norte · Cancha 2 (F5)\nYa estamos 8/10. Confirmá con "Voy" acá:\nhttps://turnogol.app/rival/p/K7M2PQRSTVWX',
    justCreated: false,
    autoJoinRole: null,
    autoClaim: false,
    intentParam: 'rival_intent',
    nicknameDefault: 'Nico',
    entryGates: {
      field: (
        <button type="button" className="rs-cta rs-grow">
          Voy · Jugador
        </button>
      ),
      goalkeeper: (
        <button type="button" className="rs-ghost">
          Voy al arco
        </button>
      ),
      claim: (
        <button type="button" className="rs-link">
          Ya estoy en la lista
        </button>
      ),
      result: (
        <button type="button" className="rs-cta rs-grow">
          Entrá para ver cómo salió
        </button>
      ),
    },
    joinAction: fn<JoinMatchdayAction>(async () => ({
      ...ok,
      status: 'starter',
      completedQuota: false,
      askProfile: false,
    })),
    acceptCardAndJoinAction: fn(async () => ({
      ...ok,
      status: 'starter' as const,
      completedQuota: false,
      askProfile: false,
    })),
    leaveAction: fn(async () => ({ ...ok, promoted: [], startersCount: 7, maxStarters: 10 })),
    cancelAction: fn(async () => ok),
    addGuestAction: fn<AddGuestAction>(async () => ({ ...ok, status: 'starter' })),
    removeGuestAction: fn<RemoveGuestAction>(async () => ({ ...ok, promoted: [] })),
    revertGuestClaimAction: fn(async () => ({ ...ok, promoted: [] })),
    claimGuestAction: fn<ClaimGuestAction>(async () => ({ ...ok, status: 'starter' })),
    acceptCardAndClaimAction: fn(async () => ({ ...ok, status: 'starter' as const })),
    linkInfo: null,
    linkAction: fn<LinkGridBookingAction>(async () => ({
      ...ok,
      outcome: 'not_found',
      options: [],
      byName: true,
    })),
    unlinkAction: fn<UnlinkBookingAction>(async () => ok),
    teams: null,
    draftTeamsAction: fn<DraftTeamsAction>(async () => ({
      ...ok,
      white: [],
      bib: [],
      starters: [],
    })),
    saveTeamsAction: fn<SaveTeamsAction>(async () => ({ ...ok, outcome: 'saved' })),
    result: null,
    saveResultAction: fn<SaveResultAction>(async () => ({ ...ok, outcome: 'saved' })),
  },
  decorators: [
    (Story) => (
      <div data-portal-glass="" className="min-h-dvh bg-portal-bg">
        <GlassRivalRoot>
          <Story />
        </GlassRivalRoot>
      </div>
    ),
  ],
} satisfies Meta<typeof MatchdayView>

export default meta
type Story = StoryObj<typeof meta>

/** Organizador en etapa abierta con lugares libres: 1 CTA WhatsApp + `Falta gente` + menú `···`. */
export const OrganizadorAbierto: Story = {
  args: {
    signedIn: true,
    match: {
      ...base,
      bookingState: 'unlinked',
      myStatus: 'starter',
      myRole: 'field',
      canManage: true,
    },
    roster: starters8,
    linkInfo: { canLink: true, canUnlink: false, byName: true, source: null },
    hasSearchAvailable: true,
    searchSlot: <p className="rs-hint">Panel de aviso</p>,
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    // Sin cartel ámbar de "Sin turno reservado" ni barra apilada de 4 botones.
    await expect(c.queryByText(/Sin turno reservado en TurnoGol/i)).not.toBeInTheDocument()
    await expect(c.getByRole('link', { name: /Pasar link por WhatsApp/i })).toBeVisible()
    await expect(c.getByRole('button', { name: 'Falta gente' })).toBeVisible()
    // Las acciones secundarias viven dentro del menú ···.
    await userEvent.click(c.getByRole('button', { name: 'Más opciones del partido' }))
    const dialog = within(await screen.findByRole('dialog'))
    await expect(dialog.getByRole('button', { name: /\+ Invitado/i })).toBeVisible()
    await expect(
      dialog.getByRole('button', { name: /Vincular con mi turno del complejo/i }),
    ).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Cancelar partido' })).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  },
}

/** Invitado con sesión: toca `Voy` y se anota en 1 toque, sin `ProfileSheet` ni `ClaimSheet` innecesario. */
export const InvitadoUnToque: Story = {
  args: {
    signedIn: true,
    match: { ...base, myStatus: null, myRole: null, canManage: false },
    roster: [
      entry('Lucho', { role: 'goalkeeper' }),
      entry('Tincho'),
      entry('Fede', { origin: 'guest', guestRelation: 'guest', canClaim: true }),
    ],
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Voy · Jugador' }))
    await waitFor(() => expect(args.joinAction).toHaveBeenCalledWith(base.code, 'field'))
  },
}

/** Visitante sin sesión: privacidad estricta (cero nombres, aviso "Los nombres se ven al entrar"). */
export const SinSesionPrivado: Story = {
  args: {
    signedIn: false,
    match: base,
    roster: [],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Los nombres se ven al entrar.')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Voy · Jugador' })).toBeVisible()
  },
}
