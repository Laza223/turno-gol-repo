'use client'

import { VIEW_SWITCH_TRACK, viewSwitchItemClass } from '@/components/ui/view-switch'
import Link from 'next/link'
import { AdminHeaderSlot } from '@/components/layout/admin-header-slot'
import { cn } from '@/lib/utils'
import { GrillaViewMenu, type GrillaTab, type GrillaTabLink } from './GrillaViewMenu'

/**
 * Las tres formas de ver los turnos, en un solo selector: "Día · Semana · Lista"
 * (decisión del dueño, 2026-12-06, `docs/planning/2026-12-06-grilla-compu/`).
 * Antes eran dos ("Grilla | Agenda" a la izquierda y "Día | Semana" a la
 * derecha) y en una notebook de 1366 px el segundo se montaba sobre la fecha
 * centrada cuando aparecían el aviso de "sin cobrar" y su botón.
 *
 * "Lista" es la Agenda (`/reservas`, la URL no se movió). Desde la Agenda no
 * hay día ni cancha a mano: "Día" abre hoy y "Semana" la primera cancha en
 * línea, que es lo que resuelve `grilla/page.tsx` sin esos parámetros.
 *
 * Vive en la barra superior del panel, no arriba del contenido. En el celular
 * y la tablet el segmento no entra al lado de la fecha: ahí va
 * {@link GrillaViewMenu}.
 */
export function GrillaTabs({
  active,
  date,
  courtId,
}: {
  active: GrillaTab
  /** Día que se está mirando: se conserva al pasar de Día a Semana y al revés. */
  date?: string
  /** Cancha de la vista por semana. */
  courtId?: string
}) {
  const day = date ? `/grilla?date=${date}` : '/grilla'
  const weekParams = new URLSearchParams({ view: 'week' })
  if (date) weekParams.set('date', date)
  if (courtId) weekParams.set('court', courtId)

  const tabs: GrillaTabLink[] = [
    { key: 'day', href: day, label: 'Día' },
    { key: 'week', href: `/grilla?${weekParams.toString()}`, label: 'Semana' },
    { key: 'list', href: '/reservas', label: 'Lista' },
  ]

  return (
    <AdminHeaderSlot>
      <nav aria-label="Vistas de la grilla" className={cn(VIEW_SWITCH_TRACK, 'hidden lg:flex')}>
        {tabs.map((tab) => {
          const isActive = tab.key === active
          return (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              className={viewSwitchItemClass(isActive)}
            >
              {tab.label}
            </Link>
          )
        })}
      </nav>
      <GrillaViewMenu active={active} tabs={tabs} />
    </AdminHeaderSlot>
  )
}
