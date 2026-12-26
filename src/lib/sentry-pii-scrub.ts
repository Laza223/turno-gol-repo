/**
 * PII scrubbing helpers for Sentry beforeSend (Ley 25.326 / B9 audit).
 *
 * Scrub structured fields whose names commonly carry personal data so they
 * never reach Sentry. Used by sentry.server.config.ts. Exported separately so
 * it can be unit-tested without spinning up Sentry.
 */
import { redactQueryParams } from '@/shared/lib/redact-query-params'

export const PII_KEYS: ReadonlySet<string> = new Set([
  'email',
  'phone',
  'phone_number',
  'dni',
  'mp_access_token',
  'mp_refresh_token',
  'access_token',
  'refresh_token',
  // `token` a secas: el regex viejo de `scrubQueryString` lo cubría por fuera
  // de esta lista (ver hallazgo #7) — se suma acá para que quede una sola
  // fuente y no se pierda cobertura al unificar.
  'token',
  'authorization',
  // Vínculo firmado que confirma la reserva sola (`@/shared/security/booking-intent`): viaja en el
  // `next` del magic link y vale por un turno y un email, así que no se reporta.
  'booking_intent',
  // RIVAL: el intento de sumarse atado a un email y el token con el que otro club acepta un desafío.
  'rival_intent',
  'desafio',
])

export function scrubObject(obj: unknown, depth = 0): unknown {
  if (depth > 5 || obj === null || obj === undefined) return obj
  // Por CONTENIDO y no sólo por nombre de clave (H-7): el mensaje de una
  // consulta fallida de Drizzle trae los parámetros enlazados, y llega bajo
  // claves inocentes (`error`, `message`, `value`) que ninguna lista de nombres
  // va a atrapar. El logger ya lo recorta en origen; esto cubre los eventos que
  // no pasan por él, como los `captureException` directos.
  // Y las URLs que viajan como texto (migas de navegación y de fetch, `extra`): una clave de
  // PII_KEYS en su query string se tapa igual que en `request.query_string`.
  if (typeof obj === 'string') return scrubQueryString(redactQueryParams(obj))
  if (Array.isArray(obj)) return obj.map((item) => scrubObject(item, depth + 1))
  if (typeof obj === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (PII_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]'
      } else {
        out[k] = scrubObject(v, depth + 1)
      }
    }
    return out
  }
  return obj
}

// Construido desde PII_KEYS a propósito: antes era una segunda lista a mano
// (`email|token|access_token|refresh_token`) que se desincronizó de la de
// arriba — `mp_access_token`/`mp_refresh_token`/`phone`/`phone_number`/`dni`
// estaban en PII_KEYS pero el regex nunca los reconocía (hallazgo #7, campaña
// de mutación). Una sola fuente de verdad: agregar una clave nueva a
// PII_KEYS ahora cubre objetos Y query strings.
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const PII_QUERY_PATTERN = new RegExp(
  // `\s` corta el valor: ahora este patrón también pasa por textos que no son una URL (mensajes,
  // stacks, `context_line`) y sin el corte se comía todo hasta el próximo `&` o el final.
  `([?&])(${[...PII_KEYS].map(escapeRegExp).join('|')})=[^&\\s]*`,
  'gi',
)

// Dentro de un `next=` (el callback del magic link) los vínculos firmados viajan codificados
// (`%26booking_intent%3D<token>`), y doble codificados en el `redirect_to` que `@supabase/auth-js`
// manda al pedir el enlace (`%2526booking_intent%253D<token>`). El patrón de arriba, que busca
// `?k=` / `&k=`, no ve ninguno de los dos. El token es base64url más un punto: corta en el primer
// carácter fuera de ese set.
const ENCODED_SIGNED_PARAM = /(booking_intent|rival_intent|desafio)(%3D|%253D)[\w.-]*/gi

// Links con el secreto en el PATH, no en la query: el de entrega de un complejo (quien lo tenga
// se queda con él mientras no venza), el de fichar en un club y el de un partido de RIVAL
// (`rival/cancha` es el destino del rewrite de `rival/p`; `rival/tarjeta`, su imagen). La barra
// puede venir codificada, igual que arriba: `/ingresar?next=%2Frival%2Ffichar%2F<token>`.
const SLASH = String.raw`(?:/|%2F|%252F)`
const PATH_TOKEN = new RegExp(
  `(${SLASH}(?:entrega|rival${SLASH}(?:fichar|p|cancha|tarjeta)|se-busca${SLASH}[\\w-]+${SLASH}mio)${SLASH})[\\w-]+`,
  'gi',
)

export function scrubQueryString(qs: string): string {
  return qs
    .replace(PII_QUERY_PATTERN, '$1$2=[REDACTED]')
    .replace(ENCODED_SIGNED_PARAM, '$1$2[REDACTED]')
    .replace(PATH_TOKEN, '$1[REDACTED]')
}

// Un query string SIN el `?` inicial (`token=abc&x=1`: así llega `request.query_string` y los
// atributos `url.query`/`http.query`) no lo ve `scrubQueryString`, que exige `[?&]` delante: si la
// clave sensible va primera se escapaba. Se antepone el `?` para pasar por la misma función.
function scrubBareQueryString(qs: string): string {
  return scrubQueryString(`?${qs}`).slice(1)
}

/**
 * Tapado completo de un evento antes de mandarlo al reporte de errores.
 *
 * Vive acá, y no duplicado en los dos `beforeSend`, porque el web y el de
 * workers venían tapando distinto y ninguno de los dos tocaba las migas de
 * navegación ni la excepción (H-8 de la auditoría de aislamiento del
 * 2026-09-05). Las migas incluyen lo que se escribió por consola, así que un
 * mismo texto sensible podía viajar por más de un campo del mismo evento.
 *
 * Muta el evento en el lugar, que es como los `beforeSend` ya venían operando.
 * El tipo es estructural a propósito: este módulo no importa el SDK, para poder
 * testearlo sin levantarlo.
 */
type ScrubbableEvent = {
  request?: {
    data?: unknown
    headers?: Record<string, string>
    query_string?: unknown
    url?: unknown
  }
  extra?: Record<string, unknown>
  contexts?: Record<string, unknown>
  user?: { id?: string | number } | null
  breadcrumbs?: unknown
  exception?: unknown
  /** Nombre de la ruta; cuando Next no la parametriza, es el path crudo. */
  transaction?: unknown
}

export function scrubEvent(event: ScrubbableEvent): void {
  if (event.request) {
    delete event.request.data
    if (event.request.headers) {
      const h = event.request.headers
      delete h.cookie
      delete h.Cookie
      delete h.authorization
      delete h.Authorization
      // El Referer de un pedido hecho desde `/reservar` lleva la URL con el vínculo de la reserva.
      if (h.referer) h.referer = scrubQueryString(h.referer)
      if (h.Referer) h.Referer = scrubQueryString(h.Referer)
    }
    if (typeof event.request.query_string === 'string') {
      event.request.query_string = scrubBareQueryString(event.request.query_string)
    }
    if (typeof event.request.url === 'string') {
      event.request.url = scrubQueryString(event.request.url)
    }
  }
  if (event.extra) event.extra = scrubObject(event.extra) as typeof event.extra
  if (event.contexts) event.contexts = scrubObject(event.contexts) as typeof event.contexts
  if (event.breadcrumbs) event.breadcrumbs = scrubObject(event.breadcrumbs)
  if (event.exception) event.exception = scrubObject(event.exception)
  if (typeof event.transaction === 'string') {
    event.transaction = scrubQueryString(event.transaction)
  }
  // Se conserva el id para poder rastrear; se van correo, nombre de usuario e IP.
  if (event.user) event.user = { id: event.user.id }
}

/**
 * Tapado de un SPAN (traza de rendimiento) antes de mandarlo, para `beforeSendSpan`.
 *
 * `beforeSend` no ve trazas: sin esto, el GET a `/<slug>/reservar?...&booking_intent=...`,
 * a `/verify?token=...` o con `?email=` salía con la URL entera en el nombre del span y en sus
 * atributos (`url.full`, `http.url`, `http.target`, `url.query`).
 *
 * Desde Sentry 11 las trazas viajan span por span (`traceLifecycle: 'stream'`, el default) y
 * `beforeSendTransaction` no corre más: por eso el tapado es por span y no por transacción.
 */
type ScrubbableStreamedSpan = { name: string; attributes: Record<string, unknown> }

// Atributos de span que traen solo la query, sin `?` (ver `scrubBareQueryString`).
const QUERY_ONLY_ATTRIBUTES: ReadonlySet<string> = new Set(['url.query', 'http.query'])

function scrubSpanAttributes(attributes: Record<string, unknown>): Record<string, unknown> {
  const out = scrubObject(attributes) as Record<string, unknown>
  for (const key of QUERY_ONLY_ATTRIBUTES) {
    const value = attributes[key]
    if (typeof value === 'string') out[key] = scrubBareQueryString(value)
    // Un atributo también puede llegar como `{ value, unit }`.
    else if (value && typeof value === 'object' && 'value' in value) {
      const inner = (value as { value: unknown }).value
      if (typeof inner === 'string') out[key] = { ...value, value: scrubBareQueryString(inner) }
    }
  }
  return out
}

export function scrubStreamedSpan(span: ScrubbableStreamedSpan): void {
  span.name = scrubQueryString(span.name)
  span.attributes = scrubSpanAttributes(span.attributes)
}

/**
 * Opciones que comparten los cuatro `Sentry.init` (navegador, web, edge y workers).
 *
 * Sentry 11 cambió dos defaults que acá se dejan como en la 10:
 * - `dataCollection`: sin configurarlo, la 11 manda cookies, cuerpos de request/response,
 *   consultas SQL, datos de usuario y colas. Es el baseline "como la v10" de su guía de
 *   migración (Ley 25.326: no sumar datos personales sin decidirlo).
 * - `attachStacktrace`: la 11 adjunta el stack a cada `captureMessage`, y los `logger.error`
 *   que van por `error-sink.ts` se agrupan por mensaje, no por stack.
 */
const V10_HTTP_DENY = ['forwarded', '-ip', 'remote-', 'via', '-user']

export const SENTRY_SHARED_OPTIONS = {
  attachStacktrace: false,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: { deny: V10_HTTP_DENY }, response: { deny: V10_HTTP_DENY } },
    httpBodies: [],
    urlQueryParams: { deny: V10_HTTP_DENY },
    genAI: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    graphQL: { document: false, variables: false },
  },
}
