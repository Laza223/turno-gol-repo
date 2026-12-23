/**
 * El filtro de nombres de grupo (Fijo y club) y el del apodo. Puro y sin DB.
 * Frena insultos y datos de contacto; no detecta todo ni reconoce nombres de personas: para eso
 * están la línea de la pantalla, las reglas y `rival_name_reset` (docs/guias/runbook.md).
 */

const GROUP_NAME_MIN = 3
const GROUP_NAME_MAX = 24

/** Se comparan contra palabras enteras ya normalizadas: "computadora" no cae por "puta". */
const BANNED_WORDS = new Set(
  [
    'bolud',
    'boluda',
    'boludo',
    'cabron',
    'cagon',
    'chota',
    'choto',
    'cogedor',
    'coger',
    'concha',
    'conchud',
    'conchuda',
    'conchudo',
    'culiado',
    'culo',
    'forra',
    'forro',
    'gil',
    'hdp',
    'hitler',
    'idiota',
    'imbecil',
    'lpm',
    'ltaz',
    'maraca',
    'marica',
    'maricon',
    'mierda',
    'mogolico',
    'mogolic',
    'nazi',
    'nazis',
    'orto',
    'pajero',
    'pedofilo',
    'pelotud',
    'pelotuda',
    'pelotudo',
    'pene',
    'pija',
    'pito',
    'ptm',
    'pts',
    'puta',
    'putas',
    'puto',
    'putos',
    'sorete',
    'tarado',
    'trola',
    'trolo',
    'verga',
    'violador',
    'violadores',
  ].map(squash),
)

/** Sin tildes, con los números que imitan letras, y sin letras repetidas ("puuuto"). */
function squash(word: string): string {
  return word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/(.)\1+/g, '$1')
}

/** Un teléfono, un mail, un link o un arroba de una red. */
const CONTACT = /\d(?:[\s.-]*\d){5,}|\S@\S|(?:^|\s)@\S|https?:|www\.|\.com\b|wa\.me/i

/** ¿Se puede usar este nombre de grupo? Recibe el nombre ya recortado y no vacío. */
export function isAllowedGroupName(name: string): boolean {
  if (name.length < GROUP_NAME_MIN || name.length > GROUP_NAME_MAX) return false
  return isClean(name, isBanned)
}

/**
 * ¿Se puede usar este apodo? Las mismas palabras y datos de contacto que un nombre de grupo, sin el
 * mínimo de 3 letras ("Jo") y sin "gil", que es apellido. El largo lo valida `nicknameSchema`.
 */
export function isAllowedNickname(nickname: string): boolean {
  return isClean(nickname, (word) => word !== 'gil' && isBanned(word))
}

function isClean(name: string, banned: (word: string) => boolean): boolean {
  // Saltos de línea, controles e invisibles (ancho cero, cambios de dirección).
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)) return false
  if (CONTACT.test(name)) return false
  const words = name.split(/[^\p{L}\p{N}@]+/u).filter(Boolean)
  // "p u t o": las letras sueltas seguidas se leen como una palabra.
  const spelled = words.reduce<string[]>(
    (acc, w) => {
      if (w.length === 1) acc[acc.length - 1] += w
      else acc.push('')
      return acc
    },
    [''],
  )
  return [...words, ...spelled].every((w) => !banned(squash(w)))
}

/** La palabra o su plural ("boludos", "cagones"). "Giles" queda afuera: es un pueblo. */
function isBanned(word: string): boolean {
  if (BANNED_WORDS.has(word)) return true
  if (word === 'giles' || !word.endsWith('s')) return false
  return BANNED_WORDS.has(word.slice(0, -1)) || BANNED_WORDS.has(word.replace(/es$/, ''))
}
