import { formatArs } from '@/lib/format'
import {
  leadDraftSchema,
  type LeadDoubt,
  type LeadDraft,
  type LeadFixed,
  type LeadOrigin,
} from './lead.schema'

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const

/** "martes", "sábado": el día de la semana como se dice. 0 es domingo. */
export function dayName(day: number): string {
  return DAYS[((day % 7) + 7) % 7] ?? 'domingo'
}

/** "los martes", "los sábados". */
function dayPlural(day: number): string {
  const name = dayName(day)
  return name.endsWith('s') ? name : `${name}s`
}

/** "17", "medianoche" o "la 1 de la mañana": como lo dice un dueño, no como lo guarda la base. */
export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24
  if (h === 0) return 'medianoche'
  if (h <= 4) return h === 1 ? 'la 1 de la mañana' : `las ${h} de la mañana`
  return `las ${h}`
}

/**
 * Horas en que el complejo tiene turnos, en el orden en que pasan. Un cierre de 0 a 4 es de la
 * madrugada siguiente y sigue contando desde 24 (la 1 es 25), para no cortar la noche.
 */
export function openHours(schedule: LeadDraft['schedule']): number[] {
  const open = schedule?.openHour ?? 17
  const rawClose = schedule?.closeHour ?? 0
  const close = rawClose <= 4 ? rawClose + 24 : rawClose
  const hours: number[] = []
  for (let h = open; h < close; h++) hours.push(h)
  return hours
}

export function courtsLabel(draft: LeadDraft): string | null {
  if (!draft.courts) return null
  if (draft.courts === '8+') return 'más de 7 canchas'
  return draft.courts === '1' ? '1 cancha' : `${draft.courts} canchas`
}

export function scheduleLabel(draft: LeadDraft): string | null {
  if (!draft.schedule) return null
  return `de ${hourLabel(draft.schedule.openHour)} a ${hourLabel(draft.schedule.closeHour)}`
}

/** "los martes a las 21". */
export function fixedLabel(fixed: LeadFixed): string {
  return `los ${dayPlural(fixed.day)} a ${hourLabel(fixed.hour)}`
}

/**
 * Cuánto paga después de la prueba, según las canchas que tocó. `prices` es la lista del plan por
 * cantidad (centavos por mes, desde 1 cancha). Más de 7 canchas se cotiza: no se muestra número.
 * Desde 2 canchas, lo de cada cancha queda por debajo de lo que sale un turno; con 1 no se afirma.
 */
export function priceLabel(draft: LeadDraft, prices: readonly number[]): string | null {
  if (!draft.courts) return null
  if (draft.courts === '8+') return 'Con más de 7 canchas, te pasamos el precio por WhatsApp.'
  const price = prices[Number(draft.courts) - 1]
  if (!price) return null
  if (draft.courts === '1') return `Después de la prueba, ${formatArs(price)} por mes.`
  return `Después de la prueba, ${formatArs(price)} por mes por tus ${draft.courts} canchas. Por cancha, menos de lo que sale un turno.`
}

/** La frase que suma al mensaje la duda que abrió, dicha por el dueño. */
const DOUBT_SENTENCE: Record<LeadDoubt, string> = {
  acostumbran: 'Me quedó la duda de si mis clientes van a reservar por el link.',
  whatsapp: 'Lo que más me complica es el WhatsApp.',
  faltan: 'Me quedó la duda de qué pasa con los que no vienen.',
  mercadopago: 'No quiero cobrar con Mercado Pago.',
  encargado: 'Quiero saber bien qué ve mi encargado.',
}

/** La frase que dice de qué video llegó, como la diría el dueño. */
const ORIGIN_SENTENCE: Record<LeadOrigin, string> = {
  asado: 'Vi el video del asado.',
  audio: 'Vi el video de los audios.',
  costa: 'Vi el video de las vacaciones en la costa.',
  hora: 'Vi el video del que pide cancha desde la reunión.',
  celu: 'Vi el video del peluquero.',
  una: 'Vi el video de los que piden comida con el celu.',
  lista: 'Vi el video de la lista.',
  falta: 'Vi el video de cuando falta uno.',
  banco: 'Vi el video de los doce que se anotaron.',
  arma: 'Vi el video del que arma y se va de vacaciones.',
  partido: 'Vi el video del que busca su cancha y no la encuentra.',
  laburo: 'Vi el video de los del laburo.',
  vuelta: 'Vi el video de los que quieren volver el jueves.',
  cancha: 'Vi el video de las cámaras.',
  padel: 'Vi el video del pádel.',
  primero: 'Vi el video del que quiere reservar con el celu.',
  pibes: 'Vi el video de los pibes de veinte.',
  fijo: 'Vi el video del fijo de los martes.',
  cuaderno: 'Vi el video del cuaderno.',
  sena: 'Vi el video de los que reservan y no aparecen.',
  muestra: 'Vi el video de cómo queda un complejo.',
  marzo: 'Vi el video del que arranca en marzo.',
  red: 'Vi el video de la red rota.',
  siesta: 'Vi el video de la siesta.',
  reloj: 'Vi el video del que escribió a las cinco.',
  bondi: 'Vi el video del mensaje que borró en el colectivo.',
  plaza: 'Vi el video de los diez pibes sin cancha.',
  camion: 'Vi el video del que tiene una sola cancha.',
  tres: 'Vi el video de las tres canchas y un solo celu.',
  historia: 'Vi el video de la historia con las horas libres.',
  nueve: 'Vi el video del que pidió las nueve y no volvió.',
  grupo: 'Vi el video del primer grupo que jugó en la cancha.',
  cartel: 'Vi el video de los dos carteles.',
  pizza: 'Vi el video del pibe que pide la pizza con el celu.',
  vereda: 'Vi el video de los grupos que dejaron de escribir.',
  colegio: 'Vi el video de los del colegio.',
  flete: 'Vi el video del que reservaba y se mudó.',
  sobrino: 'Vi el video del que no entiende de computadoras.',
  mes: 'Vi el video del que por ahora se arregla así.',
  doble: 'Vi el video de los dos equipos en la misma cancha.',
  memoria: 'Vi el video de los ochenta fijos de memoria.',
  tano: 'Vi el video de los apodos.',
  brindis: 'Vi el video de la mesa del treinta y uno.',
  foto: 'Vi el video de las fotos del año.',
  promesa: 'Vi el video de las tres promesas.',
  pintura: 'Vi el video de la pinturería.',
  tormenta: 'Vi el video de la tormenta.',
  calor: 'Vi el video del que pide las diez con el calor.',
  valija: 'Vi el video de la valija arriba del placard.',
  taller: 'Vi el video de los del taller.',
  sillita: 'Vi el video de la reunión de padres.',
  saludo: 'Vi el video del que no saludó en año nuevo.',
  cinco: 'Vi el video de los dos grupos de cinco.',
  pasalo: 'Vi el video de los dos que faltan para el jueves.',
  lunes: 'Vi el video de los que arrancan la semana que viene.',
  papis: 'Vi el video de los papás de la escuela.',
  facu: 'Vi el video de los pibes de la facu.',
  candado: 'Vi el video del candado.',
  enero: 'Vi el video del que arranca el año que viene.',
  alias: 'Vi el video del cartelito con el alias.',
  verano: 'Vi el video de los que se quedan en enero.',
  tubo: 'Vi el video del teléfono de la cantina.',
  vecino: 'Vi el video del vecino nuevo.',
  edificio: 'Vi el video del edificio.',
  feriado: 'Vi el video del lunes de Carnaval.',
  luces: 'Vi el video de las luces nuevas.',
  palmera: 'Vi el video de la cancha de la palmera.',
  quince: 'Vi el video de la cancha nueva.',
  agenda: 'Vi el video del cuaderno 2027.',
  rafa: 'Vi el video de los fijos que vuelven el catorce.',
  margen: 'Vi el video del que pidió que le guarden la hora.',
  arroz: 'Vi el video del celu en el arroz.',
  ingles: 'Vi el video de la clase de inglés.',
  heladera: 'Vi el video de la lista en la heladera.',
  pava: 'Vi el video del que lo deja para después de Carnaval.',
  hermano: 'Vi el video del que lo tiene que hablar con el hermano.',
}

/**
 * Mensaje que queda escrito en el WhatsApp del dueño. Voz de él, en primera persona, y sin
 * nombrar a nadie de TurnoGol. Con lo que falte del borrador igual sale un mensaje que se entiende.
 * Si llegó recomendado va el código: en el alta asistida es lo que le da el premio a quien lo trajo.
 */
export function buildLeadWhatsappMessage(draft: LeadDraft, referralCode?: string | null): string {
  const parts: string[] = []
  parts.push(
    draft.name ? `Hola, tengo el complejo ${draft.name}.` : 'Hola, tengo un complejo de fútbol.',
  )
  const courts = courtsLabel(draft)
  const schedule = scheduleLabel(draft)
  const verb = draft.courts === '1' ? 'Es' : 'Son'
  if (courts && schedule) parts.push(`${verb} ${courts} y abrimos ${schedule}.`)
  else if (courts) parts.push(`${verb} ${courts}.`)
  else if (schedule) parts.push(`Abrimos ${schedule}.`)
  if (draft.origin) parts.push(ORIGIN_SENTENCE[draft.origin])
  parts.push('Quiero probar TurnoGol los 30 días gratis.')
  if (draft.fixed) parts.push(`Tengo fijos, por ejemplo ${fixedLabel(draft.fixed)}.`)
  if (draft.doubt) parts.push(DOUBT_SENTENCE[draft.doubt])
  parts.push('¿Les mando la foto del cuaderno?')
  if (referralCode) parts.push(`Me recomendaron con el código ${referralCode}.`)
  return parts.join(' ')
}

/**
 * Lo que el encargado le manda al dueño. Lleva solo canchas, horario y el fijo en el link, para
 * que el dueño abra su complejo ya armado; nunca el nombre, que es un dato que no hace falta.
 */
export function buildOwnerShareMessage(draft: LeadDraft, url: string): string {
  const fixed = draft.fixed ? ` Ya está cargado el fijo de ${fixedLabel(draft.fixed)}.` : ''
  return [
    `Mirá, armé nuestras canchas acá.${fixed}`,
    'Los pibes reservan solos desde un link y vos ves todo desde tu casa. Son 30 días gratis.',
    url,
  ].join('\n\n')
}

/** Parámetros del link que recibe el dueño: canchas, horario, el fijo y de qué video salió. */
export function sharedLeadSearch(draft: LeadDraft): string {
  const params = new URLSearchParams()
  if (draft.courts) params.set('canchas', draft.courts)
  if (draft.schedule) {
    params.set('abre', String(draft.schedule.openHour))
    params.set('cierra', String(draft.schedule.closeHour))
  }
  if (draft.fixed) {
    params.set('dia', String(draft.fixed.day))
    params.set('hora', String(draft.fixed.hour))
  }
  if (draft.origin) params.set('o', draft.origin)
  const query = params.toString()
  return query ? `?${query}` : ''
}

/**
 * De qué video llegó, según `?o=`. Los links se arman a mano, así que da lo mismo `PÁDEL` que
 * `padel`; una palabra que no está en la lista se ignora.
 */
export function parseLeadOrigin(search: string): LeadOrigin | undefined {
  const raw = new URLSearchParams(search).get('o') ?? ''
  const word = raw.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  return leadDraftSchema.shape.origin.safeParse(word).data
}

const intParam = (params: URLSearchParams, key: string): number | undefined => {
  const raw = params.get(key)
  return raw !== null && /^\d{1,2}$/.test(raw) ? Number(raw) : undefined
}

/**
 * Lee el link que mandó el encargado. Es input no confiable: cada dato se valida con el schema del
 * borrador y, si faltan las canchas o el fijo, no hay complejo armado que mostrar.
 */
export function parseSharedLead(search: string): LeadDraft | null {
  const params = new URLSearchParams(search)
  const shape = leadDraftSchema.shape
  const courts = shape.courts.safeParse(params.get('canchas') ?? undefined)
  const fixed = shape.fixed.safeParse({
    day: intParam(params, 'dia'),
    hour: intParam(params, 'hora'),
  })
  if (!courts.data || !fixed.data) return null
  const schedule = shape.schedule.safeParse({
    openHour: intParam(params, 'abre'),
    closeHour: intParam(params, 'cierra'),
  })
  return {
    courts: courts.data,
    fixed: fixed.data,
    ...(schedule.success && schedule.data ? { schedule: schedule.data } : {}),
  }
}
