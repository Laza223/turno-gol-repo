// Errores de dominio de RIVAL. Mensajes en inglés: la traducción a es-AR vive en
// la Server Action (patrón tournament.errors.ts). Ningún error de la base llega
// crudo a quien llama: `mapRivalDbError` los convierte acá.
import {
  isConcurrencyConflict,
  isInsufficientPrivilege,
  isLockTimeout,
  isUniqueViolation,
  rivalErrorCode,
} from '@/shared/db/pg-errors'

/** Los `RAISE EXCEPTION` de las migraciones 099 y 130 (el código es el MESSAGE, SQLSTATE P0001). */
const DB_ERROR_CODES = [
  'rival_not_found',
  'rival_no_session',
  'rival_expired',
  'rival_canceled',
  'rival_full',
  'rival_banned',
  'rival_limit_active',
  'rival_limit_requests',
  'rival_forbidden_transition',
  'rival_immutable',
  'rival_not_on_board',
  'rival_hidden',
  'rival_booking_mismatch',
  'rival_court_required',
  'rival_contact_required',
  'rival_invalid_report',
  'rival_captain_taken',
  // RIVAL Fase 1 (migr. 130, funciones rival_md_*). `rival_welcome_required` y
  // `rival_tenant_unavailable` también salen de la base desde la 130 (antes solo
  // los lanzaba el service): si quedaran como códigos de service, `mapRivalDbError`
  // los trataría como una caída de infraestructura.
  'rival_welcome_required',
  'rival_tenant_unavailable',
  'rival_gk_full',
  'rival_booking_lost',
  'rival_booking_has_match',
  'rival_fijo_forbidden',
  'rival_guest_host_required',
  'rival_guest_limit',
  // Migr. 148: la lista pegada no entra en los lugares libres.
  'rival_list_full',
  'rival_guest_taken',
  'rival_already_in',
  'rival_invalid_input',
  'rival_conflict',
  // RIVAL Fase 1, Sprint 2 (migr. 131): tope diario de búsquedas por nombre.
  'rival_link_limit',
  // RIVAL Fase 1, Sprint 2 (migr. 133): guardar equipos con menos de 4 titulares.
  'rival_teams_too_few',
  // RIVAL Fase 1, Sprint 2 (migr. 134): post-partido fuera de la ventana, goles de más y Figura
  // que no jugó.
  'rival_result_early',
  'rival_result_closed',
  'rival_goals_over',
  'rival_figura_invalid',
  // RIVAL Fase 1, Sprint 3 (migr. 139): Mi Club.
  'rival_club_name_taken',
  'rival_club_already',
  'rival_club_wait',
  'rival_club_full',
  'rival_club_number_taken',
  'rival_club_link_invalid',
  'rival_club_too_soon',
  'rival_club_too_few',
  // RIVAL Fase 1, Sprint 3 (migr. 140): partido de club y resultado oficial.
  'rival_club_only',
  'rival_club_match_ineligible',
  'rival_club_match_taken',
  'rival_club_match_full',
  'rival_club_result_unlinked',
  'rival_club_result_players',
  'rival_club_result_waiting',
  'rival_club_result_same',
  // RIVAL Fase 1, Sprint 3 (migr. 142): "Se busca".
  'rival_search_unlinked',
  'rival_search_nothing',
  'rival_search_hidden',
  'rival_search_closed',
  'rival_search_own',
  'rival_search_limit',
  'rival_search_applicant_unavailable',
  // RIVAL Fase 1, Sprint 4 (migr. 145): topes de las denuncias a personas y nombres.
  'rival_person_reported',
  'rival_report_limit',
] as const

/** Códigos que NO salen de un `RAISE` de la base: infraestructura, índices únicos y chequeos del service. */
const SERVICE_ERROR_CODES = [
  // El apodo no pasó `isAllowedNickname` (insultos o datos de contacto).
  'rival_nickname_rejected',
  // La RLS rechazó la escritura (42501): el jugador tocó algo que no es suyo.
  'rival_forbidden',
  // Deadlock (40P01), fallo de serialización (40001) o lock_timeout (55P03): la
  // UI dice "probá de nuevo". Sin reintento acá: la transacción ya está abortada.
  'rival_try_again',
  // Índices únicos de la 099 (23505).
  'rival_already_participant',
  'rival_already_reported',
  // Chequeos del service (no salen de la base).
  // Para sumarse o pedir sumarse hacen falta posición y zona (armar un partido no las pide).
  'rival_profile_required',
  // Armar, sumarse o pedir sumarse muestran el nombre a otros: sin apellido no se puede.
  'rival_name_required',
  // "Buscan rival" exige cupo = formato; la capacidad no se edita, así que no se puede publicar así después.
  'rival_capacity_mismatch',
] as const

/** Todos los códigos que puede llevar un `RivalError` (la UI tiene que tener copy para cada uno). */
export const RIVAL_ERROR_CODES = [...DB_ERROR_CODES, ...SERVICE_ERROR_CODES] as const

export type RivalErrorCode = (typeof RIVAL_ERROR_CODES)[number]

export class RivalError extends Error {
  constructor(public readonly code: RivalErrorCode) {
    super(code)
    this.name = 'RivalError'
  }
}

function isDbErrorCode(code: string): code is (typeof DB_ERROR_CODES)[number] {
  return (DB_ERROR_CODES as readonly string[]).includes(code)
}

/**
 * Error de la base → error de dominio, o `null` si no es uno de RIVAL (una caída
 * de conexión, por ejemplo: eso es un fallo de infraestructura y el caller lo
 * deja subir tal cual para que llegue a Sentry).
 *
 * Cubre los `rival_*` de los triggers/funciones, el índice único del capitán
 * rival (la carrera de dos "aceptar" simultáneos: gana uno y el otro choca
 * con el índice antes que con el chequeo del trigger), el UNIQUE del plantel
 * y de las denuncias, y el 42501 de la RLS.
 */
export function mapRivalDbError(err: unknown): RivalError | null {
  const code = rivalErrorCode(err)
  if (code !== null) return isDbErrorCode(code) ? new RivalError(code) : null
  if (isUniqueViolation(err, 'uq_rival_participants_captain')) {
    return new RivalError('rival_captain_taken')
  }
  if (isUniqueViolation(err, 'uq_rival_participants_match_player')) {
    return new RivalError('rival_already_participant')
  }
  if (isUniqueViolation(err, 'uq_rival_reports_match_reporter_reported')) {
    return new RivalError('rival_already_reported')
  }
  if (isInsufficientPrivilege(err)) return new RivalError('rival_forbidden')
  if (isConcurrencyConflict(err) || isLockTimeout(err)) return new RivalError('rival_try_again')
  return null
}
