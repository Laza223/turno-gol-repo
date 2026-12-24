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
 * De dónde llegó, tal como va en `?o=`. Una sola marca: `ig`, Instagram. Es cerrado porque la
 * dirección es input no confiable. De qué video vino se sabe por la palabra que comentó allá.
 */
export const LEAD_ORIGIN = 'ig'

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
  /** Si llegó de Instagram: suma una frase al mensaje y viaja en los eventos de medición. */
  origin: z.literal(LEAD_ORIGIN).optional(),
  seen: z.array(z.enum(STORY_STEPS)).max(STORY_STEPS.length).optional(),
})

export type LeadDraft = z.infer<typeof leadDraftSchema>

export type LeadFixed = z.infer<typeof fixedSchema>
