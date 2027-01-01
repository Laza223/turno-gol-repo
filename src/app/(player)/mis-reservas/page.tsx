import { redirect } from 'next/navigation'

/**
 * `/mis-reservas` fue absorbida por `/hoy` (IA-RIVAL.md Fase 2).
 * Redirige `307` preservando `?tab=historial` y `?pagina=`; el navegador conserva el hash
 * (`#reserva-<id>`) automáticamente sobre la redirección HTTP.
 */
export default async function MisReservasPage(props?: {
  searchParams?: Promise<{ tab?: string; pagina?: string }>
}) {
  const searchParams = (await props?.searchParams) ?? {}
  const qs = new URLSearchParams()
  if (searchParams.tab === 'historial') qs.set('tab', 'historial')
  if (searchParams.pagina) qs.set('pagina', searchParams.pagina)
  const suffix = qs.toString()
  redirect(suffix ? `/hoy?${suffix}` : '/hoy')
}
