'use client'

import type { ReactNode } from 'react'
import { CaretLeftIcon } from '@phosphor-icons/react/ssr'
import { BackLink, BACK_ICON_CLASS } from '@/components/admin/BackLink'
import { cn } from '@/lib/utils'
import { AdminHeaderSlot } from './admin-header-slot'

export type AdminTitleBack = {
  /** Adónde vuelve ("Personas", "Turnos fijos"): es el nombre accesible de la flecha. */
  label: string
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
 * Título de la vista en la barra superior del teléfono: "‹" para volver (si hay a
 * dónde) y el nombre de la pantalla. Es el mismo patrón que Ajustes
 * (`SettingsHeader`) llevado al resto de las vistas que abrían con banda propia
 * (auditoría mobile 2026-12, P2): la barra de 60 px ya estaba pagada y solo
 * mostraba el logo, mientras el título bajaba al contenido y ocupaba otros 90 a
 * 118 px.
 *
 * Con flecha, el logo se esconde (`data-title-back`, ver `AdminHeader`): las dos
 * cosas a la izquierda se leían como dos "volver".
 *
 * No dibuja el `<h1>`: ese queda en el contenido (oculto en el teléfono) para el
 * lector de pantalla y para el primer pintado, antes de que el portal exista.
 */
export function AdminTitleBar({
  title,
  back,
  actions,
  className = 'lg:hidden',
}: {
  title: string
  back?: AdminTitleBack
  /** Algo chico a la derecha de la barra (un botón de ícono), no una fila de acciones. */
  actions?: ReactNode
  /** Por defecto solo en el teléfono: en la notebook el título sigue en el contenido. */
  className?: string
}) {
  return (
    <AdminHeaderSlot>
      <div
        data-title-back={back ? '' : undefined}
        className={cn('flex min-w-0 flex-1 items-center gap-1', className)}
      >
        {back &&
          ('href' in back ? (
            <BackLink href={back.href} smart={back.smart} iconOnly>
              {back.label}
            </BackLink>
          ) : (
            <button
              type="button"
              onClick={back.onClick}
              disabled={back.disabled}
              aria-label={`Volver a ${back.label}`}
              className={BACK_ICON_CLASS}
            >
              <CaretLeftIcon className="h-6 w-6" aria-hidden />
            </button>
          ))}
        <p aria-hidden className="min-w-0 flex-1 truncate text-base font-semibold text-foreground">
          {title}
        </p>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    </AdminHeaderSlot>
  )
}
