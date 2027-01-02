import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { captureMessage } from '@/lib/sentry'

// Un fallo sostenido de GoTrue haría caer TODAS las requests en el catch, así
// que se deduplica a un evento por ventana. Mismo patrón que el alerting de
// Upstash en src/shared/rate-limit/apply.ts:20-38: estado por isolate, que
// alcanza — una caída real aparece igual desde cada instancia.
const ALERT_COOLDOWN_MS = 60_000
const REFRESH_WINDOW_SECONDS = 5 * 60
const REFRESH_TIMEOUT_MS = 3_000
let lastAlertAt = 0

const AUTH_COOKIE_RE = /^(sb-.+-auth-token)(?:\.(\d+))?$/

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder().decode(bytes)
}

function parseSessionCookieJson(raw: string): unknown {
  if (raw.startsWith('base64-')) {
    return JSON.parse(decodeBase64Url(raw.slice('base64-'.length)))
  }
  try {
    return JSON.parse(raw)
  } catch {
    return JSON.parse(decodeURIComponent(raw))
  }
}

/**
 * Pista heurística basada únicamente en el `exp` del JWT almacenado en las
 * cookies de Supabase para decidir si hace falta llamar a GoTrue desde el
 * middleware y rotar cookies.
 *
 * IMPORTANTE: esto NUNCA es una validación de autorización. Todas las rutas
 * protegidas siguen validando la sesión real en servidor vía
 * `extractRealAuthUser()` (`supabase.auth.getUser()`).
 *
 * Fail-safe hacia refresco (`true`): si el formato no se reconoce, falta `exp`
 * o la cookie está corrupta, dejamos que GoTrue decida.
 */
export function shouldRefreshSessionFromCookies(
  cookies: { name: string; value: string }[],
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  const groups = new Map<string, { exact?: string; chunks: { index: number; value: string }[] }>()
  for (const cookie of cookies) {
    const match = AUTH_COOKIE_RE.exec(cookie.name)
    if (!match) continue
    const base = match[1]!
    let group = groups.get(base)
    if (!group) {
      group = { chunks: [] }
      groups.set(base, group)
    }
    if (match[2] === undefined) {
      group.exact = cookie.value
    } else {
      group.chunks.push({ index: Number(match[2]), value: cookie.value })
    }
  }

  if (groups.size === 0) return false

  const [, group] = groups.entries().next().value!
  let raw: string
  if (group.exact) {
    // Igual que combineChunks() en @supabase/ssr: si existe cookie exacta no vacía, gana.
    raw = group.exact
  } else {
    group.chunks.sort((a, b) => a.index - b.index)
    if (group.chunks.length === 0) return false
    // Exige secuencia contigua desde .0: un hueco o inicio distinto indica escritura parcial.
    for (let i = 0; i < group.chunks.length; i++) {
      if (group.chunks[i]!.index !== i) return true
    }
    raw = group.chunks.map((c) => c.value).join('')
  }
  if (!raw) return false

  try {
    const parsed = parseSessionCookieJson(raw)
    const accessToken = Array.isArray(parsed)
      ? parsed[0]
      : parsed && typeof parsed === 'object'
        ? (parsed as Record<string, unknown>).access_token
        : null
    if (typeof accessToken !== 'string') return true
    const parts = accessToken.split('.')
    if (parts.length < 2 || !parts[1]) return true
    const payload = JSON.parse(decodeBase64Url(parts[1])) as { exp?: unknown }
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return true
    return payload.exp - nowSec <= REFRESH_WINDOW_SECONDS
  } catch {
    return true
  }
}

function getUserWithTimeout(
  supabase: ReturnType<typeof createServerClient>,
  timeoutMs: number,
): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Session refresh timeout')), timeoutMs)
  })
  return Promise.race([supabase.auth.getUser(), timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer)
  })
}

function reportRefreshFailure(err: unknown): void {
  // El aviso NUNCA puede romper el refresco: se traga cualquier cosa que tire
  // Sentry. Pero el fallo no puede quedar mudo: un refresco que falla en
  // silencio es exactamente la clase de bug que este archivo vino a cerrar.
  try {
    const now = Date.now()
    if (now - lastAlertAt < ALERT_COOLDOWN_MS) return
    lastAlertAt = now
    captureMessage('Session refresh failed in middleware', {
      level: 'warning',
      extra: { error: err instanceof Error ? err.message : String(err) },
    })
  } catch {
    /* noop */
  }
}

/**
 * Renueva el par access/refresh token de Supabase y propaga las cookies nuevas.
 *
 * Por qué existe: `jwt_expiry` son 3600s y `enable_refresh_token_rotation` está
 * en true, así que cuando el access token vence, la primera lectura de sesión
 * dispara la rotación y GoTrue invalida el refresh token viejo en ese mismo
 * acto. Si la cookie nueva no se persiste, el navegador se queda con una
 * credencial ya muerta y la sesión no vuelve más: hay que loguearse de nuevo.
 * Los Server Components NO pueden escribir cookies (ver el catch de
 * `cookieAdapter` en ./server.ts), y son la puerta de todos los layouts, así
 * que el middleware es el único contexto que puede escribirlas para una ruta
 * de UI. Detalle: docs/tecnico/seguridad.md
 *
 * Qué NO hace, a propósito: no lee roles, no autoriza, no redirige y nunca
 * falla hacia cerrado. Los layouts siguen siendo la única puerta. El peor caso
 * de un bug acá es volver al comportamiento previo, no dejar a nadie afuera.
 */
export async function refreshSessionCookies(
  req: NextRequest,
  requestHeaders: Headers,
): Promise<NextResponse> {
  let res = NextResponse.next({ request: { headers: requestHeaders } })

  // Interruptor de emergencia: apaga SOLO el refresco, conservando el resto del
  // middleware y el adaptador de cookies. Se activa con una variable de entorno
  // (redeploy del build existente, sin recompilar) porque el sistema de feature
  // flags del repo lee de la base y no es viable acá.
  if (process.env.SESSION_REFRESH_DISABLED === '1') return res

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anon) return res

  // Pista por `exp` del JWT (nunca autorización): sin cookies o con token vigente
  // por más de REFRESH_WINDOW_SECONDS, evitamos un viaje HTTPS a GoTrue en cada
  // navegación. El RSC sigue validando la sesión real vía `extractRealAuthUser()`.
  if (!shouldRefreshSessionFromCookies(req.cookies.getAll())) return res

  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (cookiesToSet) => {
        // 1. Mutar el REQUEST. Sin esto, el Server Component de abajo lee la
        //    cookie vieja (ya vencida, con el refresh token invalidado por la
        //    rotación) y `extractRealAuthUser` devuelve null pese a que el
        //    refresco salió bien.
        //    Para los valores vacíos hay que BORRAR, no setear string vacío: un
        //    fragmento vacío se concatena igual al leer y reproduce el bug de
        //    credencial corrupta, movido de lugar.
        for (const { name, value } of cookiesToSet) {
          if (value === '') req.cookies.delete(name)
          else req.cookies.set(name, value)
        }
        requestHeaders.set(
          'cookie',
          req.cookies
            .getAll()
            .map((c) => `${c.name}=${c.value}`)
            .join('; '),
        )
        // 2. Rehacer la respuesta sobre el request ya mutado.
        res = NextResponse.next({ request: { headers: requestHeaders } })
        // 3. Set-Cookie al navegador. `options` trae maxAge:0 en los fragmentos
        //    sobrantes: acá es donde se podan los huérfanos de una sesión
        //    anterior.
        for (const { name, value, options } of cookiesToSet) {
          res.cookies.set(name, value, options)
        }
      },
    },
  })

  try {
    // Dispara la rotación si el access token venció o está por vencer, con
    // timeout acotado para no colgar la navegación si GoTrue tarda. El
    // resultado no se usa: la identidad la resuelve el layout con `extractAuthUser`.
    await getUserWithTimeout(supabase, REFRESH_TIMEOUT_MS)
  } catch (err) {
    // Fail-open duro: GoTrue caído no puede tirar abajo el panel entero. La
    // request sigue con las cookies que haya y el layout decide como siempre.
    // Pero queda registrado: un refresco que falla siempre y en silencio es el
    // bug que estamos cerrando.
    reportRefreshFailure(err)
  }
  return res
}
