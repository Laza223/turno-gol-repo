import { z } from 'zod'

// "Pedí tu cancha". La base vuelve a validar lo mismo (CHECK de `rival_venue_requests`).
const name = (field: string) =>
  z
    .string()
    .trim()
    .min(2, `Escribí ${field}.`)
    .max(60, `Acortá ${field}.`)
    .regex(/^[^\p{Cc}]*$/u, `Revisá ${field}.`)

export const venueRequestSchema = z.object({
  venueName: name('el complejo'),
  city: name('la localidad'),
  instagram: z
    .string()
    .trim()
    .transform((v) => v.replace(/^@+/, ''))
    .pipe(
      z.string().regex(/^[A-Za-z0-9._]{0,30}$/, 'Revisá el Instagram: va solo el usuario.'),
    ),
  frequency: z.enum(['weekly', 'sometimes']),
})
