import { useState, type ComponentProps } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import type { RivalPublicMatch, RivalRosterEntry } from '@/modules/rival/rival.types'
import { buildShareHref } from '@/modules/rival/rival-share'
import type { RivalFormResult } from '../../actions'
import { MatchView } from './MatchView'

// Reloj congelado de las stories: sábado 2026-03-14, 15:30 ART.
const NOW = new Date('2026-03-14T18:30:00Z')

const match = (o: Partial<RivalPublicMatch> = {}): RivalPublicMatch => ({
  id: 'm1',
  tenantId: 't1',
  tenantName: 'El Galpón',
  tenantSlug: 'el-galpon',
  tenantCity: 'Luján',
  startsAt: new Date('2026-03-15T00:00:00Z'), // sábado 21:00
  format: 5,
  capacity: 10,
  level: 'parejo',
  status: 'open',
  seeking: null,
  seekingPosition: null,
  confirmedCount: 7,
  filledAt: null,
  courtDeclared: false,
  hasStamp: true,
  isOrganizer: false,
  ...o,
})

const person = (
  o: Partial<RivalRosterEntry> & { participantId: string; shortName: string },
): RivalRosterEntry => ({
  playerId: `pl-${o.participantId}`,
  role: 'player',
  status: 'confirmed',
  origin: 'invite',
  isMe: false,
  avatarUrl: null,
  confirmedAt: new Date('2026-03-13T12:00:00Z'),
  position: null,
  zone: null,
  gamesPlayed: null,
  memberSince: null,
  ...o,
})

// Lo que le falta a la bienvenida: todo (alguien nuevo) o solo la posición y la zona.
const BOTH = { identity: true, profile: true, position: true }
const PROFILE_ONLY = { identity: false, profile: true, position: true }

const roster = [
  person({ participantId: 'a', shortName: 'Ana P.' }),
  person({ participantId: 'b', shortName: 'Beto R.' }),
]

// La marca del verde (variante `pill`); con espacios, para que `aria-pressed:from-…` de los chips no cuente.
const GREEN = /(^|\s)from-\(--portal-btn-a\)(\s|$)/

const meta = {
  title: 'Player/Rival/MatchView',
  component: MatchView,
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient min-h-dvh text-portal-ink">
        <Story />
      </div>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/rival/p/ABCDEFGHJK' } },
  },
  args: {
    code: 'ABCDEFGHJK',
    match: match(),
    signedIn: false,
    roster: [],
    shareUrl: '/rival/p/ABCDEFGHJK',
    shareHref: '#avisar-al-grupo',
    justCreated: false,
    now: NOW,
    welcome: null,
    autoJoin: false,
    openWelcome: false,
    intentParam: 'rival_intent',
    cancelAction: fn(async () => ({ success: true as const })),
    joinAction: fn(async () => ({ success: true as const })),
    acceptAndJoinAction: fn(async (): Promise<RivalFormResult> => ({ success: true })),
    leaveAction: fn(async () => ({ success: true as const })),
    whatsappPrefill: '1123456789',
    publishAction: fn(async (_prev: RivalFormResult, _fd: FormData): Promise<RivalFormResult> => ({
      success: true,
    })),
    unpublishAction: fn(async () => ({ success: true as const })),
    decideAction: fn(async () => ({ success: true as const })),
    removeAction: fn(async () => ({ success: true as const })),
    reportMatchAction: fn(async () => ({ success: true as const })),
    reportPlayerAction: fn(async () => ({ success: true as const })),
  },
} satisfies Meta<typeof MatchView>

export default meta
type Story = StoryObj<typeof meta>

/**
 * La hoja cuelga de `body`. No se espera a `animation.finished`: cuando una story falla en axe,
 * Storybook deja pausadas las animaciones del resto del archivo y esa promesa no resuelve nunca.
 */
async function openDialog() {
  return within(await within(document.body).findByRole('dialog'))
}

/**
 * Un `play` que confirma en la hoja termina recién cuando la hoja se fue. Antes de pasar axe,
 * Storybook congela las animaciones (la hoja queda en opacidad 0, con el fondo en `aria-hidden`) y,
 * si la lista todavía está en su transición de vista, axe no ve ningún modal: `aria-hidden-focus`.
 */
async function dialogGone() {
  await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull())
}

export const SinSesion: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { name: 'El Galpón' })).toBeInTheDocument()
    await expect(canvas.getByText('Faltan 3')).toBeInTheDocument()
    await expect(canvas.getByText('Reservada en TurnoGol')).toBeInTheDocument()
    // Ninguna persona, y ningún botón muerto (el "Voy" sin sesión lo pone la page con el login).
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(canvas.queryByText('Quiénes van')).toBeNull()
  },
}

export const ConSesionVeNombres: Story = {
  args: { signedIn: true, roster },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Quiénes van')).toBeInTheDocument()
    await expect(canvas.getByText('Ana P.')).toBeInTheDocument()
  },
}

export const ParticipanteEnElBanco: Story = {
  args: {
    signedIn: true,
    match: match({ confirmedCount: 10 }),
    roster: [
      ...roster,
      person({ participantId: 'me', shortName: 'Vos V.', status: 'bench', isMe: true }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByText(
        'Quedaste en el banco. Si alguien se baja, entrás vos. Lo ves en Mis partidos.',
      ),
    ).toBeInTheDocument()
    // Ya está adentro: no hay "Voy", sí "Me bajo".
    await expect(canvas.queryByRole('button', { name: 'Voy' })).toBeNull()
    await expect(canvas.getByRole('button', { name: 'Me bajo' })).toBeInTheDocument()
  },
}

export const InvitadoConSesion: Story = {
  args: { signedIn: true, roster },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Voy' }))
    await waitFor(() => expect(args.joinAction).toHaveBeenCalledWith('ABCDEFGHJK'))
  },
}

export const InvitadoSinBienvenida: Story = {
  args: {
    signedIn: true,
    roster,
    welcome: { firstName: 'Martin', position: null, zone: null, needs: BOTH },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    // "Voy" no suma: abre la tarjeta, y su botón acepta y suma en un toque.
    await userEvent.click(canvas.getByRole('button', { name: 'Voy' }))
    // El botón de la tarjeta dice lo mismo que el que la abrió.
    await expect(canvas.getByRole('button', { name: 'Ahora no' })).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: 'Voy' }))
    await waitFor(() => expect(args.acceptAndJoinAction).toHaveBeenCalled())
    await expect(args.joinAction).not.toHaveBeenCalled()
  },
}

export const BienvenidaAbierta: Story = {
  args: {
    signedIn: true,
    roster,
    openWelcome: true,
    welcome: { firstName: 'Martin', position: null, zone: null, needs: BOTH },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    // Vuelta del login: la tarjeta sale abierta y NO hay autoenvío.
    await expect(canvas.getByRole('button', { name: 'Voy' })).toBeInTheDocument()
    await expect(canvas.getByLabelText('Tu nombre')).toHaveValue('Martin')
    await expect(args.joinAction).not.toHaveBeenCalled()
    await expect(args.acceptAndJoinAction).not.toHaveBeenCalled()
  },
}

export const InvitadoSoloFaltaElPerfil: Story = {
  args: {
    signedIn: true,
    roster,
    welcome: { firstName: 'Martin', position: null, zone: null, needs: PROFILE_ONLY },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Voy' }))
    // Solo lo que falta: sin nombre ni reglas, y con salida.
    await expect(
      canvas.getByRole('heading', { name: 'Un dato más para sumarte' }),
    ).toBeInTheDocument()
    await expect(canvas.queryByLabelText('Tu nombre')).toBeNull()
    await expect(canvas.getByLabelText('Tu posición')).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: 'Ahora no' }))
    await expect(canvas.getByRole('button', { name: 'Voy' })).toBeInTheDocument()
    await expect(args.joinAction).not.toHaveBeenCalled()
  },
}

export const InvitadoPartidoCompleto: Story = {
  args: { signedIn: true, roster, match: match({ confirmedCount: 10 }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByText(
        'El partido está completo. Si te sumás, quedás en el banco y entrás si alguien se baja.',
      ),
    ).toBeInTheDocument()
    // Lleno: el botón dice "Voy al banco" (decisión 11) y vive en la barra fija de abajo.
    await expect(
      canvas.getByRole('button', { name: 'Voy al banco' }).closest('[data-fixed-cta]'),
    ).not.toBeNull()
    await expect(canvas.queryByRole('button', { name: 'Voy' })).toBeNull()
  },
}

export const ConfirmadoSeBaja: Story = {
  args: {
    signedIn: true,
    roster: [...roster, person({ participantId: 'me', shortName: 'Vos V.', isMe: true })],
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByText('Listo, estás adentro. Nos vemos en la cancha.'),
    ).toBeInTheDocument()
    // El efecto de bajarse se dice una vez, en el diálogo donde se decide.
    await expect(canvas.queryByText(/alguien del banco ocupa tu lugar/)).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'Me bajo' }))
    const dialog = await openDialog()
    await expect(args.leaveAction).not.toHaveBeenCalled()
    await userEvent.click(dialog.getByRole('button', { name: 'Sí, me bajo' }))
    await waitFor(() => expect(args.leaveAction).toHaveBeenCalledWith('m1'))
    await dialogGone()
  },
}

export const PedidoPendienteSinTextoDelBanco: Story = {
  args: {
    signedIn: true,
    roster: [
      ...roster,
      person({ participantId: 'me', shortName: 'Vos V.', isMe: true, status: 'requested' }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByText('Pedido enviado. Te avisamos por mail si te aceptan.'),
    ).toBeInTheDocument()
    // Puede cancelar el pedido, pero todavía no hay lugar que ocupe el banco.
    await expect(canvas.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument()
    await expect(canvas.queryByRole('button', { name: 'Me bajo' })).toBeNull()
    await expect(canvas.queryByText(/alguien del banco ocupa tu lugar/)).toBeNull()
  },
}

export const Organizador: Story = {
  args: {
    signedIn: true,
    justCreated: true,
    match: match({ isOrganizer: true }),
    roster: [
      person({
        participantId: 'org',
        shortName: 'Yo O.',
        isMe: true,
        position: 'midfielder',
        zone: 'Luján',
        gamesPlayed: 12,
        memberSince: new Date('2025-10-05T12:00:00Z'),
      }),
      person({
        participantId: 'b',
        shortName: 'Beto R.',
        status: 'bench',
        position: 'goalkeeper',
        zone: 'Pilar',
        gamesPlayed: 1,
        memberSince: new Date('2026-01-10T12:00:00Z'),
      }),
      person({
        participantId: 'c',
        shortName: 'Caro D.',
        status: 'requested',
        origin: 'board',
        position: 'any',
        zone: 'Moreno',
        gamesPlayed: 0,
        memberSince: new Date('2026-03-01T12:00:00Z'),
      }),
    ],
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Partido armado')).toBeInTheDocument()
    await expect(canvas.getByText(/^Pasale el link al grupo/)).toBeInTheDocument()
    // El único verde del organizador: un link, no un botón. El orden es fijo: los pedidos (lo que
    // espera respuesta), después compartir, después quiénes van.
    const avisar = canvas.getByRole('link', { name: 'Avisar al grupo' })
    await expect(avisar).toHaveAttribute('href', '#avisar-al-grupo')
    await expect(
      canvas.getByRole('heading', { name: 'Pedidos' }).compareDocumentPosition(avisar) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    await expect(
      avisar.compareDocumentPosition(canvas.getByRole('heading', { name: 'Quiénes van' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // "Cancelar el partido" queda abajo, después del plantel.
    await expect(
      canvas
        .getByRole('heading', { name: 'El banco' })
        .compareDocumentPosition(canvas.getByRole('button', { name: 'Cancelar el partido' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    await expect(canvas.queryByRole('button', { name: 'Voy' })).toBeNull()
    await expect(canvas.queryByRole('button', { name: 'Me bajo' })).toBeNull()
    // Confirmado en su propio partido, pero no "va": sin la línea del invitado.
    await expect(canvas.queryByText(/estás adentro/)).toBeNull()
    await expect(canvas.getByText('El banco')).toBeInTheDocument()
    await expect(canvas.getByText('Pedidos')).toBeInTheDocument()
    // La ficha es de los demás: la propia fila no la repite, y el estado lo dice el título.
    await expect(canvas.getByText(/En TurnoGol desde enero de 2026/)).toBeInTheDocument()
    await expect(canvas.getByText(/1 partido jugado/)).toBeInTheDocument()
    await expect(canvas.queryByText(/octubre de 2025/)).toBeNull()
    await expect(canvas.queryByText(/12 partidos jugados/)).toBeNull()
    await expect(canvas.queryByText('Confirmado')).toBeNull()
    await expect(canvas.queryByText('Pidió sumarse')).toBeNull()

    // Cancelar pide confirmación y recién ahí llama a la action.
    await userEvent.click(canvas.getByRole('button', { name: 'Cancelar el partido' }))
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('button', { name: 'Sí, cancelar' }))
    await waitFor(() => expect(args.cancelAction).toHaveBeenCalledWith('m1'))
    await dialogGone()
  },
}

export const OrganizadorLleno: Story = {
  args: {
    signedIn: true,
    match: match({ isOrganizer: true, confirmedCount: 10 }),
    shareHref: buildShareHref(
      { startsAt: match().startsAt, tenantName: 'El Galpón', capacity: 10, confirmedCount: 10 },
      '/rival/p/ABCDEFGHJK',
    ),
    roster: [person({ participantId: 'org', shortName: 'Yo O.', isMe: true })],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('¡Estamos los 10! Se juega.')).toBeInTheDocument()
    const href = canvas.getByRole('link', { name: 'Avisar al grupo' }).getAttribute('href') ?? ''
    await expect(decodeURIComponent(href)).toContain(
      '/?text=¡Estamos los 10! Se juega el sábado 21:00 en El Galpón.',
    )
  },
}

export const Completo: Story = {
  args: { match: match({ confirmedCount: 10 }) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('¡Estamos los 10! Se juega.')).toBeInTheDocument()
  },
}

export const Cancelado: Story = {
  args: { match: match({ status: 'canceled' }), signedIn: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Este partido se cayó.')).toBeInTheDocument()
    await expect(canvas.getByRole('link', { name: 'Armar otro partido' })).toHaveAttribute(
      'href',
      '/rival/nuevo',
    )
  },
}

/** Sin sesión, `/rival/nuevo` mandaría a `/ingresar` (que por email no crea cuenta): la salida es el tablón. */
export const CanceladoSinSesion: Story = {
  args: { match: match({ status: 'canceled' }), signedIn: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('link', { name: 'Armar otro partido' })).toBeNull()
    await expect(canvas.getByRole('link', { name: 'Ver partidos abiertos' })).toHaveAttribute(
      'href',
      '/rival',
    )
  },
}

export const Vencido: Story = {
  args: {
    match: match({ startsAt: new Date('2026-03-13T00:00:00Z'), isOrganizer: true }),
    signedIn: true,
    roster: [person({ participantId: 'org', shortName: 'Yo O.', isMe: true })],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Jugado')).toBeInTheDocument()
    // Un partido jugado no dice cuántos faltan.
    await expect(canvas.queryByText(/^Faltan/)).toBeNull()
    // Jugado, el cupo se cuenta en pasado.
    await expect(canvas.getByText('Fueron 7 de 10')).toBeInTheDocument()
    // Sin acciones: no se copia ni se cancela un partido que ya se jugó; se repite.
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(canvas.queryByRole('link', { name: 'Avisar al grupo' })).toBeNull()
    await expect(
      canvas.getByRole('link', { name: 'Armar el del jueves que viene' }),
    ).toHaveAttribute('href', '/rival/nuevo?desde=m1')
  },
}

const organizerRoster = [
  person({ participantId: 'org', shortName: 'Yo O.', isMe: true }),
  person({ participantId: 'b', shortName: 'Beto R.', status: 'bench' }),
  person({ participantId: 'c', shortName: 'Caro D.', status: 'requested', origin: 'board' }),
  person({
    participantId: 'r',
    shortName: 'Rival R.',
    status: 'requested',
    origin: 'board',
    role: 'rival_captain',
  }),
]

export const OrganizadorDecidePedidos: Story = {
  args: {
    signedIn: true,
    match: match({ isOrganizer: true }),
    roster: organizerRoster,
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    // Hay lugar: "Aceptar" sale en las dos filas (jugador y capitán rival).
    await expect(canvas.getAllByRole('button', { name: 'Aceptar' })).toHaveLength(2)
    await userEvent.click(canvas.getAllByRole('button', { name: 'Esta vez no' })[0]!)
    await waitFor(() => expect(args.decideAction).toHaveBeenCalledWith('c', 'decline'))
    // La fila queda deshabilitada hasta que termina la transición de vista de la lista.
    const accept = canvas.getAllByRole('button', { name: 'Aceptar' })[0]!
    await waitFor(() => expect(accept).toBeEnabled())
    await userEvent.click(accept)
    await waitFor(() => expect(args.decideAction).toHaveBeenCalledWith('c', 'accept'))
  },
}

// Aparte a propósito: a continuación de "Aceptar", con la lista todavía en su transición, el click de
// la hoja se perdía de a ratos (sin llegar a `removeAction`) y trababa el CI.
export const OrganizadorSacaDelBanco: Story = {
  args: {
    signedIn: true,
    match: match({ isOrganizer: true }),
    roster: organizerRoster,
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    // Sacar del banco pide confirmación.
    await userEvent.click(canvas.getByRole('button', { name: 'Sacar a Beto R.' }))
    const dialog = await openDialog()
    await expect(args.removeAction).not.toHaveBeenCalled()
    await userEvent.click(dialog.getByRole('button', { name: 'Sí, sacar' }))
    await waitFor(() => expect(args.removeAction).toHaveBeenCalledWith('b'))
    await dialogGone()
  },
}

export const OrganizadorLlenoNoAcepta: Story = {
  args: {
    signedIn: true,
    match: match({ isOrganizer: true, confirmedCount: 10 }),
    roster: organizerRoster,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // Lleno: el jugador que pidió ya no se puede aceptar; el capitán rival no cuenta para el cupo.
    await expect(canvas.getAllByRole('button', { name: 'Aceptar' })).toHaveLength(1)
    await expect(canvas.getAllByRole('button', { name: 'Esta vez no' })).toHaveLength(2)
  },
}

export const OrganizadorConCapitanConfirmado: Story = {
  args: {
    signedIn: true,
    match: match({ isOrganizer: true }),
    roster: [
      ...organizerRoster,
      person({ participantId: 'r2', shortName: 'Otro O.', role: 'rival_captain' }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // Ya hay capitán confirmado: el pedido del segundo no se acepta (pero sí el del jugador).
    await expect(canvas.getAllByRole('button', { name: 'Aceptar' })).toHaveLength(1)
  },
}

export const OrganizadorPublicaEnElTablon: Story = {
  args: {
    signedIn: true,
    // Cupo = formato: "Busco rival" está disponible.
    match: match({ isOrganizer: true, capacity: 5, confirmedCount: 5 }),
    roster: organizerRoster.slice(0, 1),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Publicar en RIVAL' }))
    // WhatsApp precargado, teclado numérico y la casilla de consentimiento sin tildar.
    const whatsapp = canvas.getByLabelText('Tu WhatsApp')
    await expect(whatsapp).toHaveValue('1123456789')
    await expect(whatsapp).toHaveAttribute('type', 'tel')
    await expect(whatsapp).toHaveAttribute('inputmode', 'tel')
    const consent = canvas.getByRole('checkbox', {
      name: 'Mi WhatsApp lo ve solo quien yo acepte en este partido',
    })
    await expect(consent).not.toBeChecked()
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Se busca arquero' }))
    await userEvent.click(consent)
    await userEvent.click(canvas.getByRole('button', { name: 'Publicar' }))
    await waitFor(() => expect(args.publishAction).toHaveBeenCalled())
    const fd = args.publishAction.mock.calls[0]![1]
    await expect(fd.get('matchId')).toBe('m1')
    await expect(fd.get('seeking')).toBe('players')
    await expect(fd.get('seekingPosition')).toBe('goalkeeper')
    await expect(fd.get('whatsappConsent')).toBe('on')
    // "Busco rival" no lleva posición.
    await userEvent.click(canvas.getByRole('radio', { name: 'Busco rival' }))
    await expect(canvas.queryByRole('checkbox', { name: 'Se busca arquero' })).toBeNull()
  },
}

const recienArmado = (
  seeking: RivalPublicMatch['seeking'],
  title: string,
  line: string,
  boardLine: string,
): Story => ({
  args: {
    signedIn: true,
    justCreated: true,
    match: match({ isOrganizer: true, capacity: 5, confirmedCount: 3, seeking }),
    roster: organizerRoster.slice(0, 1),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText(title)).toBeInTheDocument()
    await expect(canvas.getByText(line)).toBeInTheDocument()
    // El verde es siempre "Avisar al grupo"; copiar y la publicación van debajo.
    await expect(canvas.getByRole('link', { name: 'Avisar al grupo' }).className).toMatch(GREEN)
    await expect(canvas.getByRole('button', { name: 'Copiar link' })).toBeInTheDocument()
    await expect(canvas.getByText('Publicado en RIVAL')).toBeInTheDocument()
    await expect(canvas.getByText(boardLine)).toBeInTheDocument()
    await expect(canvas.getByRole('button', { name: 'Cancelar el partido' })).toBeInTheDocument()
  },
})

export const RecienArmadoBuscaJugadores: Story = recienArmado(
  'players',
  'Partido armado',
  'Ya está publicado en RIVAL. Pasale el link al grupo y los que vengan con vos confirman con un toque.',
  'Sale como "Faltan 2". Te avisamos por mail cuando te llegue un pedido.',
)

export const RecienArmadoBuscaRival: Story = recienArmado(
  'rival',
  'Partido armado',
  'Ya está publicado en RIVAL. Mientras tanto, pasale el link a tu equipo.',
  'Sale como "Buscan rival". Te avisamos por mail cuando te llegue un pedido.',
)

export const RecienArmadoSoloElGrupo: Story = {
  args: {
    signedIn: true,
    justCreated: true,
    match: match({ isOrganizer: true, capacity: 5, confirmedCount: 5 }),
    roster: organizerRoster.slice(0, 1),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Partido armado')).toBeInTheDocument()
    await expect(
      canvas.getByText('Pasale el link al grupo. Cada uno confirma con un toque.'),
    ).toBeInTheDocument()
    await expect(canvas.getByRole('link', { name: 'Avisar al grupo' }).className).toMatch(GREEN)
    // Publicar ya no es verde: el verde es uno solo.
    await expect(canvas.getByRole('button', { name: 'Publicar en RIVAL' }).className).not.toMatch(
      GREEN,
    )
  },
}

export const OrganizadorSinBuscarRivalPorCupo: Story = {
  args: {
    signedIn: true,
    // F5 con cupo 10: "Buscan rival" exige cupo = formato y la capacidad no se edita.
    match: match({ isOrganizer: true }),
    roster: organizerRoster.slice(0, 1),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Publicar en RIVAL' }))
    // Una sola opción: no se pregunta qué busca.
    await expect(canvas.queryByRole('radio', { name: 'Me faltan jugadores' })).toBeNull()
    await expect(canvas.queryByRole('radio', { name: 'Busco rival' })).toBeNull()
  },
}

export const OrganizadorSinBuscarRivalConCapitan: Story = {
  args: {
    signedIn: true,
    match: match({ isOrganizer: true, capacity: 5, confirmedCount: 5 }),
    roster: [
      ...organizerRoster.slice(0, 1),
      person({ participantId: 'r1', shortName: 'Rival R.', role: 'rival_captain' }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Publicar en RIVAL' }))
    // Una sola opción: no se pregunta qué busca.
    await expect(canvas.queryByRole('radio', { name: 'Me faltan jugadores' })).toBeNull()
    await expect(canvas.queryByRole('radio', { name: 'Busco rival' })).toBeNull()
  },
}

export const PublicarConErrores: Story = {
  args: {
    signedIn: true,
    match: match({ isOrganizer: true }),
    roster: organizerRoster.slice(0, 1),
    whatsappPrefill: null,
    publishAction: fn(async (_prev: RivalFormResult, _fd: FormData): Promise<RivalFormResult> => ({
      success: false,
      error: 'Revisá el WhatsApp: tiene que ser de Argentina, con código de área y sin 0 ni 15.',
      field: 'whatsapp',
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Publicar en RIVAL' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Publicar' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Revisá el WhatsApp')
    await expect(canvas.getByLabelText('Tu WhatsApp')).toHaveAttribute('aria-invalid', 'true')
  },
}

export const OrganizadorEnElTablon: Story = {
  args: {
    signedIn: true,
    match: match({ isOrganizer: true, seeking: 'players', seekingPosition: 'goalkeeper' }),
    roster: organizerRoster.slice(0, 1),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Publicado en RIVAL')).toBeInTheDocument()
    await expect(canvas.getByText(/^Sale como "Se busca arquero"\./)).toBeInTheDocument()
    await expect(canvas.queryByRole('button', { name: 'Publicar en RIVAL' })).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'Dejar de publicar' }))
    await waitFor(() => expect(args.unpublishAction).toHaveBeenCalledWith('m1'))
  },
}

/** Como la page: al publicar con éxito, vuelve a leer el partido y llega con `seeking`. */
function RefreshOnPublish(props: ComponentProps<typeof MatchView>) {
  const [published, setPublished] = useState(false)
  return (
    <MatchView
      {...props}
      match={
        published ? { ...props.match, seeking: 'players', seekingPosition: null } : props.match
      }
      publishAction={async (prev, fd) => {
        const res = await props.publishAction(prev, fd)
        if (res.success) setPublished(true)
        return res
      }}
    />
  )
}

export const PublicarConExitoVuelveElVerde: Story = {
  args: {
    signedIn: true,
    match: match({ isOrganizer: true }),
    roster: organizerRoster.slice(0, 1),
  },
  render: (args) => <RefreshOnPublish {...args} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Publicar en RIVAL' }))
    // Con el form abierto, "Avisar al grupo" baja a secundaria.
    await expect(canvas.getByRole('link', { name: 'Avisar al grupo' })).toHaveClass('glass')
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Se busca arquero' }))
    await userEvent.click(
      canvas.getByRole('checkbox', {
        name: 'Mi WhatsApp lo ve solo quien yo acepte en este partido',
      }),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Publicar' }))
    await waitFor(() => expect(args.publishAction).toHaveBeenCalled())
    const publicado = await canvas.findByText('Publicado en RIVAL')
    // El form se fue sin pasar por "Ahora no": vuelve el único verde y el foco queda en la card.
    await expect(canvas.getByRole('link', { name: 'Avisar al grupo' })).not.toHaveClass('glass')
    await waitFor(() => expect(publicado.closest('[tabindex="-1"]')).toHaveFocus())
  },
}

export const InvitadoDenunciaElPartido: Story = {
  args: { signedIn: true, roster },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    // Una sola entrada al pie: ninguna fila del plantel lleva su "Denunciar".
    await expect(canvas.getAllByRole('button', { name: /Denunciar/ })).toHaveLength(1)
    await userEvent.click(canvas.getByRole('button', { name: 'Denunciar' }))
    const dialog = await openDialog()
    // Primero qué se denuncia (el partido o alguien del plantel); sin elegir no se envía.
    await userEvent.click(dialog.getByRole('button', { name: 'Enviar denuncia' }))
    await expect(await dialog.findByRole('alert')).toHaveTextContent('Elegí qué querés denunciar')
    await userEvent.click(dialog.getByRole('radio', { name: 'El partido' }))
    // Los 4 motivos cerrados, y sin motivo no se envía.
    await expect(dialog.getByRole('radio', { name: 'El partido no existe' })).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Enviar denuncia' }))
    await expect(await dialog.findByRole('alert')).toHaveTextContent('Elegí el motivo')
    await expect(args.reportMatchAction).not.toHaveBeenCalled()
    await userEvent.click(dialog.getByRole('radio', { name: 'Es spam o publicidad' }))
    await userEvent.click(dialog.getByRole('button', { name: 'Enviar denuncia' }))
    await waitFor(() => expect(args.reportMatchAction).toHaveBeenCalledWith('m1', 'spam'))
    await expect(await canvas.findByText('Gracias. Lo vamos a revisar.')).toBeInTheDocument()
    await dialogGone()
  },
}

export const InvitadoDenunciaAUnaPersona: Story = {
  args: { signedIn: true, roster },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Denunciar' }))
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('radio', { name: 'Ana P.' }))
    // "El partido no existe" no aplica a una persona.
    await expect(dialog.queryByRole('radio', { name: 'El partido no existe' })).toBeNull()
    await userEvent.click(dialog.getByRole('radio', { name: 'Nombre o foto ofensivos' }))
    await userEvent.click(dialog.getByRole('button', { name: 'Enviar denuncia' }))
    await waitFor(() =>
      expect(args.reportPlayerAction).toHaveBeenCalledWith('m1', 'pl-a', 'offensive'),
    )
    await dialogGone()
  },
}

export const SinSesionNoDenuncia: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button', { name: /Denunciar/ })).toBeNull()
  },
}
