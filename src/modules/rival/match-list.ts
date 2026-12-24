// RIVAL, Armar partido: del mensaje de WhatsApp a los nombres. Puro y sin DB. Corre en el teléfono:
// el mensaje pegado no se manda ni se guarda, solo los nombres de pila que la persona confirma.

/** Alguien de la lista: su nombre de pila y si ataja. */
export type ListPlayer = { name: string; goalkeeper: boolean }

/** El mismo tope que `guest_name`. */
const MAX_NAME = 18
/** Un mensaje más largo que esto no es una lista. */
const MAX_TEXT = 4000

/** Marcas invisibles que WhatsApp mete en las listas y en las menciones. */
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g
/** Los números de tecla: "1️⃣" es un 1 con dos marcas pegadas. */
const KEYCAP = /\uFE0F?\u20E3/g
/** Lo que decide si un emoji va a color. Sin sacarlo, "⚽️" dejaría un nombre invisible. */
const EMOJI_MARKS = /[\uFE00-\uFE0F\u20E3]/g
/** "[24/12, 20:15] Nico: " y "24/12/26 20:15 - Nico: ": lo que agrega copiar varios mensajes. */
const CHAT_PREFIX =
  /^(?:\[\d{1,2}[/.:][^\]]{3,30}\]|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?,? \d{1,2}:\d{2}[^-]{0,8}-)\s*[^:]{1,40}:\s*/u
/** "1.", "2)", "3-", "4°" y "5 Fede". */
const NUMBER = /^[^\p{L}\p{N}]*\d{1,2}(?:\s*[.)\-–:°º]+|(?=\s))\s*/u
/** Quien se bajó (tachado o con una cruz) o está de suplente. */
const OUT = /~[^~]+~|[❌✖🚫]|\((?:suplente|banco|duda|en duda)\)/iu
const GLOVE = /🧤|\b(?:arq(?:uer[oa]s?)?|arco)\b/iu
/** Desde acá no juegan. */
const BENCH =
  /^(?:suplentes?|banco|espera|en espera|lista de espera|dudas?|en duda|bajas?|no)(?!\p{L})/iu
const KEEPERS = /^arquer[oa]s?\s*:?\s*$/iu
/** Palabras de un título o de una frase, nunca de un nombre. */
const NOT_A_NAME = new Set(
  (
    'fulbito futbol futbolito partido partidito picado lista hoy manana cancha canchas hs hrs hora horas ' +
    'lunes martes miercoles jueves viernes sabado domingo falta faltan faltamos somos van vamos ' +
    'confirmados confirmado confirmar confirmen anotados anotense anotarse jugadores jugador titulares ' +
    'equipo equipos vs contra complejo sena alias transferir pagar pago precio total cada quien quienes ' +
    'arranca arrancamos empieza jugamos en para por con que es libre vacio lugar ' +
    'gracias dale si ok yo listo hola buenas chicos muchachos gente avisen confirmo sumo suma alguien me che se anoto'
  ).split(' '),
)
/** De las de arriba, las que con número adelante sí son una persona. */
const NUMBERED_NAMES = new Set(['domingo', 'che'])
const ARTICLES = new Set(['el', 'la'])
const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'di', 'da', 'van', 'y'])

/** Sin tildes y en minúscula, para comparar. */
function plain(word: string): string {
  return word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** "FEDE" y "fede" → "Fede"; "McAllister" queda como está. */
function capital(word: string): string {
  const flat = word === word.toLocaleLowerCase('es-AR') || word === word.toLocaleUpperCase('es-AR')
  const rest = flat ? word.slice(1).toLocaleLowerCase('es-AR') : word.slice(1)
  return word.charAt(0).toLocaleUpperCase('es-AR') + rest
}

type Found = ListPlayer & { initial: string }

/** Una línea ya sin número → la persona, o `null` si no hay un nombre. */
function toPlayer(raw: string, strict: boolean): Found | null {
  if (OUT.test(raw) || (strict && /[?¿]/.test(raw))) return null
  const goalkeeper = GLOVE.test(raw)
  const words = raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/@?\+?\d[\d\s().-]{5,}/g, ' ')
    .replace(/\+\s*\d+.*$/u, ' ')
    .replace(new RegExp(GLOVE.source, 'giu'), ' ')
    .normalize('NFC')
    .split(/[^\p{L}\p{M}'’]+/u)
    .map((w) => w.replace(/^['’]+|['’]+$/g, ''))
    .filter((w) => /\p{L}/u.test(w))
  // Sin números adelante, una frase no es una persona.
  if (strict && words.length > 3) return null
  // "3. Domingo" es una persona; "Domingo 21 hs", el título. Igual "4. Che".
  const isTitle = (w: string) =>
    NOT_A_NAME.has(plain(w)) && (strict || !NUMBERED_NAMES.has(plain(w)))
  if (words.some((w, i) => (strict || i === 0) && isTitle(w))) return null
  if (words.length > 1 && ARTICLES.has(plain(words[0]!))) words.shift()
  const first = words[0]
  if (!first) return null
  const last = words.slice(1).find((w) => !PARTICLES.has(plain(w)))
  return {
    name: capital(first).slice(0, MAX_NAME),
    goalkeeper,
    initial: last ? last.charAt(0).toLocaleUpperCase('es-AR') : '',
  }
}

/**
 * Los nombres de una lista pegada, en su orden. Con números, valen solo las líneas numeradas (el
 * título y las aclaraciones quedan afuera); sin números, las líneas cortas o los nombres separados
 * por comas. Se queda con el nombre de pila; si dos se llaman igual, suma la inicial del apellido.
 */
export function parseMatchList(text: string): ListPlayer[] {
  const lines = text
    .slice(0, MAX_TEXT)
    .replace(INVISIBLE, '')
    .replace(/🔟/gu, '10. ')
    .replace(KEYCAP, '. ')
    .replace(EMOJI_MARKS, '')
    .split(/\r?\n/)
    .map((l) => l.trim().replace(CHAT_PREFIX, ''))
  const numbered = lines.filter((l) => NUMBER.test(l)).length >= 2

  const found: Found[] = []
  let keepers = false
  for (const line of lines) {
    const title = line.replace(/^[^\p{L}\p{N}]+/u, '')
    if (BENCH.test(title)) break
    if (KEEPERS.test(title)) {
      keepers = true
      continue
    }
    if (!title || /:\s*$/.test(title)) {
      keepers = false
      continue
    }
    if (numbered && !NUMBER.test(line)) continue
    const body = numbered ? line.replace(NUMBER, '') : line
    const parts = numbered ? [body] : body.split(/[,;]|\sy\s/u)
    for (const part of parts) {
      const p = toPlayer(part, !numbered)
      if (p) found.push(keepers ? { ...p, goalkeeper: true } : p)
    }
  }

  const count = new Map<string, number>()
  for (const p of found) count.set(plain(p.name), (count.get(plain(p.name)) ?? 0) + 1)
  return found.map(({ name, goalkeeper, initial }) => ({
    name:
      initial && (count.get(plain(name)) ?? 0) > 1
        ? `${name.slice(0, MAX_NAME - 2)} ${initial}`
        : name,
    goalkeeper,
  }))
}

/** El nombre para comparar. "El Chino" es "chino": el lector también le saca el artículo. */
function firstName(name: string): string {
  const words = name.trim().split(/\s+/).map(plain)
  return (words.length > 1 && ARTICLES.has(words[0]!) ? words[1] : words[0]) ?? ''
}

/** ¿Pueden ser la misma persona? "Fede" y "Federico", "NICO" y "Nico P". */
export function looksLikeMe(listed: string, myName: string): boolean {
  const [a, b] = [firstName(listed), firstName(myName)]
  if (!a || !b) return false
  return a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)))
}

/** Cuál de la lista es quien la pega (-1 si no está). Uno solo, por si hay otro que se llama igual. */
export function indexOfMe(players: readonly ListPlayer[], myName: string): number {
  const mine = firstName(myName)
  return mine ? players.findIndex((p) => firstName(p.name) === mine) : -1
}

/** Los que entran: hasta `room` lugares, con `gloves` arqueros como mucho (el resto va de jugador). */
export function fitList(
  players: readonly ListPlayer[],
  room: number,
  gloves: number,
): ListPlayer[] {
  let left = gloves
  return players.slice(0, Math.max(0, room)).map((p) => {
    const goalkeeper = p.goalkeeper && left > 0
    if (goalkeeper) left -= 1
    return { name: p.name, goalkeeper }
  })
}
