import { z } from 'zod'
import { COURT_FORMATS } from '@/modules/courts/court.schema'
import { wizardScheduleSchema } from '@/modules/onboarding/onboarding.schema'

/** Pasos de la experiencia de venta, en orden. */
export const LEAD_STEPS = [
  'entrada',
  'mensajes',
  'canchas',
  'horario',
  'nombre',
  'noche',
  'cierre',
] as const

export type LeadStep = (typeof LEAD_STEPS)[number]

/** Cantidad de canchas tal como se toca: 1 a 7 (la lista de precios) u "8+" (cotización). */
export const COURT_BUCKETS = ['1', '2', '3', '4', '5', '6', '7', '8+'] as const

const courtBucket = z.enum(COURT_BUCKETS)

const courtFormat = z
  .number()
  .int()
  .refine((v) => (COURT_FORMATS as readonly number[]).includes(v), 'Formato inválido')

const formats = z
  .array(courtFormat)
  .min(1)
  .max(COURT_FORMATS.length)
  .refine((list) => new Set(list).size === list.length, 'Formato repetido')

const complexName = z.string().trim().min(2).max(100)

/**
 * Borrador de la experiencia. Cada bloque se valida por separado (el storage es input no
 * confiable), así que todos son opcionales acá y la completitud la decide `firstIncompleteStep`.
 */
export const leadDraftSchema = z.object({
  pain: z.enum(['siempre', 'a-veces']).optional(),
  courts: courtBucket.optional(),
  formats: formats.optional(),
  schedule: wizardScheduleSchema.optional(),
  name: complexName.optional(),
  /** Tocó "Ahora no" en el nombre: el nombre es opcional para no abrir el teclado a la fuerza. */
  nameSkipped: z.boolean().optional(),
  nightSeen: z.boolean().optional(),
})

export type LeadDraft = z.infer<typeof leadDraftSchema>
