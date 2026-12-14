import { z } from 'zod'

const name = (label: string) =>
  z.string().trim().min(1, `Escribí el ${label}.`).max(60, 'Máximo 60 caracteres.')

/** Alta de un vendedor desde /super-admin/vendedores. Sin notas: nunca texto libre sobre personas. */
export const createSellerSchema = z.object({
  firstName: name('nombre'),
  lastName: name('apellido'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ message: 'Escribí un mail válido.' })),
})

export type CreateSellerInput = z.infer<typeof createSellerSchema>
