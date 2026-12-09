'use client'

import type { MouseEvent, ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CaretLeftIcon } from '@phosphor-icons/react/ssr'

type Props = {
  href: string
  children: ReactNode
  /**
   * Con historial, vuelve por él (`router.back()`) y solo cae en `href` sin
   * historial o al abrir en otra pestaña. Usarlo cuando "Volver" puede
   * significar distintos orígenes (ver `/reservas/[id]`, con cinco entradas
   * posibles — docs/decisions/2026-09-24-navegacion-panel.md). Sin `smart`,
   * el link siempre va a `href`.
   */
  smart?: boolean
  /**
   * Solo la flecha, de 44 px, con el texto como nombre accesible: la barra
   * superior del teléfono (`AdminTitleBar`).
   */
  iconOnly?: boolean
  /** Clases propias del link con texto (la barra de la compu, `AdminTitleBar`). */
  className?: string
}

/**
 * "Volver" del panel: ícono + texto, un solo estilo en toda la app.
 *
 * Sin historial (se abrió en una pestaña nueva o desde un push) el link hace
 * lo que dice su `href`. Ctrl/⌘/Shift-clic y la rueda también siguen el
 * `href`: abrir en otra pestaña no puede depender del historial.
 */
/** La flecha de 44 px de la barra superior del teléfono (también la usa `AdminTitleBar`). */
export const BACK_ICON_CLASS =
  '-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'

export function BackLink({ href, children, smart = false, iconOnly = false, className }: Props) {
  const router = useRouter()

  function handleClick(e: MouseEvent<HTMLAnchorElement>) {
    if (!smart) return
    if (window.history.length <= 1) return
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    router.back()
  }

  if (iconOnly) {
    return (
      <Link
        href={href}
        onClick={handleClick}
        aria-label={typeof children === 'string' ? `Volver a ${children}` : 'Volver'}
        className={BACK_ICON_CLASS}
      >
        <CaretLeftIcon className="h-6 w-6" aria-hidden />
      </Link>
    )
  }

  return (
    <Link
      href={href}
      onClick={handleClick}
      className={
        className ??
        'inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors'
      }
    >
      <CaretLeftIcon className="h-4 w-4" aria-hidden /> {children}
    </Link>
  )
}
