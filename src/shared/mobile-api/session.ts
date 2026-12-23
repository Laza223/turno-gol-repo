import { z } from 'zod'

/**
 * Contrato del ingreso de la app (`/api/mobile/v1`). Lo usan el servidor (como esquema) y `mobile/`
 * (solo con `import type`). Sin alias `@/` ni imports del servidor: se compila desde los dos lados.
 *
 * Un cambio que rompe a una app ya instalada no va acá: va en una versión nueva de la API.
 */

export const requestCodeSchema = z.object({
  // El trim y las minúsculas van ANTES de validar: `z.email()` corre antes que los transforms.
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
})

export const requestCodeResponseSchema = z.object({ data: z.object({ sent: z.literal(true) }) })

export const acceptTermsSchema = z.object({ accepted: z.literal(true) })

const appPlayerSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  firstName: z.string(),
  /** Vacío hasta que lo carga en su primera reserva. */
  lastName: z.string(),
  phone: z.string().nullable(),
  /** `false`: antes de reservar o guardar un favorito hay que pedirle que acepte los términos. */
  termsAccepted: z.boolean(),
})

export const sessionResponseSchema = z.object({ data: z.object({ player: appPlayerSchema }) })

/** Códigos de `error.code` que la app distingue. El resto se muestra con su `message`. */
export type AppAuthErrorCode =
  /** No hay sesión o venció: volver a ingresar. */
  | 'AUTH_REQUIRED'
  /** No se pudo comprobar la sesión. NO cerrar la sesión: reintentar. */
  | 'AUTH_UNAVAILABLE'
  /** Ingresó pero falta `POST /session`. */
  | 'PLAYER_REQUIRED'
  /** El mail es de una cuenta de complejo o de TurnoGol. */
  | 'ACCOUNT_CONFLICT'
  | 'TERMS_REQUIRED'

export type RequestCodeInput = z.input<typeof requestCodeSchema>
export type AcceptTermsInput = z.input<typeof acceptTermsSchema>
export type AppPlayer = z.infer<typeof appPlayerSchema>
export type SessionResponse = z.infer<typeof sessionResponseSchema>
