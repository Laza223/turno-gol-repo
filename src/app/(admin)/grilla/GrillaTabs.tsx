'use client'

import { VIEW_SWITCH_TRACK, viewSwitchItemClass } from '@/components/ui/view-switch'
import Link from 'next/link'
import { AdminHeaderSlot } from '@/components/layout/admin-header-slot'

const GRILLA_TABS = [
  { href: '/grilla', label: 'Grilla' },
  { href: '/reservas', label: 'Agenda' },
]

/**
 * Las dos vistas del espacio Grilla (Fase 4). La matriz responde "¿qué cancha
 * está libre ahora?" y la lista ("Agenda", ex-"Reservas") responde "¿qué pasó
 * con ESTE turno?" — mismo hecho, dos lentes (P5), no dos módulos. "Agenda"
 * dejó de ser ítem del sidebar; su URL (`/reservas`) no se movió.
 *
 * Vive en la barra superior del panel, no arriba del contenido: era una de las
 * cuatro filas de encabezado que la matriz tenía por encima y que nadie leía —
 * el riel ya dice en qué espacio estás. Por eso el rótulo de la matriz pasó de
 * "Calendario" a "Grilla": el título de la pantalla desapareció y este segmento
 * quedó como el único lugar donde se nombra.
 */
export function GrillaTabs({ active }: { active: string }) {
  return (
    <AdminHeaderSlot>
      <nav aria-label="Vistas de la grilla" className={VIEW_SWITCH_TRACK}>
        {GRILLA_TABS.map((tab) => {
          const isActive = tab.href === active
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              className={viewSwitchItemClass(isActive)}
            >
              {tab.label}
            </Link>
          )
        })}
      </nav>
    </AdminHeaderSlot>
  )
}
