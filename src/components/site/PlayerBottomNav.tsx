'use client'

import { ViewTransition, useEffect, useState, type CSSProperties } from 'react'
import { HouseIcon, SwordIcon, UserIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { usePortalPathname } from '@/hooks/use-portal-pathname'
import { PitchIcon } from './PitchIcon'
import { usePortalSession } from './PortalSessionProvider'
import {
  isCanchasPath,
  isFocusedNoNavPath,
  isProfilePath,
  isRivalBoardPath,
  isTodayPath,
  rivalScreenMode,
} from './rival-nav'

const RIVAL_ITEM = {
  href: '/rival',
  label: 'Rival',
  Icon: SwordIcon,
  match: isRivalBoardPath,
}

/**
 * Barra única fija del jugador (IA-RIVAL.md §2.1): Hoy · Canchas · Rival · Perfil.
 * Sin allowlist ni bifurcación por club. En Fase 1, Perfil apunta directo a `/configuracion`
 * (puente seguro sin loop hasta que Fase 4 promueva `/perfil`).
 */
const BASE_ITEMS = [
  { href: '/hoy', label: 'Hoy', Icon: HouseIcon, match: isTodayPath },
  { href: '/explorar', label: 'Canchas', Icon: PitchIcon, match: isCanchasPath },
  { href: '/configuracion', label: 'Perfil', Icon: UserIcon, match: isProfilePath },
]

/**
 * La barra va con o sin sesión de jugador, pero no cuando hay sesión de complejo (`staffPanelPath`)
 * ni en pantallas enfocadas (`bare` o `isFocusedNoNavPath`, incluyendo `/ingresar`).
 */
export function useBottomNavVisible(): boolean {
  const pathname = usePortalPathname()
  const { staffPanelPath } = usePortalSession()
  if (staffPanelPath) return false
  if (rivalScreenMode(pathname) === 'bare') return false
  return !isFocusedNoNavPath(pathname)
}

/**
 * La pestaña activa de la última vez que se dibujó la barra. Vive en el módulo y no en un estado:
 * la barra se vuelve a montar al cambiar de grupo de rutas (la home, `(public)`, `(player)`), y el
 * toque del ícono va solo cuando la pestaña CAMBIÓ, nunca al cargar o recargar una página.
 */
let lastActiveHref: string | null = null

/**
 * La barra se compacta al bajar y vuelve al subir (dirección §5.11). Pasados 120 px, cada tramo de
 * más de 8 px decide: bajando se compacta, subiendo vuelve. El estado solo cambia al cambiar de
 * sentido, así que no hay un render por cuadro.
 */
function useCompactOnScroll(): boolean {
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      if (Math.abs(y - last) < 8) return
      setCompact(y > last && y > 120)
      last = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return compact
}

/**
 * Navegación inferior única del jugador (solo en el celu): Hoy · Canchas · Rival · Perfil
 * (sin Rival si el flag global está apagado). Vive en el shell compartido con o sin sesión.
 */
export function PlayerBottomNav() {
  const pathname = usePortalPathname()
  const visible = useBottomNavVisible()
  const { rivalEnabled } = usePortalSession()
  const items = rivalEnabled
    ? [BASE_ITEMS[0]!, BASE_ITEMS[1]!, RIVAL_ITEM, BASE_ITEMS[2]!]
    : BASE_ITEMS
  const activeIndex = items.findIndex((item) => item.match(pathname))
  const activeHref = items[activeIndex]?.href ?? null
  const justActivated = lastActiveHref !== null && activeHref !== lastActiveHref
  const compact = useCompactOnScroll()

  useEffect(() => {
    lastActiveHref = activeHref
  }, [activeHref])

  if (!visible) return null
  return (
    <nav
      aria-label="Navegación del jugador"
      data-bottom-nav
      data-compact={compact ? '' : undefined}
      className="portal-tabbar md:hidden"
      data-rival={rivalScreenMode(pathname) === 'full' ? '' : undefined}
      style={{ '--n': items.length } as CSSProperties}
    >
      {activeIndex >= 0 && (
        <ViewTransition
          name="portal-tabbar-pill"
          share="portal-pill"
          update="portal-pill"
          default="none"
        >
          <span
            aria-hidden
            data-tabbar-pill
            className="portal-tabbar__pill"
            style={{ '--i': activeIndex } as CSSProperties}
          />
        </ViewTransition>
      )}
      {items.map(({ href, label, Icon }, i) => {
        const active = i === activeIndex
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            data-just-activated={active && justActivated ? '' : undefined}
            className="portal-tabbar__item"
          >
            <Icon aria-hidden />
            <span>{label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
