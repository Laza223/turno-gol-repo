import { z } from 'zod'
import { wizardScheduleSchema } from '@/modules/onboarding/onboarding.schema'

/**
 * Escenas de la experiencia de venta, en orden. Las de datos (canchas, horario y fijo) se cumplen
 * con su respuesta; las de historia (perder, nico, rival, casa y dudas), al verlas enteras.
 */
export const LEAD_STEPS = [
  'perder',
  'canchas',
  'horario',
  'fijo',
  'nico',
  'rival',
  'casa',
  'dudas',
  'cierre',
] as const

export type LeadStep = (typeof LEAD_STEPS)[number]

/** Escenas que no piden un dato: se marcan como vistas al pasar a la siguiente. */
const STORY_STEPS = ['perder', 'nico', 'rival', 'casa', 'dudas'] as const

export type StoryStep = (typeof STORY_STEPS)[number]

/** Cantidad de canchas tal como se toca: 1 a 7 (la lista de precios) u "8+" (cotización). */
const COURT_BUCKETS = ['1', '2', '3', '4', '5', '6', '7', '8+'] as const

/** Lo que frena a un dueño, en el orden en que aparece en "¿Qué te frena?". */
export const LEAD_DOUBTS = [
  'acostumbran',
  'whatsapp',
  'faltan',
  'mercadopago',
  'encargado',
] as const

export type LeadDoubt = (typeof LEAD_DOUBTS)[number]

/**
 * De qué video llegó: la palabra que se comenta, sin tilde ni eñe, tal como va en `?o=`. Lista
 * cerrada porque la dirección es input no confiable. Sumar un video es sumar su palabra acá y su
 * frase en `ORIGIN_SENTENCE`.
 */
export const LEAD_ORIGINS = [
  'asado',
  'audio',
  'costa',
  'hora',
  'celu',
  'una',
  'lista',
  'falta',
  'banco',
  'arma',
  'partido',
  'laburo',
  'vuelta',
  'cancha',
  'padel',
  'primero',
  'pibes',
  'fijo',
  'cuaderno',
  'sena',
  'muestra',
  'marzo',
  'red',
  'siesta',
  'reloj',
  'bondi',
  'plaza',
  'camion',
  'tres',
  'historia',
  'nueve',
  'grupo',
  'cartel',
  'pizza',
  'vereda',
  'colegio',
  'flete',
  'sobrino',
  'mes',
  'doble',
  'memoria',
  'tano',
  'brindis',
  'foto',
  'promesa',
  'pintura',
  'tormenta',
  'calor',
  'valija',
  'taller',
  'sillita',
  'saludo',
  'cinco',
  'pasalo',
  'lunes',
  'papis',
  'facu',
  'candado',
  'enero',
  'alias',
  'verano',
  'tubo',
  'vecino',
  'edificio',
  'feriado',
  'luces',
  'palmera',
  'quince',
  'agenda',
  'rafa',
  'margen',
  'arroz',
  'ingles',
  'heladera',
  'pava',
  'hermano',
] as const

export type LeadOrigin = (typeof LEAD_ORIGINS)[number]

const complexName = z.string().trim().min(2).max(100)

/** Un turno fijo de ejemplo: día de la semana (0 domingo a 6 sábado) y hora en punto. */
const fixedSchema = z.object({
  day: z.number().int().min(0).max(6),
  hour: z.number().int().min(0).max(23),
})

/**
 * Borrador de la experiencia. Cada bloque se valida por separado (el storage y el link compartido
 * son input no confiable), así que todos son opcionales acá y la completitud la decide
 * `firstIncompleteStep`.
 */
export const leadDraftSchema = z.object({
  courts: z.enum(COURT_BUCKETS).optional(),
  schedule: wizardScheduleSchema.optional(),
  fixed: fixedSchema.optional(),
  /** Opcional y al final: nunca se pide para avanzar ni viaja en un evento de medición. */
  name: complexName.optional(),
  /** La última duda que abrió en "¿Qué te frena?": suma una frase al mensaje de WhatsApp. */
  doubt: z.enum(LEAD_DOUBTS).optional(),
  /** El video por el que llegó: suma una frase al mensaje y viaja en los eventos de medición. */
  origin: z.enum(LEAD_ORIGINS).optional(),
  seen: z.array(z.enum(STORY_STEPS)).max(STORY_STEPS.length).optional(),
})

export type LeadDraft = z.infer<typeof leadDraftSchema>

export type LeadFixed = z.infer<typeof fixedSchema>
