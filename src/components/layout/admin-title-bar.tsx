'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { CaretLeftIcon, PlusIcon } from '@phosphor-icons/react/ssr'
import { BackLink, BACK_ICON_CLASS } from '@/components/admin/BackLink'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { AdminHeaderSlot } from './admin-header-slot'

export type AdminTitleBack = {
  /** Adónde vuelve ("Personas", "Turnos fijos"): es el nombre accesible de la flecha. */
  label: string
  /**
   * Lo que se lee al lado de la flecha en la compu, si no es `label` ("Volver" en la reserva,
   * que vuelve por el historial a cualquiera de sus cinco orígenes).
   */
  text?: string
} & (
  | {
      href: string
      /** Vuelve por el historial si lo hay (ver `BackLink`). */
      smart?: boolean
    }
  | {
      /** Para lo que se abre en el lugar sin cambiar de ruta (el formulario de una cancha). */
      onClick: () => void
      disabled?: boolean
    }
)

/**
 * La barra de arriba de cada pantalla del panel (encabezados, 2026-12-06,
 * `docs/decisions/2026-12-06-encabezados.md`): dice siempre dónde estás.
 *
 * - **Teléfono**: "‹" de 44 px para volver (si hay a dónde) en lugar del logo, y el nombre de la
 *   pantalla, que baja a un segundo renglón antes de cortarse. Con `subtitle`, un renglón gris
 *   debajo ("sáb 14 mar · 19:00 · Cancha 1") y el nombre en uno solo. La acción, a la derecha.
 * - **Compu** (`desk`): la misma barra, en lugar del título que la página dibujaba en el cuerpo:
 *   "‹ Adónde vuelve / Nombre · dato" y la acción a la derecha. Sin `desk`, en la compu no se
 *   dibuja (Torneos, que conserva su `PageHeader`).
 *
 * `nav` reemplaza al nombre por las pestañas hermanas que lo nombran ("Personas · Turnos fijos").
 * `hideLogo` saca el logo del teléfono aunque no haya flecha: la barra va llena (pestañas y
 * acción). Con flecha, el logo siempre se esconde (`data-title-back`, ver `AdminHeader`).
 *
 * No dibuja el `<h1>`: ese queda en el contenido, oculto, para el lector de pantalla y para el
 * primer pintado, antes de que el portal exista.
 */
export function AdminTitleBar({
  title,
  subtitle,
  context,
  back,
  nav,
  actions,
  desk = false,
  hideLogo = false,
}: {
  title: string
  /** Teléfono: renglón gris debajo del nombre. En la compu va como `context` si no hay otro. */
  subtitle?: string
  /** Compu: el dato gris al lado del nombre ("12 activos · 2 pausados"). */
  context?: string
  back?: AdminTitleBack
  /** Las pestañas que nombran la pantalla, en lugar del nombre. */
  nav?: ReactNode
  /** A la derecha: la acción de la pantalla (`TitleBarAction`) o un control chico. */
  actions?: ReactNode
  /** También en la compu, en lugar de un título en el cuerpo. */
  desk?: boolean
  hideLogo?: boolean
}) {
  const deskContext = context ?? subtitle
  return (
    <AdminHeaderSlot>
      <div
        data-title-back={back || hideLogo ? '' : undefined}
        className={cn('flex min-w-0 flex-1 items-center gap-2', !desk && 'lg:hidden')}
      >
        {/* Teléfono */}
        <div className="flex min-w-0 flex-1 items-center gap-1 lg:hidden">
          {back && <BackButton back={back} />}
          {nav ?? (
            <div aria-hidden className="min-w-0 flex-1">
              <p
                className={cn(
                  'text-base leading-tight font-semibold text-foreground',
                  subtitle ? 'truncate' : 'line-clamp-2',
                )}
              >
                {title}
              </p>
              {subtitle && (
                <p className="truncate text-xs leading-tight text-muted-foreground">{subtitle}</p>
              )}
            </div>
          )}
        </div>

        {/* Compu */}
        {desk && (
          <div className="hidden min-w-0 flex-1 items-center gap-2 lg:flex">
            {back && (
              <>
                <DeskBack back={back} />
                <span aria-hidden className="text-muted-foreground">
                  /
                </span>
              </>
            )}
            {nav ?? (
              <p aria-hidden className="truncate text-sm font-semibold text-foreground">
                {title}
              </p>
            )}
            {deskContext && (
              <p className="min-w-0 truncate text-sm text-muted-foreground">· {deskContext}</p>
            )}
          </div>
        )}

        {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    </AdminHeaderSlot>
  )
}

function BackButton({ back }: { back: AdminTitleBack }) {
  if ('href' in back) {
    return (
      <BackLink href={back.href} smart={back.smart} iconOnly>
        {back.label}
      </BackLink>
    )
  }
  return (
    <button
      type="button"
      onClick={back.onClick}
      disabled={back.disabled}
      aria-label={`Volver a ${back.label}`}
      className={BACK_ICON_CLASS}
    >
      <CaretLeftIcon className="h-6 w-6" aria-hidden />
    </button>
  )
}

const DESK_BACK_CLASS =
  'inline-flex h-9 shrink-0 items-center gap-0.5 rounded-lg pr-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'

function DeskBack({ back }: { back: AdminTitleBack }) {
  const text = back.text ?? back.label
  if ('href' in back) {
    return (
      <BackLink href={back.href} smart={back.smart} className={DESK_BACK_CLASS}>
        {text}
      </BackLink>
    )
  }
  return (
    <button
      type="button"
      onClick={back.onClick}
      disabled={back.disabled}
      className={DESK_BACK_CLASS}
    >
      <CaretLeftIcon className="h-4 w-4" aria-hidden />
      {text}
    </button>
  )
}

/**
 * La acción de la pantalla en la barra: en el teléfono, el círculo verde con el ícono (+ por
 * defecto) y el texto como nombre accesible; en la compu, el botón verde con el texto.
 */
export function TitleBarAction({
  label,
  icon = <PlusIcon />,
  href,
  onClick,
}: {
  label: string
  icon?: ReactNode
  href?: string
  onClick?: () => void
}) {
  if (href) {
    return (
      <>
        <Link
          href={href}
          aria-label={label}
          className={cn(buttonVariants({ size: 'icon' }), 'shrink-0 lg:hidden')}
        >
          {icon}
        </Link>
        <Link
          href={href}
          data-icon-start=""
          className={cn(buttonVariants(), 'shrink-0 max-lg:hidden')}
        >
          {icon}
          {label}
        </Link>
      </>
    )
  }
  return (
    <>
      <Button
        type="button"
        size="icon"
        aria-label={label}
        onClick={onClick}
        className="shrink-0 lg:hidden"
      >
        {icon}
      </Button>
      <Button type="button" onClick={onClick} className="shrink-0 max-lg:hidden">
        {icon}
        {label}
      </Button>
    </>
  )
}

/** Teléfono: el dato de contexto en una línea gris al principio del contenido. */
export function PhoneContext({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground lg:hidden">{children}</p>
}
