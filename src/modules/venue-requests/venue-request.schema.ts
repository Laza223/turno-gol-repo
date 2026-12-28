import { z } from 'zod'

const CTRL = /\p{Cc}/u
const INSTAGRAM_RE = /^[A-Za-z0-9._]{1,30}$/

const textField = (label: string) =>
  z
    .string()
    .trim()
    .min(2, `Escribí ${label}.`)
    .max(60, `${label} es muy largo (máximo 60 caracteres).`)
    .refine((v) => !CTRL.test(v), `Escribí ${label} sin caracteres raros.`)

const optionalInstagram = z
  .string()
  .optional()
  .transform((raw) => {
    const cleaned = (raw ?? '').trim().replace(/^@+/, '')
    return cleaned.length > 0 ? cleaned : null
  })
  .refine(
    (v) => v === null || INSTAGRAM_RE.test(v),
    'El Instagram solo puede tener letras, números, puntos y guion bajo.',
  )

/**
 * Pedido público de "¿Tu complejo favorito no está?" desde /para-jugadores.
 * Sin datos de personas (Ley 25.326): solo nombre del complejo, localidad y @instagram opcional.
 */
export const publicVenueRequestSchema = z.object({
  venueName: textField('el nombre del complejo'),
  city: textField('la localidad'),
  instagram: optionalInstagram,
})

export type PublicVenueRequestInput = z.infer<typeof publicVenueRequestSchema>
