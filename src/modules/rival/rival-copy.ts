// Mapa código de dominio → texto para el jugador (es-AR, voz de empresa). Tiene que
// cubrir TODOS los `RivalErrorCode`: el `Record` lo exige en compilación y
// `tests/unit/rival-error-copy.test.ts` lo recorre. Los bans no dicen el motivo (spec §8).
import { RivalError, type RivalErrorCode } from './rival.errors'
import { COURT_REQUIRED_MESSAGE } from './rival.schema'

const FALLBACK = 'Algo falló de nuestro lado. Probá de nuevo en unos segundos.'

const COPY: Record<RivalErrorCode, string> = {
  rival_not_found: 'No encontramos ese partido. Revisá el link con quien te lo pasó.',
  rival_no_session: 'Ingresá a tu cuenta para seguir.',
  rival_expired: 'Este partido ya empezó, así que no admite cambios.',
  rival_canceled: 'Este partido se cayó.',
  rival_full: 'No queda lugar: el partido ya está completo.',
  rival_banned: 'No podés sumarte a partidos en este complejo.',
  rival_limit_active:
    'Ya tenés 3 partidos armados. Cancelá uno o esperá a que se juegue para armar otro.',
  rival_limit_requests:
    'Ya tenés 5 pedidos pendientes. Esperá a que te respondan o bajate de alguno.',
  rival_forbidden_transition:
    'Eso ya no se puede hacer: el partido cambió. Actualizá la página y mirá cómo quedó.',
  rival_immutable: 'Un partido no se edita: cancelalo y armá otro.',
  rival_not_on_board:
    'Este partido ya no está publicado. Volvé a RIVAL para ver los partidos abiertos.',
  rival_hidden: 'Este partido no está disponible.',
  rival_booking_mismatch:
    'La reserva no coincide con el complejo o el horario. Revisá los datos o confirmá que ya tenés la cancha.',
  rival_court_required: COURT_REQUIRED_MESSAGE,
  rival_contact_required: 'Ingresá tu WhatsApp para publicar el partido en RIVAL.',
  rival_invalid_report: 'No pudimos registrar esa denuncia. Probá de nuevo.',
  rival_captain_taken: 'Ya hay un equipo rival confirmado para este partido.',
  rival_forbidden: 'No podés hacer eso en este partido.',
  rival_try_again: 'Justo hubo varios cambios al mismo tiempo. Probá de nuevo.',
  rival_already_participant: 'Ya estás en este partido.',
  rival_already_reported: 'Ya enviaste esta denuncia.',
  rival_tenant_unavailable: 'Ese complejo no está disponible para armar partidos. Elegí otro.',
  rival_welcome_required: 'Antes de seguir, aceptá las reglas de RIVAL.',
  rival_profile_required: 'Antes de sumarte, contanos tu posición y tu zona.',
  rival_name_required: 'Antes de seguir, completá tu nombre y apellido.',
  rival_capacity_mismatch: 'Para buscar rival, tu equipo tiene que ser del tamaño del formato.',
  // RIVAL Fase 1 (La cancha).
  rival_gk_full: 'Ya hay dos arqueros. Si querés, anotate de jugador.',
  rival_booking_lost:
    'El complejo canceló el turno de este partido, así que no se puede anotar nadie más.',
  rival_booking_has_match: 'Ese turno ya tiene un partido armado. Abrilo desde tu reserva.',
  rival_fijo_forbidden: 'Ese Fijo no es tuyo. Elegí uno de los tuyos o armá un partido suelto.',
  rival_guest_host_required: 'Para anotar a alguien, primero anotate vos.',
  rival_guest_limit: 'Ya anotaste a 3 personas en este partido.',
  rival_list_full: 'Son más de los que entran en la cancha. Sacá a alguno de la lista.',
  rival_guest_taken: 'Otra persona ya reclamó ese lugar.',
  rival_already_in: 'Ya estás anotado en este partido.',
  rival_nickname_rejected: 'Ese apodo no se puede usar. Probá con otro.',
  rival_invalid_input: 'Revisá los datos del partido y probá de nuevo.',
  rival_conflict: 'Justo hubo varios cambios al mismo tiempo. Probá de nuevo.',
  rival_link_limit:
    'Ya buscaste muchas veces hoy. Mañana podés vincular el turno desde el partido.',
  rival_teams_too_few: 'Para armar equipos hacen falta al menos 4 titulares.',
  // Post-partido.
  rival_result_early: 'El resultado se carga cuando termina el partido.',
  rival_result_closed: 'Ya no se puede cargar ni corregir el resultado de este partido.',
  rival_goals_over: 'Hay más goles que en el marcador. Revisá los goles de cada equipo.',
  rival_figura_invalid: 'La Figura tiene que ser alguien que jugó.',
  // Mi Club.
  rival_club_name_taken: 'Ese nombre ya lo tiene otro club. Probá con otro.',
  rival_club_already: 'Ya estás en un club. Se juega en uno solo a la vez.',
  rival_club_wait:
    'Todavía estás en la espera por haberte ido de un club. Mirá la fecha en Mi Club.',
  rival_club_full: 'El plantel ya tiene 25 jugadores, el máximo de un club.',
  rival_club_number_taken: 'Ese número ya lo tiene alguien del club. Elegí otro.',
  rival_club_link_invalid: 'Este link ya no anda. Pedile el de ahora al capitán.',
  rival_club_too_soon: 'Todavía no se puede cambiar. La fecha está en Ajustes del club.',
  rival_club_too_few: 'Para tener subcapitán, el club necesita 6 jugadores o más.',
  // Partido de club.
  rival_club_only: 'Esto no se puede hacer en un partido de club.',
  rival_club_match_ineligible:
    'Esto lo hace el capitán o el subcapitán de un club oficial con 5 jugadores o más.',
  rival_club_match_taken: 'Este partido ya tiene rival.',
  rival_club_match_full: 'Tu club ya completó sus lugares en este partido.',
  rival_club_result_unlinked:
    'Para que el resultado sea oficial, el partido tiene que tener el turno vinculado.',
  rival_club_result_players:
    'Para que el resultado sea oficial, cada club tiene que tener anotados a los jugadores que faltan.',
  rival_club_result_waiting: 'Ya lo cargó tu club. Ahora lo confirma el otro club.',
  rival_club_result_same: 'Es el mismo marcador que cargaron: tocá "Sí, confirmar".',
  // "Se busca".
  rival_search_unlinked: 'Para publicar un aviso, el partido tiene que tener el turno reservado.',
  rival_search_nothing: 'Eso ya no falta. Actualizá la página y mirá cómo quedó.',
  rival_search_hidden:
    'El aviso de este partido se ocultó por denuncias, así que no se puede publicar otro.',
  rival_search_closed: 'Ese lugar ya no está.',
  rival_search_own: 'Este aviso es de tu partido.',
  rival_search_limit:
    'Ya tenés 5 postulaciones esperando respuesta. Retirá una o esperá a que te contesten.',
  rival_search_applicant_unavailable:
    'Esa persona ya no puede entrar a este partido. Descartala y elegí otra.',
  // Denuncias.
  rival_person_reported: 'Ya mandaste una denuncia sobre esto en los últimos 30 días.',
  rival_report_limit: 'Ya mandaste 5 denuncias hoy. Probá de nuevo mañana.',
}

/** Textos que las actions y las vistas repiten: un solo lugar. */
export const RIVAL_NO_SESSION_MESSAGE = COPY.rival_no_session
export const RIVAL_DISABLED_MESSAGE = 'RIVAL todavía no está disponible.'
export const RIVAL_RATE_LIMITED_MESSAGE =
  'Hiciste muchos cambios seguidos. Esperá unos segundos y probá de nuevo.'
/** Cuando la action ni siquiera responde (sin conexión): lo muestran las vistas del cliente. */
export const RIVAL_OFFLINE_MESSAGE = 'Sin conexión. Fijate si tenés señal o WiFi y probá de nuevo.'

/** Con el partido lleno entra al banco: la etiqueta no promete un lugar. */
export const voyLabel = (full: boolean) => (full ? 'Voy al banco' : 'Voy')

/** Texto para mostrar. Un error que no es de RIVAL cae en el genérico (el caller lo reporta a Sentry). */
export function rivalErrorMessage(err: unknown): string {
  return err instanceof RivalError ? COPY[err.code] : FALLBACK
}
