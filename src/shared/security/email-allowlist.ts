/**
 * Lista de emails de una variable de entorno (separados por comas), normalizados en minúscula y sin
 * espacios. Sin variable o vacía: lista vacía. La comparten el panel SuperAdmin
 * (`SYSTEM_ADMIN_EMAILS`) y RIVAL Fase 1 (`RIVAL_V2_ALLOWLIST`); cada caller decide qué significa
 * una lista vacía (en los dos casos: nadie pasa).
 */
export function parseAllowlist(raw: string | undefined): string[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0)
}
