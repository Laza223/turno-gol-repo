'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { SelectMenu } from '@/components/ui/select-menu'
import { AdminHeaderSlot } from '@/components/layout/admin-header-slot'
import { addDays } from '@/lib/booking/grid-cells'
import { weekDays } from '@/lib/booking/week-grid'

type Props = {
  view: 'day' | 'week'
  /** Día mostrado (vista por día) o cualquier día de la semana mostrada (vista por semana). */
  date: string
  /** La cancha de la vista por semana; en la vista por día, la que se abre al pasar a semana. */
  courtId: string
  courts: Array<{ id: string; name: string }>
}

function weekHref(date: string, courtId: string): string {
  return `/grilla?view=week&date=${date}&court=${courtId}`
}

/**
 * "9 – 15 nov": los siete días desde el elegido. Como la semana arranca en cualquier
 * día, cruzar de mes es común: ahí van los dos meses ("29 nov – 5 dic").
 */
function weekLabel(date: string): string {
  const days = weekDays(date)
  const first = new Date(`${days[0]}T12:00:00Z`)
  const last = new Date(`${days[6]}T12:00:00Z`)
  const month = (d: Date) =>
    d.toLocaleDateString('es-AR', { month: 'short', timeZone: 'UTC' }).replace('.', '')
  const from =
    first.getUTCMonth() === last.getUTCMonth()
      ? `${first.getUTCDate()}`
      : `${first.getUTCDate()} ${month(first)}`
  return `${from} – ${last.getUTCDate()} ${month(last)}`
}

/** Flechas de la semana: círculo gris (rediseño de botones 2026-12-03, 10A). */
const ICON_BTN = buttonVariants({ variant: 'secondary', size: 'icon', className: 'shrink-0' })

/**
 * Controles de la vista por semana: qué cancha mirar y a qué semana ir. El
 * cambio entre Día, Semana y Lista vive en `GrillaTabs`.
 * Todo es URL (`?view=week&court=…&date=…`): sin estado propio, el servidor
 * trae los turnos que corresponden y recargar o compartir el link da lo mismo.
 *
 * En escritorio va en la barra superior; en el teléfono, donde esa barra la
 * ocupa la marca, va en una fila arriba de la matriz.
 */
export function GrillaViewSwitch({ view, date, courtId, courts }: Props) {
  const router = useRouter()
  if (view !== 'week') return null

  // Se dibuja dos veces (la barra de arriba en escritorio y la fila del celular): el `id` no se repite.
  const courtSelect = (id: string) => (
    <SelectMenu
      id={id}
      aria-label="Cancha"
      value={courtId}
      onChange={(next) => router.push(weekHref(date, next))}
      // 44 px en el teléfono, 36 con mouse (la barra de arriba es baja).
      className="h-11 w-auto min-w-28 max-w-44 shrink-0 rounded-lg bg-card pl-3 pr-8 text-sm font-medium md:h-9"
      options={courts.map((c) => ({ value: c.id, label: c.name }))}
    />
  )

  const weekNav = (
    <div className="flex shrink-0 items-center gap-1">
      <Link
        href={weekHref(addDays(date, -7), courtId)}
        aria-label="Semana anterior"
        className={ICON_BTN}
      >
        <CaretLeftIcon aria-hidden />
      </Link>
      <span className="min-w-24 whitespace-nowrap text-center text-sm font-semibold tabular-nums text-foreground">
        {weekLabel(date)}
      </span>
      <Link
        href={weekHref(addDays(date, 7), courtId)}
        aria-label="Semana siguiente"
        className={ICON_BTN}
      >
        <CaretRightIcon aria-hidden />
      </Link>
      <Link
        href={`/grilla?view=week&court=${courtId}`}
        className={buttonVariants({ variant: 'outline', size: 'sm', className: 'shrink-0' })}
      >
        Hoy
      </Link>
    </div>
  )

  return (
    <>
      <AdminHeaderSlot>
        <div className="hidden min-w-0 items-center gap-2 lg:flex">
          {courtSelect('grilla-court-barra')}
          {weekNav}
        </div>
      </AdminHeaderSlot>

      <div className="flex shrink-0 flex-wrap items-center gap-2 lg:hidden">
        {courtSelect('grilla-court')}
        {weekNav}
      </div>
    </>
  )
}
