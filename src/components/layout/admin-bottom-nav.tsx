'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Fragment, type Ref } from 'react'
import { DotsThreeIcon, ShoppingBagIcon } from '@phosphor-icons/react/ssr'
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
import { useOptionalVender } from './vender-context'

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
 * En el medio va "Vender" (rediseño de botones 2026-12-02): un botón redondo oscuro que sobresale
 * de la barra y abre la venta desde cualquier pantalla. No es un destino sino una acción, por eso
 * no se parece a los demás. Sin proveedor de venta (el complejo no vende en buffet, o stories y
 * tests) no se dibuja y la barra queda con sus cuatro accesos.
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
  const vender = useOptionalVender()
  // Con el botón del medio, dos accesos quedan a cada lado: Hoy · Grilla · [Vender] · Caja · Más.
  const centerAt = vender ? Math.min(2, primary.length) : -1

  const itemClass =
    'flex flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2.5 min-h-14 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'

  return (
    <nav
      aria-label="Navegación del panel"
      // z-40: por debajo del overlay de Dialog/Sheet (que es lo que se busca) y
      // por encima de cualquier elevación de contenido. Mismo criterio que
      // PlayerBottomNav.
      // Los cartelitos del teléfono se paran arriba de esta barra (globals.css, "Avisos del panel").
      data-admin-bottom-nav=""
      // Con el teclado abierto se subía arriba de los íconos de autocompletar: se corre mientras
      // se escribe (globals.css, "Teclado del celular").
      data-hide-while-typing=""
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {primary.map((item, index) => {
        const Icon = item.icon
        const active = isNavItemActive(item, pathname)
        const className = cn(
          itemClass,
          active
            ? 'font-semibold text-emerald-800 dark:text-emerald-300'
            : 'text-muted-foreground hover:text-foreground',
        )
        const content = (
          <>
            <Icon className="h-5 w-5 shrink-0" />
            <span className="truncate">{item.label}</span>
          </>
        )
        const entry = nav ? (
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
            prefetch={false}
            aria-current={active ? 'page' : undefined}
            className={className}
          >
            {content}
          </Link>
        )
        if (!vender || index !== centerAt) return entry
        return (
          <Fragment key={item.label}>
            <button
              type="button"
              onClick={() => vender.setOpen(true)}
              onPointerEnter={vender.prefetch}
              onFocus={vender.prefetch}
              onTouchStart={vender.prefetch}
              aria-keyshortcuts="V"
              className="group relative flex min-h-14 flex-1 flex-col items-center justify-end gap-0.5 px-1 pb-2.5 text-[11px] font-semibold text-foreground focus-visible:outline-hidden"
            >
              {/* El círculo sobresale de la barra; el borde del color del fondo lo despega del contenido. */}
              <span className="absolute -top-6 grid h-14 w-14 place-items-center rounded-full border-4 border-background bg-foreground text-background transition-[scale] duration-150 group-focus-visible:ring-2 group-focus-visible:ring-ring group-active:scale-95 motion-reduce:group-active:scale-100">
                <ShoppingBagIcon aria-hidden className="h-6 w-6" />
              </span>
              <span className="truncate">Vender</span>
            </button>
            {entry}
          </Fragment>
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
          <DotsThreeIcon className="h-5 w-5 shrink-0" aria-hidden />
          {moreAlert && <SetupAlertDot className="absolute -right-1 -top-0.5 ring-2 ring-card" />}
        </span>
        <span className="truncate">Más</span>
        {moreAlert && <span className="sr-only">, hay algo por completar</span>}
      </button>
    </nav>
  )
}
