// Lo que se hace con el token de la propia persona, sin cookies ni la llave de administrador.
import { randomBytes } from 'node:crypto'

/**
 * ¿La sesión se abrió con contraseña? Lo dice `amr`, que se conserva al refrescar el token. Sin
 * `amr` legible lanza: ante la duda no se sigue. No valida la firma: el token tiene que venir
 * recién emitido o ya comprobado contra GoTrue.
 */
export function openedWithPassword(accessToken: string): boolean {
  const encoded = accessToken.split('.')[1] ?? ''
  const payload: unknown = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
  const amr = payload && typeof payload === 'object' && 'amr' in payload ? payload.amr : null
  if (!Array.isArray(amr)) throw new Error('El token no dice cómo se abrió la sesión')
  return amr.some((entry: unknown) =>
    Boolean(entry && typeof entry === 'object' && 'method' in entry && entry.method === 'password'),
  )
}

/**
 * Deja la cuenta sin una contraseña conocida por nadie. Va con la sesión de la persona: GoTrue
 * conserva esa y cierra las demás, mientras que con la llave de administrador cierra todas, también
 * la de quien está entrando.
 */
export async function discardPassword(accessToken: string): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anon) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY required')
  }
  const res = await fetch(`${url}/auth/v1/user`, {
    method: 'PUT',
    headers: {
      apikey: anon,
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
    // El sufijo cumple cualquier exigencia de tipos de caracteres que tenga el proyecto.
    body: JSON.stringify({ password: `${randomBytes(32).toString('base64url')}aA1!` }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) {
    // Solo el código de GoTrue: el cuerpo puede traer datos de la cuenta.
    const body: unknown = await res.json().catch(() => null)
    const code =
      body && typeof body === 'object' && 'error_code' in body
        ? String(body.error_code)
        : 'sin código'
    throw new Error(`No se pudo descartar la contraseña: ${res.status} ${code}`)
  }
}
