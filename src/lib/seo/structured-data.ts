import { SITE_NAME, SITE_URL, absoluteUrl, DEFAULT_OG_IMAGE } from './metadata'
import { contactInstagramUrl, CONTACT_EMAIL, CONTACT_WHATSAPP_DISPLAY } from '@/lib/contact'
import { TRIAL_DAYS } from '@/shared/constants'
import type { PublicTenant } from '@/modules/tenants/public.service'
import type { OpeningHours } from '@/modules/tenants/tenant.types'

/**
 * Identificador fijo de la entidad TurnoGol. Todos los nodos que hablan de la empresa
 * apuntan acá, así buscadores e IAs entienden que es UNA sola entidad (y no la
 * confunden con otra de nombre parecido).
 */
const ORG_ID = `${SITE_URL}/#org`

/**
 * La frase media del plan SEO (`docs/tecnico/seo-tecnico.md` §3): va igual en todos lados.
 * Solo nombra funciones que están en producción.
 */
const ENTITY_DESCRIPTION =
  'Sistema de gestión para complejos de fútbol: turnos fijos, cobro por equipo, caja y buffet, y reservas online 24/7. Sin comisión por reserva.'

/**
 * Perfiles públicos de la empresa. Se suma cada uno cuando existe de verdad
 * (LinkedIn, YouTube, Capterra): un `sameAs` a una página caída resta.
 */
const SAME_AS: readonly string[] = [
  contactInstagramUrl(),
  'https://www.g2.com/products/turnogol/reviews',
]

// Schema.org `dayOfWeek` uses English day names.
const DAY_MAP: Record<keyof OpeningHours, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
}

type JsonLdValue = string | number | boolean | null | JsonLdNode | JsonLdValue[]
interface JsonLdNode {
  [key: string]: JsonLdValue | undefined
}

export type StructuredData = JsonLdNode | JsonLdNode[]

function buildOpeningHoursSpec(hours: OpeningHours): JsonLdNode[] {
  return (Object.keys(DAY_MAP) as Array<keyof OpeningHours>)
    .filter((dayKey) => !hours[dayKey]?.closed)
    .map((dayKey) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: DAY_MAP[dayKey],
      opens: hours[dayKey].open,
      closes: hours[dayKey].close === '00:00' ? '23:59' : hours[dayKey].close,
    }))
}

export function buildLocalBusiness(tenant: PublicTenant): JsonLdNode {
  const url = absoluteUrl(`/${tenant.slug}`)
  const image = tenant.coverUrl ?? absoluteUrl(DEFAULT_OG_IMAGE)

  const node: JsonLdNode = {
    '@context': 'https://schema.org',
    '@type': 'SportsActivityLocation',
    '@id': url,
    name: tenant.name,
    url,
    image,
    telephone: tenant.phone,
    address: {
      '@type': 'PostalAddress',
      streetAddress: tenant.address,
      addressLocality: tenant.city,
      addressRegion: tenant.province,
      addressCountry: 'AR',
    },
    openingHoursSpecification: buildOpeningHoursSpec(tenant.openingHours),
  }
  if (tenant.description) node.description = tenant.description
  if (tenant.latitude != null && tenant.longitude != null) {
    node.geo = {
      '@type': 'GeoCoordinates',
      latitude: tenant.latitude,
      longitude: tenant.longitude,
    }
  }
  return node
}

export type BreadcrumbItem = { name: string; url: string }

export function buildBreadcrumbList(items: BreadcrumbItem[]): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  }
}

export function buildWebSite(): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: SITE_NAME,
    url: SITE_URL,
    inLanguage: 'es-AR',
    publisher: { '@id': ORG_ID },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SITE_URL}/explorar?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  }
}

export function buildOrganization(): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': ORG_ID,
    name: SITE_NAME,
    alternateName: 'Turno Gol',
    url: SITE_URL,
    // PNG cuadrado de 1024 px servido tal cual desde `public/`. Antes apuntaba a `/icon`,
    // que Next sirve con otra ruta: el logo de la entidad daba 404.
    logo: absoluteUrl('/logo.png'),
    description: ENTITY_DESCRIPTION,
    areaServed: 'AR',
    sameAs: [...SAME_AS],
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'sales',
      telephone: CONTACT_WHATSAPP_DISPLAY.replace(/[\s-]/g, ''),
      email: CONTACT_EMAIL,
      areaServed: 'AR',
      availableLanguage: 'es',
    },
  }
}

/**
 * El producto. El rango de precios va SOLO donde la página lo muestra (`/precios`, y solo si
 * el catálogo activo es el de cantidad de canchas): Google pide que los datos estructurados
 * reflejen lo que se ve, y un precio que la página no muestra resta. Los montos los pasa la
 * página desde `courtCountListPricesCents()` (`@/modules/billing/pricing`, la misma lista que
 * cobra el checkout; `@/lib` no puede leer el dominio).
 * Sin oferta de $0 por la prueba: los buscadores la muestran como "Gratis" y TurnoGol no lo es.
 * Sin `aggregateRating` hasta que haya reseñas reales visibles en la página.
 */
export function buildSoftwareApplication(listMonthlyCents?: readonly number[]): JsonLdNode {
  const node: JsonLdNode = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${SITE_URL}/#software`,
    name: SITE_NAME,
    url: absoluteUrl('/para-complejos'),
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    inLanguage: 'es-AR',
    description: ENTITY_DESCRIPTION,
    publisher: { '@id': ORG_ID },
  }
  if (listMonthlyCents && listMonthlyCents.length > 0) {
    const monthlyPesos = listMonthlyCents.map((cents) => Math.round(cents / 100))
    node.offers = {
      '@type': 'AggregateOffer',
      name: `Plan mensual según la cantidad de canchas, con ${TRIAL_DAYS} días de prueba gratis`,
      lowPrice: String(Math.min(...monthlyPesos)),
      highPrice: String(Math.max(...monthlyPesos)),
      offerCount: monthlyPesos.length,
      priceCurrency: 'ARS',
      url: absoluteUrl('/precios'),
    }
  }
  return node
}

// Characters that JSON.stringify does not escape but that are unsafe to emit verbatim
// inside a `<script type="application/ld+json">` element. Mapped by codepoint (rather
// than literal regex characters) so the escaping table itself can't silently drift.
//   - `<` (U+003C): without this, a value containing a literal `</script>` (e.g.
//     free-text tenant name/address controlled by any self-service tenant signup)
//     would prematurely close the script tag, letting the browser parse the rest as
//     real HTML/JS — this is the XSS vector.
//   - `>` and `/` (U+003E, U+002F): also escaped so no substring of the JSON can form
//     `<`, `>` or a closing tag when concatenated with surrounding markup.
//   - U+2028/U+2029 (LINE SEPARATOR / PARAGRAPH SEPARATOR): valid inside JSON strings
//     but illegal, unescaped line terminators in JS source, which can break parsing.
const SCRIPT_TAG_ESCAPES: Record<number, string> = {
  0x3c: '\\u003c', // <
  0x3e: '\\u003e', // >
  0x2f: '\\u002f', // /
  0x2028: '\\u2028',
  0x2029: '\\u2029',
}

function escapeForScriptTag(json: string): string {
  let result = ''
  for (const char of json) {
    const replacement = SCRIPT_TAG_ESCAPES[char.codePointAt(0)!]
    result += replacement ?? char
  }
  return result
}

export function renderStructuredData(data: StructuredData): string {
  return escapeForScriptTag(JSON.stringify(data))
}
