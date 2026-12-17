/**
 * Reglas del seguimiento de la prueba de 30 días
 * (docs/decisions/2026-12-09-seguimiento-de-la-prueba-y-asistente.md).
 *
 * Función pura: recibe lo que el complejo hizo y la hora, y devuelve qué
 * mensaje le toca hoy, o `null`. Sin base ni reloj adentro, para poder
 * testearla con fecha fija. El worker `trial-followup` junta las señales y
 * encola lo que esta función decide.
 *
 * Los otros cuatro pasos de la prueba (bienvenida, alta a medias, fin de
 * prueba y prueba vencida) ya tienen su mail y su worker: no pasan por acá.
 */

/** Clave del flag en `feature_flags`; la fila global se siembra en `false` (migr. 129). */
export const TRIAL_FOLLOWUP_FLAG = 'trial_followup'

const FOLLOWUP_STEPS = ['share_link', 'first_booking', 'week_one'] as const
export type FollowupStep = (typeof FOLLOWUP_STEPS)[number]

/** `notifications.event_key` de un paso. Es la marca que impide mandarlo dos veces. */
export function followupEventKey(step: FollowupStep): string {
  return `trial:${step}`
}

/** Inversa de `followupEventKey`: una clave que no es de un paso conocido da `null`. */
export function followupStepFromEventKey(eventKey: string): FollowupStep | null {
  return FOLLOWUP_STEPS.find((step) => followupEventKey(step) === eventKey) ?? null
}

export type FollowupSignals = {
  status: string
  trialStartedAt: Date
  trialEndsAt: Date | null
  hasCourts: boolean
  hasSchedule: boolean
  publicLinkShared: boolean
  /** Reservas hechas por un jugador desde el link, sin contar las que no se llegaron a pagar. */
  onlineBookings: number
  /** Turnos cargados por el complejo, sin los cancelados. */
  staffBookings: number
  sentSteps: ReadonlySet<FollowupStep>
  /** Último mensaje de seguimiento encolado para este complejo. */
  lastSentAt: Date | null
}

export type FollowupDecision =
  | { step: 'share_link' }
  | { step: 'first_booking' }
  | { step: 'week_one'; variant: 'active' | 'idle' }

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** El link se sugiere entre el día 3 y el 6: antes es pronto y el 7 ya sale el balance. */
const SHARE_LINK_FROM_DAY = 3
/** El balance de la primera semana sale del día 7 al 13. Pasado eso ya no es "tu primera semana". */
const WEEK_ONE_FROM_DAY = 7
const WEEK_ONE_UNTIL_DAY = 13
/**
 * Desde acá manda el aviso de fin de prueba (`TRIAL_ENDING_WARNING_DAYS`): los
 * consejos se callan para no llegar el mismo día que "te quedan 7 días".
 */
const ENDING_WINDOW_DAYS = 7
/**
 * Un mensaje por día como máximo. El worker corre cada 24 h; 20 h de margen
 * dejan pasar la corrida del día siguiente aunque se atrase y frenan una
 * segunda corrida del mismo día (deploy, reintento a mano).
 */
const MIN_GAP_MS = 20 * HOUR_MS

export function decideFollowupStep(signals: FollowupSignals, now: Date): FollowupDecision | null {
  if (signals.status !== 'trialing') return null
  if (signals.lastSentAt && now.getTime() - signals.lastSentAt.getTime() < MIN_GAP_MS) return null

  const elapsedMs = now.getTime() - signals.trialStartedAt.getTime()
  if (elapsedMs < 0) return null
  const day = Math.floor(elapsedMs / DAY_MS)

  // La primera reserva online se festeja cuando sea, también en la última semana.
  if (signals.onlineBookings > 0 && !signals.sentSteps.has('first_booking')) {
    return { step: 'first_booking' }
  }

  if (signals.trialEndsAt) {
    const daysLeft = Math.ceil((signals.trialEndsAt.getTime() - now.getTime()) / DAY_MS)
    if (daysLeft <= ENDING_WINDOW_DAYS) return null
  }

  if (day >= WEEK_ONE_FROM_DAY && day <= WEEK_ONE_UNTIL_DAY && !signals.sentSteps.has('week_one')) {
    const used = signals.onlineBookings + signals.staffBookings > 0
    return { step: 'week_one', variant: used ? 'active' : 'idle' }
  }

  if (
    day >= SHARE_LINK_FROM_DAY &&
    day < WEEK_ONE_FROM_DAY &&
    !signals.sentSteps.has('share_link') &&
    // Sin canchas u horarios el link muestra una página vacía: no se sugiere.
    signals.hasCourts &&
    signals.hasSchedule &&
    !signals.publicLinkShared &&
    signals.onlineBookings === 0
  ) {
    return { step: 'share_link' }
  }

  return null
}
