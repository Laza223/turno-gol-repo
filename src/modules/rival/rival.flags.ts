import { isFeatureEnabled } from '@/shared/feature-flags'

/** Clave del flag en `feature_flags`; la fila global se siembra en `false` (migr. 099). */
const RIVAL_FLAG = 'rival'

/**
 * ¿Está prendido RIVAL? Lee SOLO la fila global (tenant_id NULL), sin override
 * por complejo: RIVAL es cross-tenant y un partido no puede estar prendido para
 * un complejo y apagado para otro jugador (decisión de la spec §12; a
 * diferencia de `tournament.flags.ts`, que sí acepta override).
 *
 * Nunca se le pasa `tenantId` a `isFeatureEnabled`: con tenant buscaría la
 * fila de override y una fila perdida por complejo podría prenderlo.
 */
export function isRivalEnabled(): Promise<boolean> {
  return isFeatureEnabled(RIVAL_FLAG)
}

/**
 * ¿Está prendido el motor único de partidos de RIVAL? Depende únicamente del flag global `rival`:
 * se eliminó `RIVAL_V2_ALLOWLIST` (IA-RIVAL.md Fase 1) para operar con un solo flujo para todos los
 * jugadores.
 */
export function isMatchdayEnabled(): Promise<boolean> {
  return isRivalEnabled()
}

/**
 * ¿Puede armar cualquier partido (suelto, Fijo nuevo o Fijo propio)? Cualquier jugador con sesión
 * autenticada; sin email (sin sesión), nunca.
 */
export function canCreateAnyMatchday(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().length > 0)
}

/**
 * Los avisos abiertos son públicos para todo visitante siempre que el flag global `rival` esté
 * prendido (quien llama ya verifica `isRivalEnabled()` / `isMatchdayEnabled()`).
 */
export function isMatchdayPublic(): boolean {
  return true
}

/**
 * Mi Club / Equipos (escudo, camiseta, fichajes y partidos de club): congelado para futura
 * TurnoGol Cup (IA-RIVAL.md Fase 1). Apagado por defecto en producción; exige además `rival`.
 */
export function isRivalClubEnabled(): Promise<boolean> {
  if (process.env.RIVAL_CLUB_ENABLED !== '1') return Promise.resolve(false)
  return isRivalEnabled()
}
