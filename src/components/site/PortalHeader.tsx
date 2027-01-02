'use client'

import Link from 'next/link'
import {
  ArrowUpRightIcon,
  SoccerBallIcon,
  HouseIcon,
  SwordIcon,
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
import { isCanchasPath, isRivalBoardPath, isTodayPath, rivalHead } from './rival-nav'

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
 * Cabecera única del portal (IA-RIVAL.md §2.3):
 * - En desktop: 3 links centrales (Hoy · Canchas · Rival) espejando las tabs mobile, más el tema y
 *   el menú de cuenta a la derecha (Hoy · Perfil · Salir).
 * - En mobile: el logo (o sello RIVAL en `/rival`) y la navegación vive en la barra inferior.
 */
export default function PortalHeader({ variant = 'solid', signOutAction }: Props) {
  const { session, staffPanelPath, rivalEnabled } = usePortalSession()
  const pathname = usePortalPathname()
  const condensed = useScrolledPast(8)
  const staffOnly = !session && staffPanelPath !== null
  const home = variant === 'overlay'
  const rivalLogo = rivalHead(pathname) === 'swap'
  useMobileGuestTheme(!session && !staffOnly)
  const onAuthPage = AUTH_PATHS.some((p) => isCurrent(pathname, p))

  const links = [
    { href: '/hoy', label: 'Hoy', Icon: HouseIcon, show: !staffOnly, match: isTodayPath },
    {
      href: '/explorar',
      label: 'Canchas',
      Icon: SoccerBallIcon,
      show: true,
      match: (p: string) => !home && isCanchasPath(p),
    },
    {
      href: '/rival',
      label: 'Rival',
      Icon: SwordIcon,
      show: rivalEnabled,
      match: isRivalBoardPath,
    },
    {
      href: '/para-complejos',
      label: 'Para complejos',
      Icon: ArrowUpRightIcon,
      show: !home && !session,
      match: (p: string) => isCurrent(p, '/para-complejos'),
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
            href="/rival"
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
              aria-current={l.match(pathname) ? 'page' : undefined}
              className="portal-top__link"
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
