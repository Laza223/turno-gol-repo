import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { withPlayerContext } from '@/shared/db/client'
import { players } from '@/shared/db/schema'
import { parsePhone } from '@/modules/abonados/abonado-import.parse'

const NAME_MAX = 40

// Letras (con tildes y ñ), espacios, apóstrofo, guion y punto ("D'Angelo", "Juan B."). Sin dígitos
// ni emojis: el nombre es para que el complejo sepa quién es, no un usuario.
const NAME_CHARS_RE = /^[\p{L}][\p{L}\s'’.-]*$/u

function nameField(label: string) {
  return (
    z
      .string()
      // NFC: un "José" pegado de una nota puede venir con la tilde aparte (NFD) y la regex lo
      // rechazaba aunque son letras.
      .transform((v) => v.normalize('NFC').trim())
      .pipe(
        z
          .string()
          .min(1, `Completá tu ${label}.`)
          .refine(
            (v) => v.replace(/[^\p{L}]/gu, '').length >= 2,
            `Tu ${label} tiene que tener al menos 2 letras.`,
          )
          .refine((v) => v.length <= NAME_MAX, `Máximo ${NAME_MAX} caracteres.`)
          .refine((v) => NAME_CHARS_RE.test(v), `Tu ${label} solo puede tener letras.`)
          .transform((v) => v.replace(/\s+/g, ' ')),
      )
  )
}

/**
 * Nombre de verdad del jugador: "Nombre o apodo" + "Apellido", los dos obligatorios. Hasta el
 * 2026-12-04 el ingreso con mail inventaba el nombre con la parte local del correo (`nameFromEmail`)
 * y el complejo veía "Boca" o "Juanperez" sin saber quién era.
 */
export const playerNameSchema = z.object({
  firstName: nameField('nombre'),
  lastName: nameField('apellido'),
})

/**
 * Teléfono opcional del mismo paso. Vacío es `null`. Lo demás pasa por el mismo `parsePhone` del
 * alta e importación de fijos: acepta paréntesis, puntos y guiones ("(011) 15-2345-6789"), toma
 * Argentina si no hay código de país y deja `+54 <nacional>`.
 */
export const optionalPlayerPhone = z
  .string()
  .optional()
  .transform((v, ctx) => {
    const raw = (v ?? '').trim()
    if (!raw) return null
    const parsed = parsePhone(raw)
    if (!parsed.ok) {
      ctx.addIssue({ code: 'custom', message: 'El teléfono no parece completo.' })
      return z.NEVER
    }
    return parsed.value
  })

/**
 * Se le pide el nombre a quien no tiene apellido: así quedan todos los que entraron con mail antes
 * de este cambio, y los de Google cuyo perfil no trae apellido. Se pide una sola vez: al guardarlo
 * ya tiene apellido.
 */
export function needsPlayerName(lastName: string | null | undefined): boolean {
  return (lastName ?? '').trim() === ''
}

export async function getPlayerLastName(playerId: string): Promise<string | null> {
  const rows = await withPlayerContext(playerId, (tx) =>
    tx
      .select({ lastName: players.lastName })
      .from(players)
      .where(eq(players.id, playerId))
      .limit(1),
  )
  return rows[0]?.lastName ?? null
}

/**
 * Guarda nombre, apellido y (si vino) teléfono. Un teléfono vacío no borra uno ya guardado.
 * Devuelve `false` si no encontró la fila.
 */
export async function updatePlayerName(
  playerId: string,
  data: { firstName: string; lastName: string; phone: string | null },
): Promise<boolean> {
  const updated = await withPlayerContext(playerId, (tx) =>
    tx
      .update(players)
      .set({
        firstName: data.firstName,
        lastName: data.lastName,
        ...(data.phone ? { phone: data.phone } : {}),
      })
      .where(eq(players.id, playerId))
      .returning({ id: players.id }),
  )
  return updated.length > 0
}
