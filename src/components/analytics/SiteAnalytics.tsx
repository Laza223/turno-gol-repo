'use client'

import { Analytics, type BeforeSendEvent } from '@vercel/analytics/next'

// Vercel Web Analytics (decisión 2026-11-08: medir la web pública, la
// calculadora y las landings). En Pro cada evento se cobra, así que el panel
// del staff y el super-admin no se miden: son las páginas que más se navegan y
// no son marketing. Una ruta nueva del panel que no esté acá solo suma eventos.
const EXCLUDED_PREFIXES = [
  // Panel del complejo: carpetas de `src/app/(admin)`.
  '/abonados',
  '/analiticas',
  '/caja',
  '/canchas',
  '/dashboard',
  '/deudas',
  '/grilla',
  '/jugadores',
  '/metricas',
  '/reportes',
  '/reservas',
  '/settings',
  '/staff',
  '/torneos',
  '/super-admin',
  '/vendedor',
  '/select-tenant',
  '/mock-mp',
  // Auth con tokens y callbacks.
  '/api',
  '/reset-password',
  '/verify',
]

const UUID_SEGMENT = /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi

// Links cuyo último tramo da acceso a algo (entregar un complejo, fichar en un
// club, sumarse a un partido): quien lo tenga, entra. La visita se mide igual,
// sin el secreto. `rival/cancha` es el destino del rewrite de `rival/p`.
const SECRET_PATH = /^\/(entrega|rival\/fichar|rival\/p|rival\/cancha)\/[^/]+/i

// El link privado de quien pidió un aviso "Se busca": con él se cierra y se saca su número.
const REQUESTER_PATH = /(\/se-busca\/[^/]+\/mio)\/[^/]+/i

// Sin query string ni hash: el magic link, el reset y los retornos de pago
// llevan tokens ahí. En el path, los ids de reservas se reemplazan por `:id` y
// los links con secreto por `:token`.
function redact(event: BeforeSendEvent): BeforeSendEvent | null {
  const url = new URL(event.url)
  const excluded = EXCLUDED_PREFIXES.some(
    (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
  )
  if (excluded) return null
  url.search = ''
  url.hash = ''
  url.pathname = url.pathname
    .replace(SECRET_PATH, '/$1/:token')
    .replace(REQUESTER_PATH, '$1/:token')
    .replace(UUID_SEGMENT, '/:id')
  return { ...event, url: url.toString() }
}

export function SiteAnalytics() {
  return <Analytics beforeSend={redact} />
}
