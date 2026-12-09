import Link from 'next/link'
import { VIEW_SWITCH_TRACK, viewSwitchItemClass } from '@/components/ui/view-switch'

const CLIENTES_TABS = [
  { href: '/jugadores', label: 'Personas' },
  { href: '/abonados', label: 'Turnos fijos' },
]

/**
 * Espacio Clientes (Fase 4). Reemplaza a `JugadoresTabs`, cuya segunda pestaña
 * ("Deudas Pendientes") se fue a Caja → "Plata en la calle", que es la lista
 * única de deuda (turnos + fiados + cuotas de torneo) desde Fase 1.
 *
 * Desde B13 las dos pestañas ya no son dos listas de personas distintas:
 * "Personas" es la lista ÚNICA (con cuenta y sin cuenta, estas últimas
 * derivadas de los turnos fijos), y "Turnos fijos" es la vista operativa de
 * las reservas recurrentes — pausar, reactivar, cancelar una serie.
 *
 * Desde los encabezados (2026-12-06) son el segmento de "cambiar de vista" y van
 * en la barra de arriba, como "Cuentas · Productos": nombran la pantalla, así que
 * reemplazan al título (se pasan como `nav` de `AdminTitleBar`). Antes eran una
 * fila más en el cuerpo y "Turnos fijos" se leía tres veces en la misma pantalla.
 */
export function ClientesTabs({ active }: { active: string }) {
  return (
    <nav aria-label="Secciones de clientes" className={VIEW_SWITCH_TRACK}>
      {CLIENTES_TABS.map((tab) => {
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
  )
}
