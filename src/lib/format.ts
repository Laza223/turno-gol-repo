/**
 * Helpers de formateo para la interfaz pública.
 *
 * Los montos se guardan SIEMPRE en centavos de ARS (integer). Ver CLAUDE.md.
 * Estos helpers son la fuente única para mostrar precios/fechas en el front público.
 */

const arsFormatter = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
})

/**
 * Centavos de ARS → string de moneda. Ej: 1250000 → `"$ 12.500"`.
 *
 * El separador entre el `$` y el número es un **NBSP** (U+00A0), no un espacio
 * común y no nada. Al testear, el matcher de testing-library va con un espacio
 * COMÚN: la librería normaliza el texto que saca del DOM (colapsa `\s+`, que
 * incluye el NBSP) y NO normaliza el matcher, así que escribirlo con el NBSP
 * compara dos strings que se ven iguales y no lo son. El error que tira
 * —"Unable to find an element with the text"— se lee como si el componente no
 * hubiera renderizado, cuando renderizó perfecto.
 */
export function formatArs(cents: number): string {
  return arsFormatter.format(Math.round(cents) / 100)
}

const compactFormatter = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 })

/**
 * Monto corto para una tarjeta angosta de la grilla en el celular: `$38k`,
 * `$1,2M`, `$900`. Redondea, así que nunca va donde se cobra o se suma: ahí
 * va {@link formatArs}.
 */
export function formatArsCompact(cents: number): string {
  const pesos = Math.round(cents / 100)
  const abs = Math.abs(pesos)
  if (abs >= 1_000_000) return `$${compactFormatter.format(pesos / 1_000_000)}M`
  if (abs >= 1_000) return `$${compactFormatter.format(pesos / 1_000)}k`
  return `$${pesos}`
}

const pctFormatter = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 })

/**
 * Porcentaje ya en escala 0–100 → texto es-AR. `0.2` → `"0,2%"`.
 *
 * F-011 (QA de producción 2026-08-17): la ocupación por cancha se interpolaba
 * cruda (`{c.occupancyPct}%`), o sea con el punto decimal de JavaScript, en una
 * pantalla donde todo lo demás ya usa coma (`$ 60.000,00`, `Tasa de ausencias
 * 0,0%`). El `%` se concatena a mano a propósito: `style: 'percent'` mete un
 * NBSP antes del signo y complica los matchers de test sin ganar nada.
 */
export function formatPct(value: number): string {
  return `${pctFormatter.format(value)}%`
}

/**
 * Redondeo de presentación del precio por jugador: hacia arriba, a la centena
 * de pesos (10.000 centavos). Vive acá y no en la DB porque es presentación —
 * y además da igual el orden: `min(ceil(x)) === ceil(min(x))`.
 */
export function roundPerPlayerCents(cents: number): number {
  return Math.ceil(cents / 10000) * 10000
}

/**
 * Precio por jugador de UNA cancha, en centavos: precio del turno ÷ jugadores
 * (formato × 2), redondeado a $100. Si no hay formatos o precio, null.
 *
 * Ej: $60.000 (6.000.000¢) ÷ 14 jugadores (F7) = ~$4.286 → $4.300.
 *
 * OJO con el nivel complejo: `formats` es el array de TODOS sus formatos y el
 * precio mínimo puede ser de otra cancha, así que el resultado es aproximado.
 * Para una card de complejo usar `tenants.from_price_per_player_cents` (el
 * mínimo real, denormalizado en la migr. 087) vía `formatPerPlayerArs`.
 */
export function perPlayerPriceCents(
  fromPriceCents: number | null | undefined,
  formats: number[],
): number | null {
  if (fromPriceCents == null || formats.length === 0) return null
  const minFormat = Math.min(...formats)
  const totalPlayers = minFormat * 2
  return roundPerPlayerCents(fromPriceCents / totalPlayers)
}

/** Precio por jugador ya calculado, formateado: "$ 4.300". Null si no aplica. */
export function formatPerPlayerArs(cents: number | null | undefined): string | null {
  if (cents == null) return null
  return formatArs(roundPerPlayerCents(cents))
}

const dateFormatter = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

/** Capitaliza solo la primera letra (no cada palabra, como hace `text-transform: capitalize`). */
export function capitalizeFirst(value: string): string {
  return value.length === 0 ? value : value.charAt(0).toUpperCase() + value.slice(1)
}

/** Date | "YYYY-MM-DD" → "Lunes, 2 de junio". */
export function formatDateLong(value: Date | string): string {
  const d = typeof value === 'string' ? parseDateOnly(value) : value
  return capitalizeFirst(dateFormatter.format(d))
}

/**
 * Date | "YYYY-MM-DD" → "viernes 25 de septiembre" (sin coma, minúscula).
 * Para los encabezados de día de la Agenda ("Hoy · viernes 25 de
 * septiembre"): la coma de `formatDateLong` queda rara pegada al prefijo
 * relativo ("Hoy · Viernes, 25...").
 */
export function formatDayHeader(value: Date | string): string {
  const d = typeof value === 'string' ? parseDateOnly(value) : value
  return dateFormatter.format(d).replace(',', '')
}

/** Parsea "YYYY-MM-DD" como fecha local (evita el shift UTC de new Date(str)). */
function parseDateOnly(value: string): Date {
  const [y, m, day] = value.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, day ?? 1)
}

/** "HH:MM:SS" | "HH:MM" → "HH:MM". */
export function formatTime(value: string): string {
  return value.slice(0, 5)
}

/** Iniciales de un nombre para avatares. Ej: ("Tomás", "Pérez") → "TP". */
export function initials(firstName: string, lastName: string): string {
  return `${firstName[0] ?? ''}${lastName[0] ?? ''}`.toUpperCase()
}

/**
 * Tiempo relativo en español rioplatense: 'recién', 'hace 3 min', 'hace 2 h',
 * 'hace 5 días'. Para timestamps futuros (clock skew) devuelve 'recién'.
 *
 * Vivía en `analiticas/dashboard-helpers.ts` y ya la usaban tres vistas de
 * Caja; se mudó acá cuando "Necesita tu atención" (en `src/components/`) pasó
 * a pintar el `since` de cada alerta — un componente compartido no puede
 * importar de `src/app/` (regla `no-restricted-imports`), y el helper no tiene
 * nada de específico de Métricas.
 */
export function relativeTimeEs(iso: string, nowMs: number): string {
  const diffMs = nowMs - new Date(iso).getTime()
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'recién'
  const min = Math.floor(diffMs / 60_000)
  if (min < 60) return `hace ${min} min`
  const hours = Math.floor(min / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.floor(hours / 24)
  return days === 1 ? 'hace 1 día' : `hace ${days} días`
}
