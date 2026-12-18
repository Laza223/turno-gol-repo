/**
 * Mi Club (migr. 139): las listas cerradas del escudo y la camiseta. La base vuelve a validar las
 * mismas claves con CHECK: si una cambia acá, va con migración. Sin archivos subidos: el escudo y
 * la camiseta se dibujan en SVG con estas piezas (`ClubCrest`, `ClubKit`).
 */

export const CLUB_SHIELDS = ['swiss', 'french', 'round', 'english', 'banner', 'modern'] as const
export type ClubShield = (typeof CLUB_SHIELDS)[number]

export const CLUB_PATTERNS = [
  'solid',
  'sash',
  'stripes',
  'halves',
  'hoop',
  'checker',
  'pin',
  'chevron',
] as const
export type ClubPattern = (typeof CLUB_PATTERNS)[number]

/** Los 12 colores futboleros, en el orden de la grilla (6 por fila). */
export const CLUB_COLORS = {
  white: '#f8fafc',
  black: '#111827',
  red: '#d4182b',
  blue: '#0f3fa8',
  sky: '#5bb8f5',
  yellow: '#ffd21f',
  green: '#0b7a3b',
  orange: '#f97316',
  purple: '#6b21a8',
  maroon: '#7a1230',
  navy: '#0c1d4f',
  grey: '#9ca3af',
} as const
export type ClubColor = keyof typeof CLUB_COLORS
export const CLUB_COLOR_KEYS = Object.keys(CLUB_COLORS) as ClubColor[]

/** Nombres para el lector de pantalla. */
export const CLUB_COLOR_LABELS: Record<ClubColor, string> = {
  white: 'Blanco',
  black: 'Negro',
  red: 'Rojo',
  blue: 'Azul',
  sky: 'Celeste',
  yellow: 'Amarillo',
  green: 'Verde',
  orange: 'Naranja',
  purple: 'Violeta',
  maroon: 'Bordó',
  navy: 'Azul marino',
  grey: 'Gris',
}

export const CLUB_SHIELD_LABELS: Record<ClubShield, string> = {
  swiss: 'Clásico',
  french: 'Con punta',
  round: 'Redondo',
  english: 'Inglés',
  banner: 'Banderín',
  modern: 'Moderno',
}

export const CLUB_PATTERN_LABELS: Record<ClubPattern, string> = {
  solid: 'Lisa',
  sash: 'Con banda',
  stripes: 'A bastones',
  halves: 'Mitad y mitad',
  hoop: 'Con franja',
  checker: 'A cuadros',
  pin: 'Rayada fina',
  chevron: 'Con V',
}

export type ClubLook = {
  initials: string
  shield: ClubShield
  pattern: ClubPattern
  colorA: ClubColor
  colorB: ClubColor
}

/** El club recién empezado a fundar: azul y amarillo con banda (como las maquetas). */
export const DEFAULT_CLUB_LOOK: Omit<ClubLook, 'initials'> = {
  shield: 'swiss',
  pattern: 'sash',
  colorA: 'blue',
  colorB: 'yellow',
}

export const isClubShield = (v: unknown): v is ClubShield =>
  typeof v === 'string' && (CLUB_SHIELDS as readonly string[]).includes(v)
export const isClubPattern = (v: unknown): v is ClubPattern =>
  typeof v === 'string' && (CLUB_PATTERNS as readonly string[]).includes(v)
export const isClubColor = (v: unknown): v is ClubColor =>
  typeof v === 'string' && Object.hasOwn(CLUB_COLORS, v)

/**
 * Siglas sugeridas a partir del nombre: la inicial de las dos primeras palabras ("Deportivo
 * Potrero" → "DP"), o las dos primeras letras si es una sola palabra.
 */
export function suggestInitials(name: string): string {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
  if (words.length === 0) return ''
  if (words.length === 1) return words[0]!.slice(0, 2)
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
}

/** Siglas como las guarda la base: 2 o 3 letras o números, en mayúsculas. */
export function normalizeInitials(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/(?!\u0303)[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toUpperCase()
    .replace(/[^A-ZÑ0-9]/g, '')
    .slice(0, 3)
}

export const isValidInitials = (v: string): boolean => /^[A-ZÑ0-9]{2,3}$/.test(v)

/** El nombre de un club: 3 a 24, sin espacios dobles, y al menos 3 letras o números. */
export function normalizeClubName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ')
}

/** La clave con que la base compara nombres (`rival_club_name_key`): sin tildes ni símbolos. */
export function clubNameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}
