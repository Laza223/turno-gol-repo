// RIVAL Fase 1 (La cancha): formas que devuelve `matchday.service.ts`. Los nombres de columna de
// las funciones `rival_md_*` (migr. 130) se traducen acá a camelCase.
import type { OpeningHours } from '@/modules/tenants/tenant.types'
import type { GuestRelation, MatchdayRole } from './matchday.schema'

/** verified = reserva viva; unlinked = armado sin reserva; lost = el complejo la canceló o borró. */
export type MatchdayBookingState = 'verified' | 'unlinked' | 'lost'

/** Lo que ve cualquiera con el link. Sin sesión no trae personas; con sesión, mi lugar. */
export type MatchdayPublic = {
  id: string
  code: string
  tenantName: string
  tenantSlug: string
  tenantCity: string | null
  /** Solo con turno verificado. */
  courtName: string | null
  /** Hora vigente: la de la reserva si está viva. */
  startsAt: Date
  format: number
  maxStarters: number
  startersCount: number
  goalkeepersCount: number
  benchCount: number
  status: 'open' | 'canceled'
  bookingState: MatchdayBookingState
  kind: 'casual' | 'fijo' | 'club'
  fijoName: string | null
  /** Mi lugar: `null` si no estoy anotado o no hay sesión. */
  myStatus: 'starter' | 'bench' | null
  myRole: MatchdayRole | null
  /** El creador o el admin del Fijo. */
  canManage: boolean
  /**
   * Desde cuándo se carga el resultado: el fin del turno vigente, o la hora + 60 min sin turno
   * (`rival_md_result_from`, migr. 143). Solo con sesión; sin el dato vale `resultOpensAt`.
   */
  resultFrom?: Date | null
  /** Rotan el arco (migr. 149): no hay arqueros, todos van de jugador. */
  rotatingGoal?: boolean
}

/** Una ficha del plantel (solo con sesión). Nunca trae el id de la persona. */
export type MatchdayRosterEntry = {
  entryId: string
  origin: 'self' | 'guest'
  role: MatchdayRole
  status: 'starter' | 'bench'
  /** 1, 2, 3… en el banco; `null` si es titular. */
  benchPosition: number | null
  displayName: string
  avatarUrl: string | null
  /** "Familiar de Nico": vínculo del invitado y apodo de quien lo anotó. */
  guestRelation: GuestRelation | null
  hostName: string | null
  isMe: boolean
  /** Lo anoté yo. */
  isMyGuest: boolean
  /** Era invitado y alguien reclamó el lugar con su cuenta. */
  claimed: boolean
  /** Lo que la base deja hacer a quien mira (anfitrión o quien gestiona; reclamar si no estoy). */
  canRemove: boolean
  canRevert: boolean
  canClaim: boolean
}

/** Un Fijo del que soy miembro activo (`rival_fijos_mine()`). */
export type MyFijo = {
  id: string
  tenantId: string
  tenantName: string
  name: string
  /** ISO: 1 = lunes … 7 = domingo. */
  weekday: number
  /** "21:00". */
  localTime: string
  role: 'member' | 'admin'
  /** La última fecha se jugó rotando el arco (migr. 149): así abre la próxima. */
  rotatesGoal?: boolean
}

/** Una reserva propia, confirmada y futura, con lo que muestra la píldora de Armar. */
export type ArmarBooking = {
  id: string
  tenantId: string
  tenantName: string
  courtName: string
  format: number
  startsAt: Date
}

/** Un complejo donde se puede armar sin turno. */
type ArmarTenant = {
  id: string
  name: string
  city: string
  openingHours: OpeningHours
  closedDates: string[]
  closesNextDay: boolean
}

/** Lo que la pantalla Armar necesita para dibujarse. */
export type ArmarOptions = {
  /** Está en la lista: arma suelto, Fijo nuevo o cualquiera de sus Fijos. */
  canCreateAny: boolean
  fijos: MyFijo[]
  /** La reserva de `?reserva=`, si es propia, confirmada y futura. */
  booking: ArmarBooking | null
  tenants: ArmarTenant[]
  /** El complejo donde reservó por última vez, si se puede elegir: viene puesto. */
  lastTenantId?: string | null
  nicknameDefault: string
}

/** Resultado de "Me bajo": los apodos de los que subieron del banco y cómo quedó el cupo. */
export type LeaveResult = {
  promoted: string[]
  startersCount: number
  maxStarters: number
}

/** Resultado de "Voy". */
export type JoinResult = {
  status: 'starter' | 'bench'
  /** Mi toque completó el cupo: la vista prende los reflectores. */
  completedQuota: boolean
  /** Primer "Voy" de una cuenta a la que nunca se le preguntó: la vista abre el cuestionario. */
  askProfile: boolean
}

/** Resultado de anotar a un invitado. */
export type AddGuestResult = { status: 'starter' | 'bench' }

/** Resultado de sacar a un invitado o revertir un reclamo: quién subió del banco. */
export type GuestRemovalResult = { promoted: string[] }

/** De dónde salió el turno vinculado: reserva propia, grilla por nombre o cadena del Fijo. */
export type MatchdayLinkSource = 'own' | 'grid' | 'fijo'

/** Un turno de la grilla que coincide: solo cancha y formato, nunca el nombre anotado. */
export type GridOption = {
  courtId: string
  courtName: string
  format: number
  source: MatchdayLinkSource
}

/**
 * Buscar o vincular el turno de la grilla. `choose` = estos turnos coinciden (uno solo: "Encontramos
 * tu turno"; varios: elegir cancha); `linked` = quedó vinculado; `not_found` = ninguno (o ya tiene
 * partido: la base no lo distingue). `byName` = se puede ofrecer el campo de nombre.
 */
export type GridResult = {
  outcome: 'linked' | 'choose' | 'not_found'
  options: GridOption[]
  byName: boolean
}

/** Qué puede hacer quien mira La cancha con el turno (`rival_md_link_info`). */
export type MatchdayLinkInfo = {
  source: MatchdayLinkSource | null
  canLink: boolean
  canUnlink: boolean
  byName: boolean
}

/**
 * Lo que la reserva confirmada muestra de RIVAL Fase 1 (el puente). `none` = la reserva no tiene
 * partido y quien la mira puede armarlo; `matchday` = tiene uno del modelo nuevo; `v1` = tiene uno
 * de v1 (se linkea a ese).
 */
export type BookingBridge =
  | { kind: 'none' }
  | { kind: 'matchday'; match: MatchdayPublic }
  | { kind: 'v1'; code: string }

/** Equipo de un titular: sin pechera (`white`) o con pechera (`bib`). */
export type TeamSide = 'white' | 'bib'

/**
 * Los equipos guardados de un partido (`rival_md_teams`): el equipo de cada lugar y si se editaron a
 * mano. `null` = todavía no se armaron.
 */
export type MatchdayTeams = { manual: boolean; byEntry: Record<string, TeamSide> }

/**
 * Lo que recibe el editor de Armar equipos: los dos equipos (ids de lugares) y los titulares tal
 * como están ahora, para dibujarlos. Nunca pesos ni puntajes.
 */
export type TeamsDraft = { white: string[]; bib: string[]; starters: MatchdayRosterEntry[] }

/** Guardar equipos: `stale` = cambió la lista; trae los equipos acomodados a los titulares de ahora. */
export type SaveTeamsResult = { outcome: 'saved' } | { outcome: 'stale'; draft: TeamsDraft }

/**
 * El post-partido guardado (`rival_md_result`, solo con sesión). `split = false` = "Guardar solo
 * el marcador": sin equipos ni goles; `white` trae a todos los que jugaron. Los en contra son un
 * número por lado, sin persona. `goals` = goles por lugar (solo los que hicieron alguno).
 */
export type MatchdayResult = {
  whiteScore: number
  bibScore: number
  split: boolean
  ownGoalsWhite: number
  ownGoalsBib: number
  figuraEntryId: string | null
  /** Turno reservado en la grilla: "Cargado por el equipo"; si no, "Sin cancha verificada". */
  verified: boolean
  firstSavedAt: Date
  /** Quien mira lo puede corregir ahora (gestiona, y dentro de las 24 h y los 7 días). */
  correctable: boolean
  white: string[]
  bib: string[]
  goals: Record<string, number>
}

/** Lo que manda el editor del post-partido (ids de lugares). */
export type ResultInput = {
  whiteScore: number
  bibScore: number
  split: boolean
  white: string[]
  bib: string[]
  /** "Ajustar quiénes vinieron": se borra su lugar. */
  removed: string[]
  goals: Array<{ entryId: string; count: number }>
  ownGoalsWhite: number
  ownGoalsBib: number
  figuraEntryId: string | null
}

/** Guardar el resultado: `stale` = cambió el plantel; trae los titulares de ahora. */
export type SaveResultOutcome =
  | { outcome: 'saved' }
  | { outcome: 'stale'; starters: MatchdayRosterEntry[] }
