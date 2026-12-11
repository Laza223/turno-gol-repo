// RIVAL Fase 1 (La cancha): formas que devuelve `matchday.service.ts`. Los nombres de columna de
// las funciones `rival_md_*` (migr. 130) se traducen acá a camelCase.
import type { OpeningHours } from '@/modules/tenants/tenant.types'
import type { MatchdayRole } from './matchday.schema'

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
  kind: 'casual' | 'fijo'
  fijoName: string | null
  /** Mi lugar: `null` si no estoy anotado o no hay sesión. */
  myStatus: 'starter' | 'bench' | null
  myRole: MatchdayRole | null
  /** El creador o el admin del Fijo. */
  canManage: boolean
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
  guestRelation: 'friend' | 'family' | 'teammate' | 'guest' | null
  hostName: string | null
  isMe: boolean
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
export type ArmarTenant = {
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
}
