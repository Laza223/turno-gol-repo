import { z } from 'zod'
import {
  wizardPricesSchema,
  wizardProfileSchema,
  wizardScheduleSchema,
} from '@/modules/onboarding/onboarding.schema'

export const referenceSchema = z.string().trim().min(8).max(80)

/** Lo que llega: JSON en snake_case y centavos, como toda la API. Lo valida cada paso del alta. */
export const setterDraftSchema = z
  .object({
    reference: referenceSchema,
    name: z.string(),
    address: z.string(),
    city: z.string(),
    province: z.string(),
    owner_email: z.string(),
    open_hour: z.number(),
    close_hour: z.number(),
    cut_hour: z.number().optional(),
    courts: z.array(
      z.object({
        format: z.number(),
        count: z.number(),
        day_price: z.number(),
        night_price: z.number().optional(),
      }),
    ),
    booking_intake: wizardProfileSchema.shape.bookingIntake,
    has_fixed_teams: z.boolean(),
    canteen_enabled: z.boolean(),
  })
  .transform((body) => ({
    reference: body.reference,
    name: body.name,
    address: body.address,
    city: body.city,
    province: body.province,
    ownerEmail: body.owner_email,
    schedule: { openHour: body.open_hour, closeHour: body.close_hour },
    prices: {
      formats: body.courts.map((c) => ({
        format: c.format,
        count: c.count,
        dayPrice: c.day_price,
        ...(c.night_price !== undefined && { nightPrice: c.night_price }),
      })),
      ...(body.cut_hour !== undefined && { cutHour: body.cut_hour }),
    },
    profile: {
      bookingIntake: body.booking_intake,
      hasFixedTeams: body.has_fixed_teams,
      canteenEnabled: body.canteen_enabled,
    },
  }))
  .pipe(
    z.object({
      reference: z.string(),
      name: z.string(),
      address: z.string(),
      city: z.string(),
      province: z.string(),
      ownerEmail: z.string(),
      schedule: wizardScheduleSchema,
      prices: wizardPricesSchema,
      profile: wizardProfileSchema,
    }),
  )

export type SetterDraftInput = z.infer<typeof setterDraftSchema>
