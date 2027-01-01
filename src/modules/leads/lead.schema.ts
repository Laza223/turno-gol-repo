import { z } from 'zod'
import { referralCodeSchema } from '@/modules/referrals/referral.schema'

/** Cantidad de canchas tal como se toca: 1 a 7 (lista publicada) u "8+" (cotización). */
export const COURT_BUCKETS = ['1', '2', '3', '4', '5', '6', '7', '8+'] as const

export type LeadCourtBucket = (typeof COURT_BUCKETS)[number]

/** Cómo lleva los turnos hoy: define la primera respuesta en WhatsApp. */
const CURRENT_SYSTEMS = ['cuaderno', 'excel_whatsapp', 'otro_sistema'] as const

export type LeadCurrentSystem = (typeof CURRENT_SYSTEMS)[number]

/** Bloque desde donde abrió el modal de WhatsApp (para medir qué sección convierte). */
const LEAD_ENTRY_SOURCES = [
  'hero',
  'demo',
  'precio',
  'sticky',
  'cierre',
  'header',
  'footer',
  'precios',
  'armar',
  'otro',
] as const

export type LeadEntrySource = (typeof LEAD_ENTRY_SOURCES)[number]

/** Estado de seguimiento interno del SuperAdmin. */
export const LEAD_ADMIN_STATUSES = ['new', 'contacted', 'converted', 'discarded'] as const

export type LeadAdminStatus = (typeof LEAD_ADMIN_STATUSES)[number]

/**
 * De dónde llegó, tal como va en `?o=`. Una sola marca: `ig`, Instagram. Es cerrado porque la
 * dirección es input no confiable. De qué video vino se sabe por la palabra que comentó allá.
 */
const LEAD_ORIGIN = 'ig'

const complexNameSchema = z.string().trim().min(1).max(120)

/** Token generado en el navegador para actualizar el mismo interesado sin duplicar filas. */
const sessionTokenSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{24,128}$/)

/**
 * Borrador persistido en `localStorage` para recordar canchas, sistema, nombre y origen entre
 * páginas (`/para-complejos`, `/precios`). Todo es opcional porque el storage no es confiable.
 */
export const leadDraftSchema = z.object({
  courts: z.enum(COURT_BUCKETS).optional(),
  currentSystem: z.enum(CURRENT_SYSTEMS).optional(),
  complexName: complexNameSchema.optional(),
  origin: z.literal(LEAD_ORIGIN).optional(),
  demoInteracted: z.boolean().optional(),
})

export type LeadDraft = z.infer<typeof leadDraftSchema>

const optionalTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))

/** Payload que manda el modal de pre-alta a `/api/public/leads`. */
export const leadCapturePayloadSchema = z
  .object({
    sessionToken: sessionTokenSchema,
    courts: z.enum(COURT_BUCKETS).optional(),
    currentSystem: z.enum(CURRENT_SYSTEMS).optional(),
    complexName: optionalTrimmedString(120),
    origin: z.literal(LEAD_ORIGIN).optional(),
    entrySource: z.enum(LEAD_ENTRY_SOURCES).optional(),
    referralCode: optionalTrimmedString(32).transform((v) =>
      v ? referralCodeSchema.safeParse(v).data : undefined,
    ),
    demoInteracted: z.boolean().optional(),
    whatsappClicked: z.boolean().optional(),
  })
  .refine(
    (v) => Boolean(v.courts || v.currentSystem || v.complexName || v.whatsappClicked),
    'Al menos un dato del complejo o el clic de WhatsApp es obligatorio.',
  )

export type LeadCapturePayload = z.infer<typeof leadCapturePayloadSchema>
