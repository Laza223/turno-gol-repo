import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { MatchdayPublic, MatchdayRosterEntry } from '@/modules/rival/matchday.types'
import type { JoinMatchdayAction } from '../../../matchday-actions'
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
    await expect(c.queryByRole('button', { name: /Invitado/ })).not.toBeInTheDocument()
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
