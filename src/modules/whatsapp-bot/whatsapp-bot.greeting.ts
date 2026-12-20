/**
 * ¿El mensaje es solo un saludo ("hola", "buenas", "hola Carlos", "buen día,
 * cómo andás?")? Lo usa la ingesta para esperar unos segundos más antes del
 * turno: casi siempre el pedido llega en el mensaje siguiente.
 *
 * Equivocarse acá solo cambia CUÁNDO arranca el turno (10 s en vez de 4 s),
 * nunca qué contesta el bot: por eso alcanza con una regla corta. Después del
 * saludo se acepta relleno ("cómo andás", "todo bien") y una sola palabra más,
 * que suele ser un nombre; un número o dos palabras sueltas ("hay turno?") ya
 * son un pedido.
 */

const GREETING_START =
  /^(hola+|ola+|holis|buenas+|buen dia|buenos dias|buenas tardes|buenas noches|que tal|como va|como andas|hey)\b/
const FILLER = new Set([
  'hola',
  'buenas',
  'buen',
  'buenos',
  'dia',
  'dias',
  'tardes',
  'noches',
  'como',
  'andas',
  'estas',
  'va',
  'que',
  'tal',
  'todo',
  'bien',
  'che',
])
const MAX_OTHER_WORDS = 1

export function isBareGreeting(text: string | null): boolean {
  if (!text) return false
  const norm = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!norm || /\d/.test(norm)) return false
  const start = GREETING_START.exec(norm)
  if (!start) return false
  const rest = norm.slice(start[0].length).split(' ').filter(Boolean)
  return rest.filter((w) => !FILLER.has(w)).length <= MAX_OTHER_WORDS
}
