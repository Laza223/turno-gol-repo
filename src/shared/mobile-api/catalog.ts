import { z } from 'zod'

/**
 * Contrato de lo que se ve sin cuenta en la app: buscar complejos, la ficha y los horarios. Mismas
 * reglas que `session.ts`: sin alias `@/`, sin código del servidor y sin cambios que rompan `v1`.
 *
 * Plata en centavos de ARS; `null` = el complejo oculta sus precios o no hay precio. Los textos de
 * día y hora ya vienen armados: la app no calcula fechas.
 */

const dayStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

/** Un día para elegir. `date` es el día operativo: se manda tal cual al pedir horarios y reservar. */
const appDaySchema = z.object({
  date: dayStr,
  /** "Hoy", "Mañana" o "Vie 25/12". */
  label: z.string(),
})

const ratingSchema = z.object({ average: z.number(), count: z.number().int().positive() })

// ─── GET /complexes ─────────────────────────────────────────────────────────

const complexCardSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  address: z.string(),
  city: z.string(),
  province: z.string(),
  logoUrl: z.string().nullable(),
  /** Portada o, si no tiene, fotos de sus canchas. Puede venir vacío. */
  photos: z.array(z.string()),
  /** `false`: la ficha se ve, pero no se reserva online. */
  onlineBooking: z.boolean(),
  fromPriceCents: z.number().int().nullable(),
  fromPricePerPlayerCents: z.number().int().nullable(),
  /** `null` = todavía sin reseñas. */
  rating: ratingSchema.nullable(),
  distanceKm: z.number().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  /** Tamaños de cancha: 5 = Fútbol 5. */
  formats: z.array(z.number().int()),
  /**
   * Horarios libres del día pedido. `null` = no se sabe o no reserva online: no decir nada.
   * `times` vacío = no le queda ninguno.
   */
  freeSlots: z
    .object({ times: z.array(z.string()), more: z.number().int().nonnegative() })
    .nullable(),
})

export const searchComplexesResponseSchema = z.object({
  data: z.object({
    day: appDaySchema,
    complexes: z.array(complexCardSchema),
    total: z.number().int().nonnegative(),
    /** Para pedir la página siguiente. `null` = no hay más. */
    nextOffset: z.number().int().nullable(),
    /** La localidad pedida no tiene complejos y estos son los más cercanos. */
    nearby: z.boolean(),
  }),
})

// ─── GET /cities ────────────────────────────────────────────────────────────

export const citiesResponseSchema = z.object({
  data: z.object({
    cities: z.array(
      z.object({ city: z.string(), province: z.string(), count: z.number().int().positive() }),
    ),
  }),
})

// ─── GET /complexes/[slug] ──────────────────────────────────────────────────

const courtSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  surface: z.string(),
  covered: z.boolean(),
  lighting: z.boolean(),
  format: z.number().int(),
  photos: z.array(z.string()),
  fromPriceCents: z.number().int().nullable(),
})

export const complexResponseSchema = z.object({
  data: z.object({
    complex: z.object({
      id: z.uuid(),
      slug: z.string(),
      name: z.string(),
      description: z.string().nullable(),
      logoUrl: z.string().nullable(),
      coverUrl: z.string().nullable(),
      address: z.string(),
      city: z.string(),
      province: z.string(),
      latitude: z.number().nullable(),
      longitude: z.number().nullable(),
      directionsUrl: z.string().nullable(),
      phone: z.string(),
      /** Link listo para abrir el chat. `null` = no hay un número al que escribirle. */
      whatsappUrl: z.string().nullable(),
      /** Claves de lo que tiene: "duchas", "bar"… */
      amenities: z.array(z.string()),
      rating: ratingSchema.nullable(),
      /** Una fila por día, de lunes a domingo. `text`: "08:00 a 00:00" o "Cerrado". */
      hours: z.array(z.object({ day: z.string(), text: z.string() })),
      courts: z.array(courtSchema),
      booking: z.object({
        online: z.boolean(),
        /** Días que se pueden reservar, en orden. Vacío si `online` es `false`. */
        days: z.array(appDaySchema),
        requiresDeposit: z.boolean(),
        depositPercentage: z.number(),
        /** Horas de anticipación con las que cancelar devuelve la seña. */
        cancellationHoursBefore: z.number(),
        /** 0 = cancelar tarde no tiene consecuencia. */
        lateCancelHours: z.number(),
        acceptsCash: z.boolean(),
        acceptsTransfer: z.boolean(),
        pricesHidden: z.boolean(),
      }),
    }),
  }),
})

// ─── GET /complexes/[slug]/availability?date= ───────────────────────────────

const appSlotSchema = z.object({
  /** "23:00". Con `date` y la cancha identifica el turno al reservar. */
  time: z.string(),
  /** "00:00": la hora de fin como se muestra. */
  endTime: z.string(),
  /** Instantes reales. En un complejo que cierra de madrugada caen en el día siguiente a `date`. */
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  /** `held`: otro jugador está pagando la seña; puede volver a liberarse en `heldUntil`. */
  status: z.enum(['free', 'occupied', 'held', 'past']),
  priceCents: z.number().int().nullable(),
  heldUntil: z.iso.datetime().nullable(),
})

export const availabilityResponseSchema = z.object({
  data: z.object({
    day: appDaySchema,
    courts: z.array(
      courtSchema
        .pick({ id: true, name: true, surface: true, covered: true, lighting: true, format: true })
        .extend({ slots: z.array(appSlotSchema) }),
    ),
  }),
})

export type ComplexCard = z.infer<typeof complexCardSchema>
export type SearchComplexesResponse = z.infer<typeof searchComplexesResponseSchema>
export type CitiesResponse = z.infer<typeof citiesResponseSchema>
export type ComplexResponse = z.infer<typeof complexResponseSchema>
export type AvailabilityResponse = z.infer<typeof availabilityResponseSchema>
