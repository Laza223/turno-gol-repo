'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { Ref } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { StaffRole } from '@/modules/staff/roles'
import { NO_SETUP_ALERTS, type SetupAlerts } from './setup-alerts'
import {
  BOTTOM_NAV_PRIMARY,
  CONFIG_ITEM,
  isNavItemActive,
  navItemHasAlert,
  visibleNavItems,
} from './admin-sidebar'
import { SetupAlertDot } from './setup-alert-dot'

/**
 * Navegación inferior del staff en mobile (visión v2 §3.3): "el pulgar llega a
 * todo (Fitts); nada de hamburguesa como acceso primario".
 *
 * Los tres accesos directos son los TRES PRIMEROS espacios visibles para el rol
 * — y como `NAV_ITEMS` ya está ordenado por frecuencia real de uso, eso da
 * `Hoy · Grilla · Caja` para el dueño y para el encargado (Hoy es de los dos
 * desde 2026-09-19) sin ninguna lista aparte que mantener.
 * El cuarto lugar es "Más", que abre el drawer con los 6 espacios completos.
 * Si un espacio que queda detrás de "Más" tiene algo por completar, el punto rojo
 * sube a "Más": es lo único que el pulgar ve sin abrir el cajón.
 *
 * `lg:hidden` como el sidebar es `hidden lg:flex`: nunca están los dos en el
 * árbol de accesibilidad al mismo tiempo, así que comparten `aria-label`.
 */
export function AdminBottomNav({
  onOpenMore,
  moreButtonRef,
  moreOpen,
  tournamentsEnabled,
  staffRole,
  setupAlerts = NO_SETUP_ALERTS,
  nav,
}: {
  onOpenMore: () => void
  moreButtonRef?: Ref<HTMLButtonElement>
  moreOpen: boolean
  tournamentsEnabled?: boolean
  staffRole?: StaffRole
  setupAlerts?: SetupAlerts
  /**
   * Navegación manejada por fuera (la demo en memoria): la ruta activa sale de acá y cada acceso
   * es un botón que llama a `onNavigate` en vez de un link.
   */
  nav?: { pathname: string; onNavigate(href: string): void }
}) {
  const routerPathname = usePathname()
  const pathname = nav?.pathname ?? routerPathname
  const visible = visibleNavItems({ tournamentsEnabled, staffRole })
  const primary = visible.slice(0, BOTTOM_NAV_PRIMARY)
  // Configuración no está en `NAV_ITEMS`: vive en el cajón y solo la ve el dueño.
  const moreItems = [
    ...visible.slice(BOTTOM_NAV_PRIMARY),
    ...(staffRole === 'admin' ? [CONFIG_ITEM] : []),
  ]
  const moreAlert = moreItems.some((item) => navItemHasAlert(item, setupAlerts))

  const itemClass =
    'flex flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2.5 min-h-14 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'

  return (
    <nav
      aria-label="Navegación del panel"
      // z-40: por debajo del overlay de Dialog/Sheet (que es lo que se busca) y
      // por encima de cualquier elevación de contenido. Mismo criterio que
      // PlayerBottomNav.
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {primary.map((item) => {
        const Icon = item.icon
        const active = isNavItemActive(item, pathname)
        const className = cn(
          itemClass,
          active
            ? 'text-emerald-800 dark:text-emerald-300'
            : 'text-muted-foreground hover:text-foreground',
        )
        const content = (
          <>
            <Icon className="h-5 w-5 shrink-0" />
            <span className="truncate">{item.label}</span>
          </>
        )
        return nav ? (
          <button
            key={item.label}
            type="button"
            onClick={() => nav.onNavigate(item.href)}
            aria-current={active ? 'page' : undefined}
            className={className}
          >
            {content}
          </button>
        ) : (
          <Link
            key={item.label}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={className}
          >
            {content}
          </Link>
        )
      })}

      <button
        type="button"
        ref={moreButtonRef}
        onClick={onOpenMore}
        aria-expanded={moreOpen}
        aria-haspopup="dialog"
        className={cn(itemClass, 'text-muted-foreground hover:text-foreground')}
      >
        <span className="relative flex">
          <MoreHorizontal className="h-5 w-5 shrink-0" aria-hidden />
          {moreAlert && <SetupAlertDot className="absolute -right-1 -top-0.5 ring-2 ring-card" />}
        </span>
        <span className="truncate">Más</span>
        {moreAlert && <span className="sr-only">, hay algo por completar</span>}
      </button>
    </nav>
  )
}
