import { Skeleton } from '@/components/ui/skeleton'

/**
 * Fallback de carga para TODO el panel: cubre las rutas de `(admin)` que no
 * declaran uno propio.
 *
 * Antes de esto solo 7 de 34 páginas tenían `loading.tsx`, y la ausencia costaba
 * dos veces. La visible: como toda página del panel es dinámica (lee cookies
 * para resolver la sesión), sin este boundary el navegador se queda mostrando la
 * pantalla ANTERIOR hasta que la nueva terminó de renderizarse entera en el
 * servidor — se lee como "no pasó nada" y el usuario vuelve a hacer click. La
 * invisible: el prefetch de `<Link>` sobre una ruta dinámica solo llega hasta el
 * `loading.tsx` más cercano, así que sin boundary no cachea NADA y el click paga
 * el render completo en frío.
 *
 * Silueta genérica a propósito (un bloque de contenido): desde los encabezados
 * (2026-12-06) el nombre de cada pantalla va en la barra de arriba, que no se
 * recarga, y el cuerpo arranca directo con el contenido. Las que tienen una silueta
 * bien distinta (grilla, caja, jugadores, analíticas, hoy, configuración)
 * declaran la suya y ganan por proximidad.
 */
export default function Loading() {
  return (
    <div className="space-y-3 lg:space-y-6" aria-busy="true">
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  )
}
