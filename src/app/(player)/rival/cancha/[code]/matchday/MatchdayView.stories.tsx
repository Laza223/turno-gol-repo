import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { MatchdayPublic, MatchdayRosterEntry } from '@/modules/rival/matchday.types'
import type {
  AddGuestAction,
  ClaimGuestAction,
  JoinMatchdayAction,
  LinkGridBookingAction,
  RemoveGuestAction,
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
          Arquero
        </button>
      ),
      claim: (
        <button type="button" className="rs-link">
          Reclamar mi lugar
        </button>
      ),
    },
    joinAction: fn<JoinMatchdayAction>(async () => ({
      ...ok,
      status: 'starter',
      completedQuota: false,
    })),
    acceptCardAndJoinAction: fn(async () => ({
      ...ok,
      status: 'starter' as const,
      completedQuota: false,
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
export const SinSesion: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Complejo Norte · Cancha 2' })).toBeVisible()
    await expect(c.getByText('8/10 en cancha · faltan 2')).toBeVisible()
    await expect(c.getAllByRole('listitem', { name: /Lugar ocupado/ })).toHaveLength(8)
    await expect(c.getAllByRole('listitem', { name: 'Lugar libre' })).toHaveLength(2)
    await expect(c.queryByText('Lucho')).not.toBeInTheDocument()
    await expect(c.getByRole('button', { name: 'Voy · Jugador' })).toBeVisible()
    await expect(c.getByText('¿Te anotaron como invitado?')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Reclamar mi lugar' })).toBeVisible()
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
    await expect(c.getByText('Familiar de Nico')).toBeVisible()
    await expect(c.getByText('✓ Vas · Jugador')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Cancelar partido' })).toBeVisible()
    await expect(c.getByRole('button', { name: '+ Invitado' })).toBeVisible()
    // Anotado: no se ofrece reclamar un lugar de invitado.
    await expect(c.queryByText('¿Te anotaron como invitado?')).not.toBeInTheDocument()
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
    await expect(c.getByText('Cancha completa · 10/10')).toBeVisible()
    await expect(canvasElement.querySelector('.rs-pitch')).toHaveAttribute('data-lights', 'on')
    await expect(c.getByText('1. Juampi')).toBeVisible()
    await expect(c.getByRole('button', { name: 'Voy al banco' })).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Arquero' })).not.toBeInTheDocument()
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
    const dialog = await screen.findByRole('dialog')
    const d = within(dialog)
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
    await expect(c.getByRole('button', { name: 'Volver a invitado' })).toBeVisible()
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
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Reclamar mi lugar' }))
    const list = await screen.findByRole('dialog')
    await userEvent.click(within(list).getByRole('button', { name: /Rahul/ }))
    const title = await screen.findByRole('heading', { name: '¿Sos Rahul, familiar de Nico?' })
    const d = within(title.closest('[role="dialog"]') as HTMLElement)
    await userEvent.click(d.getByRole('button', { name: 'Sí, reclamar mi lugar' }))
    await waitFor(() => expect(args.claimGuestAction).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  },
}

/** Vuelta del login con "Reclamar mi lugar": la elección se abre sola. */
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
      within(dialog).getByRole('heading', { name: '¿Te anotaron como invitado?' }),
    ).toBeInTheDocument()
    await expect(args.joinAction).not.toHaveBeenCalled()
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
      error: 'Otra persona ya reclamó ese lugar.',
      code: 'taken',
    })),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Reclamar mi lugar' }))
    const list = await screen.findByRole('dialog')
    await userEvent.click(within(list).getByRole('button', { name: /Rahul/ }))
    const no = await screen.findByRole('button', { name: 'No soy yo' })
    await waitFor(() => expect(no).toHaveFocus())
    await userEvent.click(screen.getByRole('button', { name: 'Sí, reclamar mi lugar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      'Otra persona ya reclamó ese lugar.',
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

/** 1D: armado antes de tener turno. Quien gestiona ve "Vincular turno". */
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
    await expect(c.getByRole('button', { name: 'Vincular turno' })).toBeVisible()
    await expect(c.getByText(/Si el complejo ya te anotó, vinculalo/)).toBeVisible()
  },
}

/** 1E: la hoja busca a la hora del partido; "Es este, vincular" confirma. */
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
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Vincular turno' }))
    const dialog = await screen.findByRole('dialog')
    await expect(within(dialog).getByText(/Buscamos en la grilla de Complejo Norte/)).toBeVisible()
    await expect(
      await within(dialog).findByText('Te lo anotó el complejo a tu nombre.'),
    ).toBeVisible()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Es este, vincular' }))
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
      error: 'Ya buscaste muchas veces hoy. Mañana podés vincular el turno desde el partido.',
      code: 'link_limit',
    })),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Vincular turno' }))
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
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Vincular turno' }))
    const dialog = await screen.findByRole('dialog')
    await expect(
      await within(dialog).findByText('No encontramos un turno a tu nombre a esa hora.'),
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

/** 1G: "Turno reservado ›" abre de dónde salió y "No es nuestro turno, desvincular". */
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
    await expect(within(dialog).getByText(/Se vinculó solo/)).toBeVisible()
    // El foco arranca en "Listo": un Enter apurado no desvincula.
    await expect(within(dialog).getByRole('button', { name: 'Listo' })).toHaveFocus()
    // Esc cierra y el foco vuelve al botón que la abrió.
    await userEvent.keyboard('{Escape}')
    const opener = within(canvasElement).getByRole('button', { name: /Turno reservado/ })
    await waitFor(() => expect(opener).toHaveFocus())
    await userEvent.click(opener)
    const again = await screen.findByRole('dialog')
    await userEvent.click(
      within(again).getByRole('button', { name: 'No es nuestro turno, desvincular' }),
    )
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
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Vincular turno' }))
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
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Vincular turno' }))
    const dialog = await screen.findByRole('dialog')
    await expect(await within(dialog).findByText('¿Cuál es tu turno?')).toBeVisible()
    await expect(within(dialog).getByRole('radio', { name: /Cancha 2 · Fútbol 5/ })).toBeChecked()
    await expect(within(dialog).getByRole('button', { name: 'Vincular este turno' })).toBeVisible()
  },
}

/** 1G: la hoja "Turno reservado" queda abierta con "No es nuestro turno, desvincular". */
export const HojaTurnoReservado: Story = {
  args: {
    ...Desvincular.args,
    linkInfo: { source: 'grid', canLink: false, canUnlink: true, byName: true },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Turno reservado/ }))
    const dialog = await screen.findByRole('dialog')
    await expect(within(dialog).getByText(/Lo encontramos en la grilla/)).toBeVisible()
    await expect(
      within(dialog).getByRole('button', { name: 'No es nuestro turno, desvincular' }),
    ).toBeVisible()
  },
}

/** Quien no gestiona ve el estado como texto, sin botón. */
export const TurnoReservadoSinGestion: Story = {
  args: { signedIn: true, entryGates: null, roster: starters8, linkInfo: null },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Turno reservado')).toBeVisible()
    await expect(c.queryByRole('button', { name: /Turno reservado/ })).not.toBeInTheDocument()
    await expect(c.queryByRole('button', { name: 'Vincular turno' })).not.toBeInTheDocument()
  },
}
