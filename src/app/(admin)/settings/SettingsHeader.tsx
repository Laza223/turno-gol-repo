import type { ReactNode } from 'react'
import { AdminTitleBar } from '@/components/layout/admin-title-bar'

/**
 * Barra superior de Ajustes (MASTER §6.8: la vista cuelga su control en el
 * hueco del header, no abre un encabezado propio).
 *
 * Reemplaza a las pestañas desde el 2026-09-25: Ajustes pasó a ser una
 * portada (`/settings`) con cuatro grupos, y cada página cuelga acá
 * "‹ Ajustes" para volver y su nombre. Desde los encabezados (2026-12-06) es
 * la `AdminTitleBar` de todo el panel: en el teléfono la flecha de 44 px en
 * lugar del logo y el nombre en hasta dos renglones; en la compu
 * "‹ Ajustes / Reservas y seña".
 *
 * `back={false}` es la portada: dice "Ajustes" y nada más.
 *
 * El `<h1>` va en el contenido y oculto: la barra es navegación, y el lector
 * de pantalla igual tiene que encontrar el título de la página.
 */
export function SettingsHeader({
  title,
  back = true,
  actions,
}: {
  title: string
  back?: boolean
  /** La acción de la página en la barra (hoy solo Equipo: invitar a alguien). */
  actions?: ReactNode
}) {
  return (
    <>
      <h1 className="sr-only">{title}</h1>
      <AdminTitleBar
        title={title}
        back={back ? { href: '/settings', label: 'Ajustes' } : undefined}
        actions={actions}
        desk
      />
    </>
  )
}
