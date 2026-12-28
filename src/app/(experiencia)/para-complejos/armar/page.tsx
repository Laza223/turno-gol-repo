import { redirect } from 'next/navigation'
import { parseCourtBucket, parseLeadOrigin } from '@/modules/leads/lead-message'

type SearchParams = Promise<Record<string, string | string[] | undefined>>

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Compatibilidad para links viejos publicados en Instagram o compartidos por WhatsApp.
 * La experiencia anterior de la mascota fue reemplazada por la landing `/para-complejos`
 * con demo interactiva de 10 segundos y modal de pre-alta a WhatsApp.
 *
 * Conserva `?o=ig` (origen Instagram) y `?canchas=` (si vino preseleccionado).
 */
export default async function ArmarRedirectPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams
  const params = new URLSearchParams()

  const rawOrigin = firstString(raw.o)
  const origin = rawOrigin ? parseLeadOrigin(`?o=${encodeURIComponent(rawOrigin)}`) : undefined
  if (origin) params.set('o', origin)

  const courts = parseCourtBucket(firstString(raw.canchas))
  if (courts) params.set('canchas', courts)

  const qs = params.toString()
  redirect(qs ? `/para-complejos?${qs}` : '/para-complejos')
}
