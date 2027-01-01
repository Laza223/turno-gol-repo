'use client'

import Link from 'next/link'
import {
  ArrowUpRightIcon,
  HeartIcon,
  CalendarBlankIcon,
  SoccerBallIcon,
  HouseIcon,
  SwordIcon,
  ShieldIcon,
  UserIcon,
} from '@phosphor-icons/react/ssr'
import { useEffect, useState } from 'react'
import { useMobileGuestTheme } from '@/components/theme/ThemeProvider'
import { Logo } from '@/components/ui/logo'
import { ThemeButton } from '@/components/theme/ThemeButton'
import { cn } from '@/lib/utils'
import { usePortalPathname } from '@/hooks/use-portal-pathname'
import { AccountMenu } from './AccountMenu'
import { IngresarLink } from './IngresarLink'
import { usePortalSession } from './PortalSessionProvider'
import { rivalHead } from './rival-nav'

type Props = {
  variant?: 'overlay' | 'solid'
  /** Threaded a AccountMenu — ver el comentario de la prop homónima ahí. */
  signOutAction: () => Promise<void>
}

/** Pasados `px` de scroll. Cambia una sola vez al cruzar el umbral: no sigue el scroll cuadro a cuadro. */
function useScrolledPast(px: number): boolean {
  const [past, setPast] = useState(false)
  useEffect(() => {
    const check = () => setPast(window.scrollY > px)
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [px])
  return past
}

const AUTH_PATHS = ['/ingresar', '/verify', '/aceptar-terminos']

const isCurrent = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`)

/**
 * Cabecera única del portal, session-aware (portal de vidrio, decisión 2026-11-13).
 * - En el celu, el tema se elige en Cuenta. La navegación está en la barra de abajo.
 * - En la compu, una píldora de vidrio fija arriba con los links al centro y, a la derecha, el
 *   tema y la cuenta. Pasados los 8 px de scroll se condensa una vez (60 → 54 px, más opaca).
 * - Deslogueado: "Ingresar" → /ingresar?next=<página actual> (desde `md`; en el celu lo cubre
 *   la barra de abajo, que lleva al ingreso desde Reservas y Cuenta).
 * - Jugador logueado: chip de avatar + nombre con menú de cuenta (desde `md`; en el celu, Cuenta).
 * - Complejo logueado en una página pública: "Ir a mi panel", también en el celu, porque ahí no
 *   hay barra de abajo.
 * La sesión llega del PortalSessionProvider (hidratación client-side): el HTML server-rendered es
 * siempre el estado anónimo (habilita ISR). `variant="overlay"` flota sobre el hero de la home.
 */
export default function PortalHeader({ variant = 'solid', signOutAction }: Props) {
  const { session, staffPanelPath, rivalEnabled, rivalV2, rivalClub } = usePortalSession()
  const pathname = usePortalPathname()
  const condensed = useScrolledPast(8)
  // Precedencia: el jugador gana siempre. En la práctica son cookies mutuamente excluyentes (un
  // solo auth user por navegador), pero el orden lo deja determinístico.
  const staffOnly = !session && staffPanelPath !== null
  const home = variant === 'overlay'
  // En RIVAL, en el celu el logo es el de RIVAL (`rivalHead`); en la compu sigue el de TurnoGol.
  const rivalLogo = rivalHead(pathname) === 'swap'
  useMobileGuestTheme(!session && !staffOnly)
  // En el ingreso mismo (/ingresar, /verify, /aceptar-terminos) "Ingresar" se apuntaría a sí mismo
  // y dejaría ese `next`: después de entrar, el jugador volvería al formulario o al error.
  const onAuthPage = AUTH_PATHS.some((p) => isCurrent(pathname, p))

  const links = [
    { href: '/rival/hoy', label: 'Hoy', Icon: HouseIcon, show: rivalV2 },
    { href: '/explorar', label: 'Buscar canchas', Icon: SoccerBallIcon, show: true },
    {
      href: '/configuracion#favoritos',
      label: 'Guardadas',
      Icon: HeartIcon,
      show: home && !staffOnly,
    },
    { href: '/rival/equipos', label: 'Equipos', Icon: ShieldIcon, show: rivalV2 },
    { href: '/rival/club', label: 'Mi Club', Icon: ShieldIcon, show: rivalClub && !rivalV2 },
    { href: '/rival', label: 'Rival', Icon: SwordIcon, show: rivalEnabled },
    {
      href: '/mis-reservas',
      label: 'Mis reservas',
      Icon: CalendarBlankIcon,
      show: session !== null || (home && !staffOnly),
    },
    // Desde 1024 px: más angosto se encima con el logo. Ahí se llega por el avatar de Hoy.
    { href: '/rival/perfil', label: 'Perfil', Icon: UserIcon, show: rivalV2, wide: true },
    {
      href: '/para-complejos',
      label: 'Para complejos',
      Icon: ArrowUpRightIcon,
      show: !home && !session,
    },
  ].filter((l) => l.show)

  return (
    <header
      data-variant={variant}
      data-condensed={condensed ? '' : undefined}
      className="portal-top"
    >
      <div className="portal-top__bar" data-align={staffOnly ? 'start' : undefined}>
        <span aria-hidden className="portal-top__bg glass" />
        <span aria-hidden className="portal-top__bg portal-top__bg--on" />
        {rivalLogo ? (
          <Link
            href={rivalV2 ? '/rival/hoy' : '/rival'}
            prefetch={false}
            aria-label="RIVAL, inicio"
            className="portal-top__logo inline-flex min-h-11 shrink-0 items-center rounded-full md:hidden"
          >
            {/* SVG estático de public/: next/image no optimiza SVG y acá no hace falta. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand-assets/rival/rival-logo-light.svg"
              alt=""
              width={155}
              height={31}
              className="dark:hidden"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand-assets/rival/rival-logo.svg"
              alt=""
              width={155}
              height={31}
              className="hidden dark:block"
            />
          </Link>
        ) : null}
        <Link
          href="/"
          aria-label="TurnoGol, inicio"
          className={cn(
            'portal-top__logo min-h-11 shrink-0 items-center rounded-full',
            rivalLogo ? 'hidden md:inline-flex' : 'inline-flex',
          )}
        >
          <Logo variant="horizontal" />
        </Link>
        <nav aria-label="Principal" className="portal-top__nav hidden md:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              prefetch={false}
              aria-current={
                // "Rival" (`/rival`) no se marca además de Hoy o Equipos, que cuelgan de ahí.
                isCurrent(pathname, l.href) &&
                !links.some((o) => o.href.length > l.href.length && isCurrent(pathname, o.href))
                  ? 'page'
                  : undefined
              }
              className={cn('portal-top__link', 'wide' in l && 'max-lg:hidden')}
            >
              {home && <l.Icon size={19} aria-hidden />}
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="portal-top__r">
          {home && !staffOnly && (
            <Link href="/para-complejos" className="home-business">
              Para complejos <ArrowUpRightIcon size={16} aria-hidden />
            </Link>
          )}
          <ThemeButton className="portal-top__theme glass hidden md:grid md:border-transparent md:bg-transparent md:bg-none md:shadow-none md:backdrop-filter-none md:hover:bg-portal-inner" />
          {session ? (
            <div className="hidden md:block">
              <AccountMenu
                firstName={session.firstName}
                lastName={session.lastName}
                email={session.email}
                avatarUrl={session.avatarUrl}
                signOutAction={signOutAction}
              />
            </div>
          ) : staffPanelPath ? (
            <Link href={staffPanelPath} prefetch={false} className="portal-top__in">
              Ir a mi panel
            </Link>
          ) : onAuthPage ? null : (
            <IngresarLink className="portal-top__in hidden md:inline-flex">
              {home && <UserIcon size={18} aria-hidden />}Ingresar
            </IngresarLink>
          )}
        </div>
      </div>
    </header>
  )
}
