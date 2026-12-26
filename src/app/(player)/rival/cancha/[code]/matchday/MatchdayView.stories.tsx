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
import { StadiumRoot } from '../../../stadium/StadiumRoot'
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
    setProfileAction: fn(async () => ok),
    skipProfileAction: fn(async () => ok),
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
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof MatchdayView>

export default meta
type Story = StoryObj<typeof meta>

/** A: llega por WhatsApp sin sesión. Fichas anónimas, "Voy · Jugador" y "Arquero". */
export const SinSesionYaJugado: Story = {
  args: { now: new Date(base.startsAt.getTime() + 3 * 60 * 60 * 1000) },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: 'Entrá para ver cómo salió' })).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Voy · Jugador' })).not.toBeInTheDocument()
  },
}

export const SinSesion: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Martes 21:00' })).toBeVisible()
    await expect(
      c.getByText('15 de diciembre · Complejo Norte · Cancha 2 · Fútbol 5'),
    ).toBeVisible()
    await expect(c.getByText('8/10 en cancha · faltan 2')).toBeVisible()
    await expect(c.getAllByRole('listitem', { name: /Lugar ocupado/ })).toHaveLength(8)
    await expect(c.getAllByRole('listitem', { name: 'Lugar libre' })).toHaveLength(2)
    await expect(c.queryByText('Lucho')).not.toBeInTheDocument()
    await expect(c.getByRole('button', { name: 'Voy · Jugador' })).toBeVisible()
    await expect(c.getByText('¿Te anotó otro?')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Ya estoy en la lista' })).toBeVisible()
  },
}

/** B: con sesión y anotado, organizador. Nombres a la vista, "✓ Vas" y "Me bajo". */
export const AnotadoOrganizador: Story = {
  args: {
    signedIn: true,
    roster: starters8,
    entryGates: null,
    match: { ...base, myStatus: 'starter', myRole: 'field', canManage: true },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Lucho')).toBeVisible()
    await expect(c.getByText('De Nico')).toBeVisible()
    await expect(c.getByText('✓ Vas · Jugador')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Cancelar partido' })).toBeVisible()
    await expect(c.getByRole('button', { name: '+ Invitado' })).toBeVisible()
    // Anotado: no se ofrece reclamar un lugar de invitado.
    await expect(c.queryByText('¿Ya estás en la lista?')).not.toBeInTheDocument()
  },
}

/** C: cancha completa con banco. Reflectores prendidos y "Voy al banco". */
export const CompletoConBanco: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    match: { ...base, startersCount: 10, goalkeepersCount: 2, benchCount: 1 },
    roster: [
      ...starters8.map((e) => ({ ...e, isMe: false })),
      entry('Pato', { role: 'goalkeeper' }),
      entry('Lean'),
      entry('Juampi', { status: 'bench', benchPosition: 1 }),
    ],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Completa · 10/10')).toBeVisible()
    await expect(canvasElement.querySelector('.rs-pitch')).toHaveAttribute('data-lights', 'on')
    await expect(c.getByText('1. Juampi')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Voy al banco' })).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Voy al arco' })).not.toBeInTheDocument()
  },
}

/** F8 abre en Lista: en 390 px las fichas de 16 lugares no entran cómodas. */
export const F8EnLista: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: { ...base, format: 8, maxStarters: 16 },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: 'Lista' })).toHaveAttribute('aria-pressed', 'true')
    await expect(c.getByText('Faltan 8')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'La cancha' }))
    await expect(canvasElement.querySelector('.rs-pitch--dense')).not.toBeNull()
  },
}

/** El complejo canceló el turno: nadie más se puede anotar. */
export const TurnoCancelado: Story = {
  args: { match: { ...base, bookingState: 'lost' } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Turno cancelado')).toBeVisible()
    await expect(c.queryByRole('button', { name: /Voy/ })).not.toBeInTheDocument()
  },
}

/** Primer "Voy" sin apodo: la action pide la carta y se abre la hoja de apodo. */
export const PrimerIngreso: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8.map((e) => ({ ...e, isMe: false })),
    joinAction: fn<JoinMatchdayAction>(async () => ({
      success: false,
      error: 'Elegí tu apodo.',
      code: 'welcome_required',
    })),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Voy · Jugador' }))
    const dialog = await screen.findByRole('dialog')
    await expect(
      within(dialog).getByRole('heading', { name: '¿Cómo te dicen en la cancha?' }),
    ).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Listo, voy' }))
    await waitFor(() =>
      expect(args.acceptCardAndJoinAction).toHaveBeenCalledWith('K7M2PQRSTVWX', 'field', 'Nico'),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  },
}

/** "Me bajo" con alguien en el banco: la hoja "Subió Juampi del banco" con el aviso al grupo. */
export const MeBajoSubeElBanco: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: { ...base, myStatus: 'starter', myRole: 'field' },
    leaveAction: fn(async () => ({
      ...ok,
      promoted: ['Juampi'],
      startersCount: 10,
      maxStarters: 10,
    })),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Me bajo' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Sí, me bajo' }))
    const d = within(await screen.findByRole('dialog', { name: 'Te bajaste del partido' }))
    await expect(d.getByText('Subió Juampi del banco')).toBeInTheDocument()
    const wa = d.getByRole('link', { name: 'Avisar al grupo por WhatsApp' })
    await expect(wa.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\?text=/)
    await userEvent.click(d.getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  },
}

/** Recién armado: "¡Partido armado!" con el mensaje sin precios y el link de WhatsApp directo. */
export const RecienArmado: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    justCreated: true,
    roster: [entry('Nico', { isMe: true })],
    match: {
      ...base,
      startersCount: 1,
      goalkeepersCount: 0,
      myStatus: 'starter',
      myRole: 'field',
      canManage: true,
    },
  },
  play: async () => {
    const dialog = await screen.findByRole('dialog')
    const d = within(dialog)
    await expect(d.getByRole('heading', { name: '¡Partido armado!' })).toBeInTheDocument()
    await expect(d.getByText(/Confirmá con "Voy"/)).toBeInTheDocument()
    await expect(dialog.textContent).not.toMatch(/\$/)
    await expect(d.getByRole('link', { name: 'Pasar al grupo por WhatsApp' })).toBeInTheDocument()
  },
}

/** Cancelar: el foco arranca en "Volver", la hoja deja aire abajo y su cierre mide 44 px. */
export const CancelarArrancaEnVolver: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: { ...base, myStatus: 'starter', myRole: 'field', canManage: true },
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Cancelar partido' }))
    const dialog = await screen.findByRole('dialog')
    const d = within(dialog)
    await waitFor(() => expect(d.getByRole('button', { name: 'Volver' })).toHaveFocus())
    const close = d.getByRole('button', { name: 'Cerrar' }).getBoundingClientRect()
    await expect(close.height).toBeGreaterThanOrEqual(44)
    await expect(parseFloat(getComputedStyle(dialog).paddingBottom)).toBeGreaterThanOrEqual(20)
    await userEvent.click(d.getByRole('button', { name: 'Volver' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(args.cancelAction).not.toHaveBeenCalled()
  },
}

const rahul = entry('Rahul', {
  origin: 'guest',
  guestRelation: 'family',
  hostName: 'Nico',
  isMyGuest: true,
  canRemove: true,
})
const tincho = entry('Tincho', {
  origin: 'guest',
  guestRelation: 'friend',
  hostName: 'Nico',
  isMyGuest: true,
  claimed: true,
  canRevert: true,
})
const meIn = entry('Nico', { isMe: true })

/** "+ Invitado": nombre, vínculo y puesto. La línea de abajo es la declaración (sin casilla). */
export const AnotarInvitado: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: [meIn, ...starters8.slice(2)],
    match: { ...base, myStatus: 'starter', myRole: 'field' },
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: '+ Invitado' }))
    const dialog = await screen.findByRole('dialog')
    const d = within(dialog)
    await expect(d.getByRole('heading', { name: 'Anotar a un invitado' })).toBeInTheDocument()
    await userEvent.type(d.getByLabelText('Nombre o apodo'), 'Rahul')
    await userEvent.click(d.getByRole('button', { name: 'Familiar' }))
    await expect(dialog).toHaveTextContent(
      /Al anotarlo confirmás que es mayor de 18 y que sabe que lo anotás\. Si no quiere figurar, escribinos y lo sacamos\./,
    )
    await expect(d.getByRole('link', { name: 'escribinos' })).toHaveAttribute(
      'href',
      'mailto:privacidad@turnogol.app',
    )
    await expect(d.getByText(/Se ve como "Rahul · Familiar de Nico"/)).toBeInTheDocument()
    await expect(d.queryByRole('checkbox')).not.toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Anotarlo' }))
    await waitFor(() =>
      expect(args.addGuestAction).toHaveBeenCalledWith('K7M2PQRSTVWX', {
        name: 'Rahul',
        relation: 'family',
        role: 'field',
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  },
}

/** Con 3 invitados anotados no aparece "+ Invitado". */
export const TopeDeInvitados: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: [
      meIn,
      rahul,
      tincho,
      entry('Fede', { origin: 'guest', hostName: 'Nico', isMyGuest: true, canRemove: true }),
    ],
    match: { ...base, startersCount: 4, myStatus: 'starter', myRole: 'field' },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Invitados' })).toBeVisible()
    await expect(c.queryByRole('button', { name: '+ Invitado' })).not.toBeInTheDocument()
  },
}

/** Sacar a mi invitado: confirma con el foco en "Volver" y avisa quién subió del banco. */
export const SacarInvitado: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: [meIn, rahul, tincho],
    match: { ...base, startersCount: 3, myStatus: 'starter', myRole: 'field' },
    removeGuestAction: fn<RemoveGuestAction>(async () => ({ ...ok, promoted: ['Juampi'] })),
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Entró con su cuenta')).toBeVisible()
    await expect(c.getByRole('button', { name: 'No era su lugar' })).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Sacar' }))
    const dialog = await screen.findByRole('dialog')
    const d = within(dialog)
    await expect(
      d.getByRole('heading', { name: '¿Sacar a Rahul del partido?' }),
    ).toBeInTheDocument()
    await waitFor(() => expect(d.getByRole('button', { name: 'Volver' })).toHaveFocus())
    await userEvent.click(d.getByRole('button', { name: 'Sí, sacar a Rahul' }))
    await waitFor(() =>
      expect(args.removeGuestAction).toHaveBeenCalledWith('K7M2PQRSTVWX', rahul.entryId),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-rs-notice]')).toHaveTextContent(
        'Subió Juampi del banco.',
      ),
    )
  },
}

/** Me anotaron como invitado y entro con mi cuenta: elijo mi nombre y confirmo. */
export const ReclamarMiLugar: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: [
      entry('Nico'),
      entry('Rahul', {
        origin: 'guest',
        guestRelation: 'family',
        hostName: 'Nico',
        canClaim: true,
      }),
    ],
    match: { ...base, startersCount: 2 },
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Elegir mi nombre' }))
    const list = await screen.findByRole('dialog')
    await userEvent.click(within(list).getByRole('button', { name: /Rahul/ }))
    const title = await screen.findByRole('heading', { name: '¿Sos Rahul, familiar de Nico?' })
    const d = within(title.closest('[role="dialog"]') as HTMLElement)
    await userEvent.click(d.getByRole('button', { name: 'Sí, soy yo' }))
    await waitFor(() => expect(args.claimGuestAction).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  },
}

/** Vuelta del login con "Ya estoy en la lista": la elección se abre sola. */
export const VueltaDelLoginReclama: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    autoClaim: true,
    roster: [
      entry('Nico'),
      entry('Rahul', {
        origin: 'guest',
        guestRelation: 'friend',
        hostName: 'Nico',
        canClaim: true,
      }),
    ],
    match: { ...base, startersCount: 2 },
  },
  beforeEach: () => {
    window.sessionStorage.removeItem('tg-rival-md-auto-claim:K7M2PQRSTVWX')
  },
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog')
    await expect(
      within(dialog).getByRole('heading', { name: '¿Ya estás en la lista?' }),
    ).toBeInTheDocument()
    await expect(args.joinAction).not.toHaveBeenCalled()
  },
}

/** "Me bajo" sin invitados: también pregunta, y al bajarse lo dice. */
export const MeBajo: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: [meIn],
    match: { ...base, startersCount: 1, benchCount: 0, myStatus: 'starter', myRole: 'field' },
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Me bajo' }))
    await expect(await screen.findByText(/Tu lugar queda libre/)).toBeInTheDocument()
    await expect(args.leaveAction).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Sí, me bajo' }))
    await expect(await screen.findByText('Listo, te bajaste.')).toBeVisible()
  },
}

/** "Me bajo" con invitados míos sin reclamar: avisa que salen conmigo antes de bajarme. */
export const MeBajoConInvitados: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: [meIn, rahul, tincho],
    match: { ...base, startersCount: 3, myStatus: 'starter', myRole: 'field' },
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Me bajo' }))
    const dialog = await screen.findByRole('dialog')
    const d = within(dialog)
    await expect(d.getByRole('heading', { name: '¿Te bajás del partido?' })).toBeInTheDocument()
    // Tincho reclamó su lugar: se queda. Rahul (sin reclamar) sale conmigo.
    await expect(d.getByText(/Rahul también sale/)).toBeInTheDocument()
    await waitFor(() => expect(d.getByRole('button', { name: 'Volver' })).toHaveFocus())
    await expect(args.leaveAction).not.toHaveBeenCalled()
    await userEvent.click(d.getByRole('button', { name: 'Sí, me bajo' }))
    await waitFor(() => expect(args.leaveAction).toHaveBeenCalledWith('K7M2PQRSTVWX'))
  },
}

/** Otro reclamó el mismo lugar antes: la hoja se cierra y el aviso queda en la vista. */
export const ReclamoYaTomado: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: [
      entry('Nico'),
      entry('Rahul', {
        origin: 'guest',
        guestRelation: 'family',
        hostName: 'Nico',
        canClaim: true,
      }),
    ],
    match: { ...base, startersCount: 2 },
    claimGuestAction: fn<ClaimGuestAction>(async () => ({
      success: false,
      error: 'Otra persona ya entró en ese lugar.',
      code: 'taken',
    })),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Elegir mi nombre' }))
    const list = await screen.findByRole('dialog')
    await userEvent.click(within(list).getByRole('button', { name: /Rahul/ }))
    const no = await screen.findByRole('button', { name: 'No soy yo' })
    await waitFor(() => expect(no).toHaveFocus())
    await userEvent.click(screen.getByRole('button', { name: 'Sí, soy yo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      'Otra persona ya entró en ese lugar.',
    )
  },
}

// ─── Turno de la grilla (Sprint 2, maquetas 1D, 1E y 1G) ─────────────────────

const sinTurno: MatchdayPublic = {
  ...base,
  kind: 'casual',
  fijoName: null,
  courtName: null,
  bookingState: 'unlinked',
  startersCount: 6,
  canManage: true,
  myStatus: 'starter',
  myRole: 'field',
}
const linkable = { source: null, canLink: true, canUnlink: false, byName: true } as const
const cancha2 = {
  courtId: '00000000-0000-4000-8000-0000000000c2',
  courtName: 'Cancha 2',
  format: 5,
  source: 'grid' as const,
}

/** 1D: armado antes de tener turno. Quien gestiona ve "Buscar nuestro turno". */
export const SinTurnoVincular: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    match: sinTurno,
    roster: starters8.slice(0, 6),
    linkInfo: linkable,
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: 'Buscar nuestro turno' })).toBeVisible()
    await expect(c.getByText(/Si el complejo ya te anotó, buscalo/)).toBeVisible()
  },
}

/** 1E: la hoja busca a la hora del partido; "Sí, es este" confirma. */
export const VincularEncontrado: Story = {
  args: {
    ...SinTurnoVincular.args,
    linkAction: fn<LinkGridBookingAction>(async (_code, input) =>
      input.commit
        ? { ...ok, outcome: 'linked', options: [cancha2], byName: true }
        : { ...ok, outcome: 'choose', options: [cancha2], byName: true },
    ),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Buscar nuestro turno' }),
    )
    const dialog = await screen.findByRole('dialog')
    await expect(within(dialog).getByText(/Buscamos en Complejo Norte/)).toBeVisible()
    await expect(
      await within(dialog).findByText('Te lo anotó el complejo a tu nombre.'),
    ).toBeVisible()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sí, es este' }))
    await waitFor(() =>
      expect(args.linkAction).toHaveBeenLastCalledWith(base.code, {
        courtId: cancha2.courtId,
        name: null,
        commit: true,
      }),
    )
    await expect(
      await within(canvasElement).findByText('Listo. El partido quedó con el turno de Cancha 2.'),
    ).toBeVisible()
  },
}

/** Tope del día alcanzado: la hoja lo dice en su contexto y cierra con "Listo". */
export const VincularTope: Story = {
  args: {
    ...SinTurnoVincular.args,
    linkAction: fn<LinkGridBookingAction>(async () => ({
      success: false,
      error: 'Ya buscaste muchas veces hoy. Mañana podés buscar tu turno desde el partido.',
      code: 'link_limit',
    })),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Buscar nuestro turno' }),
    )
    const dialog = await screen.findByRole('dialog')
    await expect(
      await within(dialog).findByText(
        'Ya buscaste muchas veces hoy. Mañana podés volver a buscarlo acá.',
      ),
    ).toBeVisible()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  },
}

/** 1E sin coincidencia: pide el nombre con que lo anotó el encargado. */
export const VincularPorNombre: Story = {
  args: {
    ...SinTurnoVincular.args,
    linkAction: fn<LinkGridBookingAction>(async (_code, input) =>
      input.name
        ? { ...ok, outcome: 'choose', options: [cancha2], byName: true }
        : { ...ok, outcome: 'not_found', options: [], byName: true },
    ),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Buscar nuestro turno' }),
    )
    const dialog = await screen.findByRole('dialog')
    await expect(
      await within(dialog).findByText(
        'No encontramos un turno con tu nombre y apellido a esa hora.',
      ),
    ).toBeVisible()
    await userEvent.type(
      within(dialog).getByLabelText('¿A nombre de quién lo anotó el encargado?'),
      'Lucho',
    )
    await userEvent.click(within(dialog).getByRole('button', { name: 'Buscar' }))
    await expect(
      await within(dialog).findByText('Lo anotó el complejo a ese nombre.'),
    ).toBeVisible()
  },
}

/** 1G: "Turno reservado ›" abre de dónde salió y "No es nuestro turno". */
export const Desvincular: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    match: { ...sinTurno, bookingState: 'verified', courtName: 'Cancha 2' },
    roster: starters8.slice(0, 6),
    linkInfo: { source: 'fijo', canLink: false, canUnlink: true, byName: true },
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Turno reservado/ }))
    const dialog = await screen.findByRole('dialog')
    await expect(within(dialog).getByText(/Lo encontramos solos/)).toBeVisible()
    // El foco arranca en "Listo": un Enter apurado no desvincula.
    await expect(within(dialog).getByRole('button', { name: 'Listo' })).toHaveFocus()
    // Esc cierra y el foco vuelve al botón que la abrió.
    await userEvent.keyboard('{Escape}')
    const opener = within(canvasElement).getByRole('button', { name: /Turno reservado/ })
    await waitFor(() => expect(opener).toHaveFocus())
    await userEvent.click(opener)
    const again = await screen.findByRole('dialog')
    await userEvent.click(within(again).getByRole('button', { name: 'No es nuestro turno' }))
    await waitFor(() => expect(args.unlinkAction).toHaveBeenCalledWith(base.code))
    await expect(await within(canvasElement).findByText(/El partido quedó sin turno/)).toBeVisible()
  },
}

// Estados finales con la hoja abierta: axe (a11y en modo error) revisa lo que queda al terminar.

/** 1E sin coincidencia: la hoja queda abierta con el campo de nombre. */
export const HojaVincularCampoDeNombre: Story = {
  args: {
    ...SinTurnoVincular.args,
    linkAction: fn<LinkGridBookingAction>(async () => ({
      ...ok,
      outcome: 'not_found',
      options: [],
      byName: true,
    })),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Buscar nuestro turno' }),
    )
    const dialog = await screen.findByRole('dialog')
    await expect(
      await within(dialog).findByLabelText('¿A nombre de quién lo anotó el encargado?'),
    ).toBeVisible()
  },
}

/** 1E con dos turnos que coinciden: la hoja queda abierta para elegir la cancha. */
export const HojaVincularDosCanchas: Story = {
  args: {
    ...SinTurnoVincular.args,
    linkAction: fn<LinkGridBookingAction>(async () => ({
      ...ok,
      outcome: 'choose',
      options: [
        cancha2,
        {
          ...cancha2,
          courtId: '00000000-0000-4000-8000-0000000000c4',
          courtName: 'Cancha 4',
          format: 7,
        },
      ],
      byName: true,
    })),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Buscar nuestro turno' }),
    )
    const dialog = await screen.findByRole('dialog')
    await expect(await within(dialog).findByText('¿Cuál es tu turno?')).toBeVisible()
    await expect(within(dialog).getByRole('radio', { name: /Cancha 2 · Fútbol 5/ })).toBeChecked()
    await expect(within(dialog).getByRole('button', { name: 'Es este turno' })).toBeVisible()
  },
}

/** 1G: la hoja "Turno reservado" queda abierta con "No es nuestro turno". */
export const HojaTurnoReservado: Story = {
  args: {
    ...Desvincular.args,
    linkInfo: { source: 'grid', canLink: false, canUnlink: true, byName: true },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Turno reservado/ }))
    const dialog = await screen.findByRole('dialog')
    await expect(within(dialog).getByText(/Lo encontramos en Complejo Norte/)).toBeVisible()
    await expect(within(dialog).getByRole('button', { name: 'No es nuestro turno' })).toBeVisible()
  },
}

/** Quien no gestiona ve el estado como texto, sin botón. */
export const TurnoReservadoSinGestion: Story = {
  args: { signedIn: true, entryGates: null, roster: starters8, linkInfo: null },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Turno reservado')).toBeVisible()
    await expect(c.queryByRole('button', { name: /Turno reservado/ })).not.toBeInTheDocument()
    await expect(c.queryByRole('button', { name: 'Buscar nuestro turno' })).not.toBeInTheDocument()
  },
}

// ─── Sprint 2, entrega 2: cuestionario y Armar equipos ───────────────────────

const ids8 = starters8.map((e) => e.entryId)
const draft8 = {
  white: [ids8[0]!, ids8[1]!, ids8[2]!, ids8[3]!],
  bib: [ids8[4]!, ids8[5]!, ids8[6]!, ids8[7]!],
  starters: starters8,
}
const managing = {
  ...base,
  myStatus: 'starter' as const,
  myRole: 'field' as const,
  canManage: true,
}

/** 2A–2C: primer "Voy" de la cuenta. Cuatro toques, "¡Listo!" y nunca la división. */
export const CuestionarioCompleto: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8.map((e) => ({ ...e, isMe: false })),
    joinAction: fn<JoinMatchdayAction>(async () => ({
      ...ok,
      status: 'starter',
      completedQuota: false,
      askProfile: true,
    })),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Voy · Jugador' }))
    const dialog = await screen.findByRole('dialog', {
      name: 'Ya estás anotado',
    })
    const d = within(dialog)
    await expect(d.getByText(/Si querés, contestá 4 preguntas/)).toBeVisible()
    await userEvent.click(d.getByRole('button', { name: 'Mediocampista' }))
    await userEvent.click(await d.findByRole('button', { name: /Todas las semanas/ }))
    await userEvent.click(await d.findByRole('button', { name: /Puro picado con amigos/ }))
    await userEvent.click(await d.findByRole('button', { name: /Picante y al palo/ }))
    await expect(await screen.findByRole('heading', { name: '¡Listo!' })).toBeVisible()
    await expect(screen.getByText('Con esto armamos equipos parejos.')).toBeVisible()
    await expect(args.setProfileAction).toHaveBeenCalledWith({
      position: 'midfielder',
      q1: 2,
      q2: 1,
      q3: 3,
    })
    await expect(args.skipProfileAction).not.toHaveBeenCalled()
    // La división no se muestra (se ve recién en Tu Carta).
    await expect(screen.queryByText(/PRIMERA|AMATEUR|B METRO/i)).not.toBeInTheDocument()
  },
}

/** 2A con "Saltar": guarda el puesto según cómo se anotó (arquero) y no vuelve a abrirse. */
export const CuestionarioSalteado: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8.map((e) => ({ ...e, isMe: false })),
    joinAction: fn<JoinMatchdayAction>(async () => ({
      ...ok,
      status: 'starter',
      completedQuota: false,
      askProfile: true,
    })),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Voy al arco' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Saltar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(args.skipProfileAction).toHaveBeenCalledWith('goalkeeper')
    await expect(args.setProfileAction).not.toHaveBeenCalled()
  },
}

/** Un "Voy" de una cuenta a la que ya se le preguntó: no hay cuestionario. */
export const CuestionarioNoVuelve: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8.map((e) => ({ ...e, isMe: false })),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Voy · Jugador' }))
    await waitFor(() => expect(args.joinAction).toHaveBeenCalled())
    await expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  },
}

/** 2D: con 3 titulares no aparece "Armar equipos"; con 4 o más, sí. */
export const SinArmarEquiposConTres: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8.slice(0, 3),
    match: { ...managing, startersCount: 3 },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', { name: '+ Invitado' })).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Armar equipos' })).not.toBeInTheDocument()
  },
}

/** 2H: La cancha con los equipos guardados. Anillos, "Jugás sin pechera" y el dock con el equipo. */
export const ConEquipos: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: { ...base, myStatus: 'starter', myRole: 'field' },
    teams: {
      manual: false,
      byEntry: Object.fromEntries([
        ...draft8.white.map((id) => [id, 'white' as const]),
        ...draft8.bib.map((id) => [id, 'bib' as const]),
      ]),
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Jugás sin pechera')).toBeVisible()
    await expect(c.getByText('Titular · Sin pechera')).toBeVisible()
    await expect(c.getByRole('region', { name: 'Sin pechera' })).toBeVisible()
    await expect(
      within(c.getByRole('region', { name: 'Con pechera' })).getByRole('listitem', {
        name: /^Fede/,
      }),
    ).toBeVisible()
    // Quien no gestiona no ve "Armar equipos".
    await expect(c.queryByRole('button', { name: 'Armar equipos' })).not.toBeInTheDocument()
  },
}

// El sello aparece incluso mientras se arma el borrador. Guardar se habilita cuando
// el editor ya tiene equipos y terminó la transición.
async function waitForTeams(editor: HTMLElement) {
  const e = within(editor)
  await waitFor(() => expect(e.getByRole('button', { name: 'Guardar equipos' })).toBeEnabled())
  await expect(e.getByText('Equipos parejos')).toBeVisible()
}

/** 2E–2G: armar, cruzar dos a mano, guardar y la hoja para pasarlos por WhatsApp. */
export const ArmarEquipos: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: managing,
    draftTeamsAction: fn<DraftTeamsAction>(async () => ({ ...ok, ...draft8 })),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Armar equipos' }))
    const editor = await screen.findByRole('dialog', { name: 'Armar equipos' })
    const e = within(editor)
    await waitForTeams(editor)
    await expect(args.draftTeamsAction).toHaveBeenCalledWith('K7M2PQRSTVWX', 'balance', null)
    await userEvent.click(e.getByRole('button', { name: /^Tincho.*sin pechera/ }))
    await expect(e.getByText('Ahora tocá con quién cambiás a Tincho.')).toBeVisible()
    await userEvent.click(e.getByRole('button', { name: /^Mati.*con pechera/ }))
    await expect(e.getByText('Editado a mano')).toBeVisible()
    await expect(e.getByRole('button', { name: /Mezclar de nuevo/ })).toBeVisible()
    await userEvent.click(e.getByRole('button', { name: 'Guardar equipos' }))
    await expect(args.saveTeamsAction).toHaveBeenCalledWith('K7M2PQRSTVWX', {
      white: [ids8[0], ids8[1], ids8[5], ids8[3]],
      bib: [ids8[4], ids8[2], ids8[6], ids8[7]],
      manual: true,
    })
    const sheet = await screen.findByRole('dialog', { name: 'Equipos guardados' })
    // Se ve como en WhatsApp: el título en negrita, sin los asteriscos.
    const preview = sheet.querySelector('.rs-message')
    await expect(preview).toHaveTextContent('⚪ Sin pechera: Lucho 🧤, Nico, Mati, Rahul')
    await expect(preview?.textContent).not.toContain('*')
    await expect(
      within(sheet).getByRole('link', { name: 'Pasar equipos por WhatsApp' }),
    ).toBeVisible()
  },
}

/** 2E: "Mezclar de nuevo" pide otra mezcla al servidor con los equipos de ahora. */
export const MezclarDeNuevo: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: managing,
    draftTeamsAction: fn<DraftTeamsAction>(async () => ({ ...ok, ...draft8 })),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Armar equipos' }))
    const editor = await screen.findByRole('dialog', { name: 'Armar equipos' })
    const e = within(editor)
    await waitForTeams(editor)
    await userEvent.click(e.getByRole('button', { name: /Mezclar de nuevo/ }))
    await waitFor(() =>
      expect(args.draftTeamsAction).toHaveBeenLastCalledWith('K7M2PQRSTVWX', 'shuffle', {
        white: draft8.white,
        bib: draft8.bib,
      }),
    )
    await waitForTeams(editor)
    await userEvent.click(e.getByRole('button', { name: /Cambiar pecheras/ }))
    await expect(e.getByRole('button', { name: /^Lucho.*arquero.*con pechera/ })).toBeVisible()
  },
}

/** Con dos arqueros, no se guardan juntos en el mismo equipo. */
export const DosArquerosJuntos: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: [...starters8.slice(0, 7), { ...starters8[7]!, role: 'goalkeeper' }],
    match: { ...managing, goalkeepersCount: 2 },
    draftTeamsAction: fn<DraftTeamsAction>(async () => ({
      ...ok,
      white: draft8.white,
      bib: draft8.bib,
      starters: [...starters8.slice(0, 7), { ...starters8[7]!, role: 'goalkeeper' as const }],
    })),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Armar equipos' }))
    const editor = await screen.findByRole('dialog', { name: 'Armar equipos' })
    const e = within(editor)
    await waitForTeams(editor)
    await userEvent.click(e.getByRole('button', { name: /^Nico.*sin pechera/ }))
    await userEvent.click(e.getByRole('button', { name: /^Gonza.*arquero.*con pechera/ }))
    await userEvent.click(e.getByRole('button', { name: 'Guardar equipos' }))
    await expect(
      await e.findByText('Los dos arqueros tienen que quedar en equipos distintos.'),
    ).toBeVisible()
    await expect(args.saveTeamsAction).not.toHaveBeenCalled()
  },
}

/** 2I: cambió la lista mientras editaba. Avisa quién se bajó y quién entró, y no guarda. */
export const CambioLaLista: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: managing,
    draftTeamsAction: fn<DraftTeamsAction>(async () => ({ ...ok, ...draft8 })),
    saveTeamsAction: fn<SaveTeamsAction>(async () => {
      const juampi = entry('Juampi')
      return {
        ...ok,
        outcome: 'stale',
        draft: {
          white: [ids8[0]!, ids8[1]!, juampi.entryId, ids8[3]!],
          bib: draft8.bib,
          starters: [...starters8.filter((s) => s.displayName !== 'Tincho'), juampi],
        },
      }
    }),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Armar equipos' }))
    const editor = await screen.findByRole('dialog', { name: 'Armar equipos' })
    const e = within(editor)
    await waitForTeams(editor)
    await userEvent.click(e.getByRole('button', { name: 'Guardar equipos' }))
    await expect(
      await e.findByText(
        'Cambió la lista mientras editabas. Se bajó Tincho y entró Juampi. Ya actualizamos los equipos.',
      ),
    ).toBeVisible()
    await expect(e.getByRole('button', { name: /^Juampi.*sin pechera/ })).toBeVisible()
    await expect(
      screen.queryByRole('dialog', { name: 'Equipos guardados' }),
    ).not.toBeInTheDocument()
  },
}

/** Cerrar con equipos sin guardar pregunta antes; "Volver" sigue editando y nada se guarda. */
export const DescartarCambios: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: managing,
    draftTeamsAction: fn<DraftTeamsAction>(async () => ({ ...ok, ...draft8 })),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Armar equipos' }))
    const editor = await screen.findByRole('dialog', { name: 'Armar equipos' })
    const e = within(editor)
    await waitForTeams(editor)
    await userEvent.click(e.getByRole('button', { name: /^Tincho.*sin pechera/ }))
    await userEvent.click(e.getByRole('button', { name: /^Mati.*con pechera/ }))
    await userEvent.keyboard('{Escape}')
    const ask = await screen.findByRole('dialog', { name: '¿Descartar los cambios?' })
    // El foco arranca en "Volver": un Enter apurado no tira los equipos.
    await expect(within(ask).getByRole('button', { name: 'Volver' })).toHaveFocus()
    await userEvent.click(within(ask).getByRole('button', { name: 'Volver' }))
    // La hoja se cierra con animación: hasta que se va, el editor queda oculto para lectores.
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: '¿Descartar los cambios?' }),
      ).not.toBeInTheDocument(),
    )
    await expect(e.getByText('Editado a mano')).toBeVisible()
    await userEvent.click(await e.findByRole('button', { name: 'Cancelar' }))
    const again = await screen.findByRole('dialog', { name: '¿Descartar los cambios?' })
    await userEvent.click(within(again).getByRole('button', { name: 'Sí, descartar' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Armar equipos' })).not.toBeInTheDocument(),
    )
    await expect(args.saveTeamsAction).not.toHaveBeenCalled()
  },
}

/** Sin cambios, cerrar el editor no pregunta nada. */
export const CerrarSinCambios: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: managing,
    draftTeamsAction: fn<DraftTeamsAction>(async () => ({ ...ok, ...draft8 })),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Armar equipos' }))
    const editor = await screen.findByRole('dialog', { name: 'Armar equipos' })
    await waitForTeams(editor)
    await userEvent.click(within(editor).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Armar equipos' })).not.toBeInTheDocument(),
    )
    await expect(
      screen.queryByRole('dialog', { name: '¿Descartar los cambios?' }),
    ).not.toBeInTheDocument()
  },
}

/** Se bajaron dos con pechera y no había banco: sin sello de parejos, y quien gestiona rearma. */
const left6 = starters8.filter((s) => s.displayName !== 'Mati' && s.displayName !== 'Santi')
export const EquiposDesparejos: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: left6,
    match: { ...managing, startersCount: 6 },
    teams: {
      manual: false,
      byEntry: Object.fromEntries(
        left6.map((s) => [s.entryId, draft8.white.includes(s.entryId) ? 'white' : 'bib'] as const),
      ),
    },
    draftTeamsAction: fn<DraftTeamsAction>(async () => ({ ...ok, ...draft8 })),
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Cambió la lista. Rearmá los equipos.')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Cambiar equipos' }))
    const editor = await screen.findByRole('dialog', { name: 'Armar equipos' })
    const e = within(editor)
    await expect(e.getByText('Equipos desparejos')).toBeVisible()
    await expect(e.queryByText('Equipos parejos')).not.toBeInTheDocument()
    // Abre con los guardados: el motor no corre hasta que se lo pidan.
    await expect(args.draftTeamsAction).not.toHaveBeenCalled()
    await userEvent.click(e.getByRole('button', { name: /Mezclar de nuevo/ }))
    await expect(args.draftTeamsAction).toHaveBeenCalledWith(
      'K7M2PQRSTVWX',
      'shuffle',
      expect.anything(),
    )
  },
}

// ── Post-partido (entrega 3, maquetas 3A a 3F) ────────────────────────────────────────────────
const PLAYED = new Date('2026-12-14T00:00:00Z') // anoche 21:00 ART; NOW es 12:00 ART
const playedManaging = { ...managing, startsAt: PLAYED }
const teams8 = {
  manual: false,
  byEntry: Object.fromEntries([
    ...draft8.white.map((id) => [id, 'white' as const]),
    ...draft8.bib.map((id) => [id, 'bib' as const]),
  ]),
}
const savedResult = {
  whiteScore: 3,
  bibScore: 2,
  split: true,
  ownGoalsWhite: 1,
  ownGoalsBib: 0,
  figuraEntryId: ids8[1]!,
  verified: true,
  firstSavedAt: new Date('2026-12-14T02:00:00Z'),
  correctable: true,
  white: draft8.white,
  bib: draft8.bib,
  goals: { [ids8[1]!]: 2, [ids8[4]!]: 1, [ids8[5]!]: 1 },
}

/** 3A: pasada la hora, quien gestiona ve "Cargá el resultado" y el botón. */
export const CargarResultado: Story = {
  args: { signedIn: true, entryGates: null, roster: starters8, match: playedManaging },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(
      c.getByText(
        'Este partido ya se jugó. Cargá el resultado para que quede en el historial del grupo.',
      ),
    ).toBeVisible()
    await expect(c.getByRole('button', { name: 'Cargar resultado' })).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Armar equipos' })).not.toBeInTheDocument()
  },
}

/** 3A: quien no gestiona ve solo "Este partido ya se jugó." y ningún botón. */
export const ResultadoPendienteSinGestionar: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: { ...playedManaging, canManage: false },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Este partido ya se jugó.')).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Cargar resultado' })).not.toBeInTheDocument()
  },
}

/** En juego (empezó y el turno no terminó): todavía no se carga el resultado (migr. 143). */
export const EnJuego: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: {
      ...managing,
      startsAt: new Date(NOW.getTime() - 30 * 60_000),
      resultFrom: new Date(NOW.getTime() + 30 * 60_000),
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(
      c.getByText('Se está jugando. El resultado se carga cuando termina el partido.'),
    ).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Cargar resultado' })).not.toBeInTheDocument()
  },
}

/** 3B y 3C: con equipos. Marcador, goles que suben el marcador y Figura. */
export const PostPartidoConEquipos: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: playedManaging,
    teams: teams8,
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Cargar resultado' }))
    const dialog = await screen.findByRole('dialog', { name: 'Resultado' })
    const d = within(dialog)
    await expect(d.getByRole('heading', { name: '¿Jugaron así?' })).toBeVisible()
    await userEvent.click(d.getByRole('button', { name: 'Sumar uno: Sin pechera' }))
    await userEvent.click(d.getByRole('button', { name: /Sumar goleadores o Figura/ }))
    await expect(d.getByText('Sin pechera · 0 de 1 cargados')).toBeVisible()
    await userEvent.click(d.getByRole('button', { name: 'Sumar uno: Goles de Nico' }))
    await expect(d.getByText('Sin pechera · 1 de 1 ✓')).toBeVisible()
    // Otro gol de ese lado sube el marcador.
    await userEvent.click(d.getByRole('button', { name: 'Sumar uno: Goles de Tincho' }))
    await expect(d.getByText('Sin pechera · 2 de 2 ✓')).toBeVisible()
    await userEvent.click(
      within(d.getByRole('group', { name: 'Figura · opcional' })).getByRole('button', {
        name: 'Nico',
      }),
    )
    await userEvent.click(d.getByRole('button', { name: 'Guardar resultado' }))
    await waitFor(() =>
      expect(args.saveResultAction).toHaveBeenCalledWith(base.code, {
        whiteScore: 2,
        bibScore: 0,
        split: true,
        white: draft8.white,
        bib: draft8.bib,
        removed: [],
        goals: expect.arrayContaining([{ entryId: ids8[1]!, count: 1 }]),
        ownGoalsWhite: 0,
        ownGoalsBib: 0,
        figuraEntryId: ids8[1]!,
      }),
    )
    await expect(await screen.findByText('Listo. El resultado quedó guardado.')).toBeVisible()
  },
}

/** 3D: sin equipos armados. Se tocan los de pechera o se guarda el marcador solo. */
export const PostPartidoSinEquipos: Story = {
  args: { signedIn: true, entryGates: null, roster: starters8, match: playedManaging },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Cargar resultado' }))
    const dialog = await screen.findByRole('dialog', { name: 'Resultado' })
    const d = within(dialog)
    await expect(
      d.getByRole('heading', { name: 'Tocá los que jugaron con pechera · 0 de 4' }),
    ).toBeVisible()
    // Sin marcar pecheras hay un solo botón y guarda el marcador.
    await expect(
      d.queryByRole('button', { name: 'Guardar solo el marcador' }),
    ).not.toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Sumar uno: Con pechera' }))
    await userEvent.click(d.getByRole('button', { name: 'Guardar resultado' }))
    await waitFor(() =>
      expect(args.saveResultAction).toHaveBeenCalledWith(
        base.code,
        expect.objectContaining({ split: false, whiteScore: 0, bibScore: 1, bib: [], goals: [] }),
      ),
    )
  },
}

/** Cargó goles y después sacó las pecheras: no queda trabado, puede guardar solo el marcador. */
export const PostPartidoGolesSinPecheras: Story = {
  args: { signedIn: true, entryGates: null, roster: starters8, match: playedManaging },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Cargar resultado' }))
    const d = within(await screen.findByRole('dialog', { name: 'Resultado' }))
    const bibs = within(d.getByRole('region', { name: /Tocá los que jugaron con pechera/ }))
    await userEvent.click(bibs.getByRole('button', { name: 'Fede' }))
    await userEvent.click(d.getByRole('button', { name: /Sumar goleadores o Figura/ }))
    await userEvent.click(d.getByRole('button', { name: 'Sumar uno: Goles de Mati' }))
    await userEvent.click(bibs.getByRole('button', { name: 'Fede' }))
    await userEvent.click(d.getByRole('button', { name: 'Guardar resultado' }))
    await expect(await d.findByRole('alert')).toBeVisible()
    await expect(args.saveResultAction).not.toHaveBeenCalled()
    await userEvent.click(d.getByRole('button', { name: 'Guardar solo el marcador' }))
    await waitFor(() =>
      expect(args.saveResultAction).toHaveBeenCalledWith(
        base.code,
        expect.objectContaining({ split: false, whiteScore: 1, bibScore: 0, goals: [] }),
      ),
    )
  },
}

/** Un toque no guarda 0 a 0: es con lo que abre la pantalla, así que pregunta. */
export const PostPartidoCeroACero: Story = {
  args: { signedIn: true, entryGates: null, roster: starters8, match: playedManaging },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Cargar resultado' }))
    const d = within(await screen.findByRole('dialog', { name: 'Resultado' }))
    await userEvent.click(d.getByRole('button', { name: 'Guardar resultado' }))
    await expect(await d.findByText(/¿Terminó 0 a 0\?/)).toBeVisible()
    await expect(args.saveResultAction).not.toHaveBeenCalled()
    await userEvent.click(d.getByRole('button', { name: 'Sí, terminó 0 a 0' }))
    await waitFor(() => expect(args.saveResultAction).toHaveBeenCalledTimes(1))
  },
}

/** Con equipos, si un lado queda vacío al ajustar quiénes vinieron, aparece "solo el marcador". */
export const PostPartidoEquipoVacio: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: playedManaging,
    teams: teams8,
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Cargar resultado' }))
    const dialog = await screen.findByRole('dialog', { name: 'Resultado' })
    const d = within(dialog)
    await expect(
      d.queryByRole('button', { name: 'Guardar solo el marcador' }),
    ).not.toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Ajustar quiénes vinieron' }))
    const came = within(d.getByRole('region', { name: '¿Quiénes vinieron?' }))
    for (const name of ['Fede', 'Mati', 'Santi', 'Gonza']) {
      await userEvent.click(came.getByRole('button', { name }))
    }
    await userEvent.click(d.getByRole('button', { name: 'Guardar resultado' }))
    await expect(
      await d.findByText(
        'Quedó un equipo sin nadie. Revisá quiénes vinieron o guardá solo el marcador.',
      ),
    ).toBeVisible()
    await userEvent.click(d.getByRole('button', { name: 'Guardar solo el marcador' }))
    // El marcador quedó 0 a 0: pregunta una vez.
    await userEvent.click(d.getByRole('button', { name: 'Sí, terminó 0 a 0' }))
    await waitFor(() =>
      expect(args.saveResultAction).toHaveBeenCalledWith(
        base.code,
        expect.objectContaining({
          split: false,
          white: draft8.white,
          bib: [],
          removed: draft8.bib,
        }),
      ),
    )
  },
}

/** Cerrar el editor con cambios pregunta antes; "Sí, descartar" no guarda nada. */
export const PostPartidoDescartar: Story = {
  args: { signedIn: true, entryGates: null, roster: starters8, match: playedManaging },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Cargar resultado' }))
    const dialog = await screen.findByRole('dialog', { name: 'Resultado' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sumar uno: Sin pechera' }))
    await userEvent.click(within(dialog).getByRole('button', { name: /Cancelar/ }))
    const confirm = await screen.findByRole('dialog', { name: '¿Descartar los cambios?' })
    await expect(within(confirm).getByRole('button', { name: 'Volver' })).toHaveFocus()
    await userEvent.click(within(confirm).getByRole('button', { name: 'Sí, descartar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(args.saveResultAction).not.toHaveBeenCalled()
  },
}

/** 3E: el resultado en La cancha. Goles y Figura; nunca quién hizo el gol en contra. */
export const ResultadoGuardado: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: playedManaging,
    teams: teams8,
    result: savedResult,
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const card = c.getByRole('region', { name: 'Resultado' })
    const r = within(card)
    await expect(r.getByText('3')).toBeVisible()
    await expect(r.getByText('Cargado por el equipo')).toBeVisible()
    // Cada goleador bajo el número de su equipo.
    await expect(r.getByText('Nico 2')).toBeVisible()
    await expect(r.getByText('Fede 1, Mati 1')).toBeVisible()
    await expect(r.getByText(/Figura · Nico/)).toBeVisible()
    await expect(r.queryByText(/contra/i)).not.toBeInTheDocument()
    await expect(r.getByRole('button', { name: 'Corregir resultado' })).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Cargar resultado' })).not.toBeInTheDocument()
  },
}

/** 3E: pasadas las 24 h no se corrige; quien no gestiona tampoco. Compartir sí. */
export const ResultadoSinCorregir: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: { ...playedManaging, canManage: false, bookingState: 'unlinked' },
    result: { ...savedResult, correctable: false, verified: false },
  },
  play: async ({ canvasElement }) => {
    const r = within(within(canvasElement).getByRole('region', { name: 'Resultado' }))
    await expect(r.getByText('Sin cancha verificada')).toBeVisible()
    await expect(r.queryByRole('button', { name: 'Corregir resultado' })).not.toBeInTheDocument()
    await expect(r.getByRole('button', { name: 'Compartir en WhatsApp o Instagram' })).toBeVisible()
  },
}

// 1×1 PNG: la vista previa de la tarjeta sin servidor.
const PNG_1PX = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  ),
  (ch) => ch.charCodeAt(0),
)

/** 3F: compartir arranca en "Solo marcador"; pide las dos imágenes y en escritorio descarga. */
export const CompartirResultado: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    roster: starters8,
    match: playedManaging,
    teams: teams8,
    result: savedResult,
  },
  beforeEach: () => {
    const original = window.fetch
    const asked: string[] = []
    window.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input)
      if (!url.includes('/api/player/rival/tarjeta/')) return original(input, init)
      asked.push(url)
      return new Response(PNG_1PX, { headers: { 'Content-Type': 'image/png' } })
    }
    ;(window as unknown as { __rivalCardAsked: string[] }).__rivalCardAsked = asked
    return () => {
      window.fetch = original
    }
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Compartir en WhatsApp o Instagram' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Compartir el resultado' })
    const d = within(dialog)
    await expect(d.getByRole('button', { name: 'Solo marcador' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(
      await d.findByRole('img', { name: 'Imagen del resultado con el marcador' }),
    ).toBeVisible()
    await userEvent.click(d.getByRole('button', { name: 'Con goles y Figura' }))
    await expect(
      await d.findByRole('img', { name: 'Imagen del resultado con goles y Figura' }),
    ).toBeVisible()
    await expect(d.getByRole('button', { name: 'Descargar imagen' })).toBeEnabled()
    const asked = (window as unknown as { __rivalCardAsked: string[] }).__rivalCardAsked
    await expect(asked.some((u) => u.endsWith('/K7M2PQRSTVWX/solo'))).toBe(true)
    await expect(asked.some((u) => u.endsWith('/K7M2PQRSTVWX/destacados'))).toBe(true)
  },
}

// ─── La lista pegada al armar (migr. 148) ────────────────────────────────────

const deLaLista = (name: string) =>
  entry(name, { origin: 'guest', guestRelation: 'guest', hostName: 'Lucho', canClaim: true })

/** Está en la lista y toca "Voy": en vez de mandarlo al banco, le pregunta si es alguno. */
export const VoyEstandoEnLaLista: Story = {
  args: {
    signedIn: true,
    entryGates: null,
    match: { ...base, startersCount: 10 },
    roster: [
      entry('Lucho', { role: 'goalkeeper' }),
      ...['Fede', 'Juanma', 'Tomi', 'Leo', 'Rama', 'Gonza', 'Facu', 'Mati', 'Santi'].map(deLaLista),
    ],
    nicknameDefault: 'Santiago',
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Voy' }))
    const d = within(await screen.findByRole('dialog'))
    await expect(d.getByRole('heading', { name: '¿Ya estás en la lista?' })).toBeInTheDocument()
    await expect(args.joinAction).not.toHaveBeenCalled()
    // El que se parece a mi nombre va primero, aunque sea el último de la lista.
    const [first] = d.getAllByRole('button', { name: /En cancha$/ })
    await expect(first).toHaveTextContent('Santi')
    // Quien no está en la lista encuentra la salida sin deslizar.
    const out = d.getByRole('button', { name: /No estoy en la lista/ })
    await waitFor(() =>
      expect(out.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    )
    await userEvent.click(first!)
    await userEvent.click(await screen.findByRole('button', { name: 'Sí, soy yo' }))
    await waitFor(() => expect(args.claimGuestAction).toHaveBeenCalledTimes(1))
    await expect(args.joinAction).not.toHaveBeenCalled()
  },
}

/** No está en la lista: se anota igual, en un toque más. */
export const VoySinEstarEnLaLista: Story = {
  args: VoyEstandoEnLaLista.args,
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Voy' }))
    await userEvent.click(
      await screen.findByRole('button', { name: 'No estoy en la lista, voy al banco' }),
    )
    await waitFor(() => expect(args.joinAction).toHaveBeenCalledWith(base.code, 'field'))
  },
}

// ─── Rotan el arco (migr. 149) ───────────────────────────────────────────────

/** Nadie se anota de arquero: ni en la barra de abajo ni en el dibujo. */
export const RotanElArco: Story = {
  args: {
    match: { ...base, startersCount: 3, goalkeepersCount: 0, rotatingGoal: true },
    signedIn: true,
    entryGates: null,
    roster: [entry('Lucho'), entry('Fede'), entry('Tomi')],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText(/Rotan el arco$/)).toBeVisible()
    await expect(c.getByRole('button', { name: 'Voy' })).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Voy al arco' })).not.toBeInTheDocument()
  },
}

/** Al anotar a un invitado no se pregunta el puesto. */
export const RotanElArcoInvitado: Story = {
  args: {
    match: {
      ...base,
      startersCount: 2,
      goalkeepersCount: 0,
      rotatingGoal: true,
      myStatus: 'starter',
      myRole: 'field',
    },
    signedIn: true,
    entryGates: null,
    roster: [entry('Lucho'), entry('Nico', { isMe: true })],
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: '+ Invitado' }))
    const d = within(await screen.findByRole('dialog'))
    await expect(d.getByRole('button', { name: 'Amigo' })).toBeInTheDocument()
    await expect(d.queryByText('Juega de')).not.toBeInTheDocument()
  },
}
