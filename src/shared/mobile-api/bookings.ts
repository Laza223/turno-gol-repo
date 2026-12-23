import { z } from 'zod'

/**
 * Contrato de "Mis reservas" y favoritos: exige sesión. Mismas reglas que `session.ts`. Plata en
 * centavos de ARS; `priceCents` en `null` = el complejo oculta sus precios. La seña y la devolución
 * de una reserva propia se muestran igual: es plata del jugador.
 */

const appBookingSchema = z.object({
  id: z.uuid(),
  /** El código que el jugador le dice al complejo. */
  code: z.string(),
  /** `booking_status` de la base. La app muestra `statusLabel`; esto es para elegir ícono y color. */
  status: z.string(),
  statusLabel: z.string(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  /** Día en que se juega de verdad (no el operativo): "Hoy", "Mañana" o "Vie 25/12". */
  dayLabel: z.string(),
  /** "23:00 a 00:00". */
  timeLabel: z.string(),
  /** El turno ya terminó: no se cancela ni se comparte. */
  ended: z.boolean(),
  /** Turno fijo semanal: lo maneja el complejo. */
  fixed: z.boolean(),
  court: z.object({ name: z.string(), format: z.number().int() }),
  complex: z.object({
    slug: z.string(),
    name: z.string(),
    address: z.string(),
    directionsUrl: z.string().nullable(),
    phone: z.string(),
    /** Link listo para abrir el chat. `null` = no hay un número al que escribirle. */
    whatsappUrl: z.string().nullable(),
  }),
  priceCents: z.number().int().nullable(),
  /** `null` = la reserva no lleva seña. */
  deposit: z
    .object({
      amountCents: z.number().int(),
      paid: z.boolean(),
      /**
       * Solo con la seña pendiente. `open`: se puede pagar. `processing`: hay un pago en curso, no
       * ofrecer otro. `unavailable`: el complejo no puede cobrar ahora. `closed`: se venció.
       */
      payState: z.enum(['open', 'processing', 'unavailable', 'closed']).nullable(),
    })
    .nullable(),
  /** Qué pasa si cancela AHORA. `null` = ya no se puede cancelar. */
  cancellation: z
    .object({
      outcome: z.enum(['no_deposit', 'refund', 'no_refund']),
      /** Seña que se devuelve o se pierde; 0 sin seña paga. */
      amountCents: z.number().int(),
      /** Aviso de cancelación tardía o de último momento, listo para mostrar. */
      warning: z.string().nullable(),
    })
    .nullable(),
  /** Mensaje para el grupo. `null` = no corresponde compartir. */
  shareText: z.string().nullable(),
  /** `null` = no hay devolución en juego. La devolución la hace el complejo, no TurnoGol. */
  refund: z
    .object({
      amountCents: z.number().int(),
      state: z.enum(['pending', 'settled']),
      method: z.enum(['mercadopago', 'cash', 'transfer', 'other']).nullable(),
    })
    .nullable(),
})

export const playerBookingsResponseSchema = z.object({
  data: z.object({
    bookings: z.array(appBookingSchema),
    total: z.number().int().nonnegative(),
    /** Turnos por jugar, sin importar la pestaña pedida. */
    upcoming: z.number().int().nonnegative(),
    /** `null` = no hay más. */
    nextPage: z.number().int().nullable(),
  }),
})

// ─── Favoritos ──────────────────────────────────────────────────────────────

export const favoritesResponseSchema = z.object({
  data: z.object({
    favorites: z.array(
      z.object({
        complexId: z.uuid(),
        slug: z.string(),
        name: z.string(),
        city: z.string(),
        province: z.string(),
        logoUrl: z.string().nullable(),
        coverUrl: z.string().nullable(),
        fromPriceCents: z.number().int().nullable(),
      }),
    ),
  }),
})

export const favoriteResponseSchema = z.object({
  data: z.object({ complexId: z.uuid(), favorite: z.boolean() }),
})

export type AppBooking = z.infer<typeof appBookingSchema>
export type PlayerBookingsResponse = z.infer<typeof playerBookingsResponseSchema>
export type FavoritesResponse = z.infer<typeof favoritesResponseSchema>
export type FavoriteResponse = z.infer<typeof favoriteResponseSchema>
