import { isFeatureEnabled } from '@/shared/feature-flags'
import { parseAllowlist } from '@/shared/security/email-allowlist'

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

/** En `RIVAL_V2_ALLOWLIST`, abre lo nuevo a todos los jugadores. Vale solo acá, no en otras listas. */
const EVERYONE = '*'

/**
 * RIVAL Fase 1 (partido del grupo, migr. 130): emails que pueden armar cualquier partido nuevo
 * (`RIVAL_V2_ALLOWLIST`), o `*` para todos. Se lee en cada llamada: cambiarla pide redeploy, no
 * reinicio de proceso.
 */
function matchdayAllowlist(): string[] {
  return parseAllowlist(process.env.RIVAL_V2_ALLOWLIST)
}

/**
 * ¿Está prendido el modelo nuevo? Exige el flag global `rival` Y la lista con al menos un email.
 * Lista vacía = todo lo nuevo apagado (sin Armar, links de 12 símbolos "no disponible", acciones
 * rechazadas): es el interruptor de emergencia (decisión 2026-12-11 §2).
 */
export async function isMatchdayEnabled(): Promise<boolean> {
  if (matchdayAllowlist().length === 0) return false
  return isRivalEnabled()
}

/**
 * ¿Puede armar cualquier partido (suelto, Fijo nuevo o Fijo propio)? Quien está en la lista, o
 * cualquier jugador con sesión si la lista tiene `*`. Sin email (sin sesión), nunca.
 * Un miembro activo de un Fijo que no está en la lista arma solo fechas de ese Fijo: eso lo decide
 * el service con `rival_fijos_mine()`.
 */
export function canCreateAnyMatchday(email: string | null | undefined): boolean {
  if (!email) return false
  const allowlist = matchdayAllowlist()
  return allowlist.includes(EVERYONE) || allowlist.includes(email.trim().toLowerCase())
}

/**
 * ¿Lo nuevo está abierto a todos (`*`)? Con una lista de emails los avisos son de prueba: no salen
 * sin sesión, ni en la página del complejo, ni por mail a los suscriptos.
 */
export function isMatchdayPublic(): boolean {
  return matchdayAllowlist().includes(EVERYONE)
}

/**
 * ¿Ve lo nuevo del lado jugador (Hoy y la barra de 4 pestañas)? El modelo nuevo prendido Y el email
 * en la lista. Ante cualquier error, `false`: el portal queda como siempre.
 */
export async function isRivalListMember(email: string | null | undefined): Promise<boolean> {
  try {
    return canCreateAnyMatchday(email) && (await isMatchdayEnabled())
  } catch {
    return false
  }
}
