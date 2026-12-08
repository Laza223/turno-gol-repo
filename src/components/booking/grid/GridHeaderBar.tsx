'use client'

import { useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  ListChecks,
  Share2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatArs } from '@/lib/format'
import { PENDING_CHARGE_BADGE } from '@/lib/booking/slot-visual'
import { TONE_BADGE } from '@/lib/status-tone'
import { addDays } from '@/lib/booking/grid-cells'
import { AdminHeaderSlot } from '@/components/layout/admin-header-slot'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { WeekStrip } from '../WeekStrip'
import { GridLegend } from './GridLegend'

type Props = {
  date: string
  /** Fecha larga localizada, ya resuelta por el padre (ej. "Vie 12 de junio"). */
  dateLabel: string
  /** Hoy (día operativo); string vacío antes de la hidratación. */
  today: string
  /** El día operativo en el instante del click, para el botón "Hoy". */
  resolveToday: () => string
  onNavigate: (date: string) => void
  /** Lo que falta cobrar de los turnos visibles (BookingGrid, sumPendingCents). */
  pendingSummary?: { totalCents: number; count: number }
  /** Resaltar sólo los turnos que deben plata. Lo enciende el chip. */
  highlightPending: boolean
  onToggleHighlight: () => void
  /** Abre la placa de turnos libres para historias. Sin esto el botón no se dibuja (stories, tests). */
  onOpenStory?: () => void
  /** "Saldar varios": prende la selección de turnos para saldarlos juntos. */
  batchSelecting?: boolean
  onToggleBatchSelect?: () => void
  /** Abre las tarjetas de los turnos en rojo ("Cobrar varios"). El padre solo lo pasa mirando la noche vigente (día operativo). */
  onOpenChargeMany?: () => void
}

/**
 * "Viernes 25 de septiembre" — el weekday completo (el padre solo pasa la
 * versión corta "Vie", que alcanza para la fila compacta del teléfono pero no
 * para el botón centrado del escritorio).
 */
function longWeekdayLabel(date: string): string {
  const raw = new Date(`${date}T12:00:00Z`).toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Argentina/Buenos_Aires',
  })
  // es-AR escribe "viernes, 25 de septiembre": la coma sobra en un título.
  const clean = raw.replace(',', '')
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}

/** "Dom 6 dic": la fecha del celular, que comparte la barra de arriba con Hoy, compartir y la vista. */
export function shortDateLabel(date: string): string {
  const parts = new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).formatToParts(new Date(`${date}T12:00:00Z`))
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    (parts.find((p) => p.type === type)?.value ?? '').replace('.', '')
  const weekday = get('weekday')
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${get('day')} ${get('month')}`
}

/**
 * El botón de fecha, compartido por escritorio y teléfono (solo cambia la
 * tipografía): abre un Popover con la `WeekStrip` (saltar dentro de la
 * semana) y un `<input type="date">` nativo (cualquier otro día). Reemplaza
 * al mini-calendario a mano que traía `WeekStrip` — más simple y con el
 * picker nativo del sistema en el teléfono.
 */
function DateButton({
  date,
  label,
  shortLabel,
  todayArt,
  isToday,
  compact,
  onNavigate,
}: {
  date: string
  label: string
  /** Escritorio angosto (debajo de `xl`): la fecha larga pisaría el segmento de la izquierda. */
  shortLabel?: string
  todayArt: string
  isToday: boolean
  compact: boolean
  onNavigate: (date: string) => void
}) {
  const [open, setOpen] = useState(false)
  const jump = (d: string) => {
    onNavigate(d)
    setOpen(false)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex min-w-0 items-center gap-1.5 rounded-lg transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
            compact ? 'h-11 shrink-0 px-2' : 'h-10 shrink-0 px-3',
          )}
        >
          <span
            className={cn(
              'truncate font-semibold text-foreground',
              compact ? 'text-sm' : 'text-sm whitespace-nowrap',
            )}
          >
            {shortLabel ? (
              <>
                <span className="hidden xl:inline">{label}</span>
                <span className="xl:hidden">{shortLabel}</span>
              </>
            ) : (
              label
            )}
          </span>
          {isToday && (
            <span className="shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              Hoy
            </span>
          )}
          <CalendarDays aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="sr-only">. Elegir otra fecha</span>
        </button>
      </PopoverTrigger>
      {/* En el celular la fecha está a la izquierda de la barra: el panel se
          abre desde ahí y nunca más ancho que la pantalla (los días scrollean). */}
      <PopoverContent
        align={compact ? 'start' : 'center'}
        collisionPadding={compact ? 8 : undefined}
        className={cn('w-auto p-3', compact && 'max-w-[calc(100vw-1rem)]')}
      >
        <WeekStrip date={date} todayArt={todayArt} onNavigate={jump} />
        <div className="mt-3 border-t border-border pt-3">
          <label
            htmlFor="grilla-date-input"
            className="mb-1 block text-xs font-medium text-muted-foreground"
          >
            Ir a otra fecha
          </label>
          <input
            id="grilla-date-input"
            type="date"
            value={date}
            onChange={(e) => {
              if (e.target.value) jump(e.target.value)
            }}
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

/**
 * Los controles de la Grilla, en la barra superior del panel.
 *
 * Variante "Entra entera" (decisión del dueño, 2026-09-25): la fecha se centra
 * en la barra (`absolute left-1/2 -translate-x-1/2` dentro del hueco de
 * {@link AdminHeaderSlot}, que ahora es `relative`) con `‹ [fecha] ›` a los
 * costados — la semana completa que mostraba `WeekStrip` inline se mudó
 * adentro del Popover que abre al tocar la fecha, junto con un date-picker
 * nativo para saltar a cualquier día.
 *
 * Dos versiones porque son dos pantallas distintas: en escritorio entra
 * `‹ fecha › + chip + menú` en la barra; en el teléfono la barra ya está
 * ocupada por la marca, así que la fila vive arriba de la matriz.
 */
export function GridHeaderBar({
  date,
  dateLabel,
  today,
  resolveToday,
  onNavigate,
  pendingSummary,
  highlightPending,
  onToggleHighlight,
  onOpenStory,
  batchSelecting = false,
  onToggleBatchSelect,
  onOpenChargeMany,
}: Props) {
  const isToday = today !== '' && date === today
  const hasPending = !!pendingSummary && pendingSummary.count > 0
  const PendingIcon = PENDING_CHARGE_BADGE.icon

  // Se recalcula al click (no se usa `today`) para no depender de la
  // hidratación ni del refresco de 60 s de useArtNow: evita quedar sin navegar
  // antes de hidratar y el desfasaje de hasta 60 s cruzando el cambio de día.
  const goToday = () => onNavigate(resolveToday())

  // El aviso de lo jugado y no cobrado. Mirando la noche vigente es también la
  // puerta a "Cobrar varios" (decisión del dueño, 2026-12-06: que esté pero sin
  // hacer ruido); en otro día resalta esos turnos en la matriz, como siempre.
  const chipOpensCharge = !!onOpenChargeMany
  const pendingAriaLabel = hasPending
    ? `${pendingSummary.count} sin cobrar · ${formatArs(pendingSummary.totalCents)}. ${chipOpensCharge ? 'Cobrar' : 'Resaltar esos turnos'}`
    : ''
  const pendingChip = hasPending ? (
    <button
      type="button"
      onClick={chipOpensCharge ? onOpenChargeMany : onToggleHighlight}
      aria-pressed={chipOpensCharge ? undefined : highlightPending}
      aria-haspopup={chipOpensCharge ? 'dialog' : undefined}
      aria-label={pendingAriaLabel}
      className={cn(
        // 48 px en el teléfono y 40 en la barra de escritorio (rediseño de botones 2026-12-03).
        'inline-flex h-12 shrink-0 items-center gap-2 rounded-full pl-2.5 pr-3 text-sm font-semibold whitespace-nowrap transition-colors lg:h-10',
        'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
        // La receta del badge de "No cobrado" (rojo, texto 700/300 verificado
        // en AA): el chip nombra el mismo hecho que la celda y la fila de Hoy,
        // así que no puede venir en otro color. Fue ámbar del 2026-09-24 al
        // 2026-09-25 ("por cobrar, no alarma"); el dueño lo volvió a rojo.
        TONE_BADGE[PENDING_CHARGE_BADGE.tone],
        'hover:bg-destructive/15 dark:hover:bg-destructive/20',
        !chipOpensCharge && highlightPending && 'bg-destructive/20 ring-2 dark:bg-destructive/25',
      )}
    >
      <PendingIcon aria-hidden className="h-4 w-4 shrink-0" />
      {/* "11 sin cobrar · $ 460.000": primero cuántos turnos (lo que se busca en
          la matriz), después la plata. Sin `opacity-*`: sobre el rojo encendido
          el texto pierde contraste (axe). */}
      <span className="tabular-nums">{pendingSummary.count} sin cobrar</span>
      <span className="font-medium tabular-nums">· {formatArs(pendingSummary.totalCents)}</span>
      {chipOpensCharge && (
        <span className="inline-flex items-center font-bold">
          · Cobrar
          <ChevronRight aria-hidden className="h-4 w-4" />
        </span>
      )}
    </button>
  ) : null

  const storyLabel = 'Compartir turnos libres en una historia'

  // Escritorio: un ícono más en la barra, junto a "⋯". Sin etiqueta: con el chip
  // de "sin cobrar" y la fecha centrada, la barra no tiene ancho de sobra.
  const storyButton = onOpenStory ? (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          onClick={onOpenStory}
          aria-label={storyLabel}
        >
          <Share2 aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Compartir turnos libres</TooltipContent>
    </Tooltip>
  ) : null

  // La leyenda dejó de ser una fila fija al pie de la matriz: la lee alguien
  // nuevo durante su primera semana y después nadie, y ahí abajo le sacaba una
  // línea entera de alto a la grilla en 1366×768.
  const moreMenu = (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          aria-label="Ver significado de los colores"
        >
          <Ellipsis aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-3">
        {onToggleBatchSelect && (
          <div className="mb-3 border-b border-border pb-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={onToggleBatchSelect}
            >
              {batchSelecting ? <X aria-hidden /> : <ListChecks aria-hidden />}
              <span>{batchSelecting ? 'Salir de selección múltiple' : 'Saldar varios turnos'}</span>
            </Button>
          </div>
        )}
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          ¿Qué significa cada color?
        </p>
        <GridLegend />
      </PopoverContent>
    </Popover>
  )

  // Si el día mostrado no es hoy, en vez de la pastilla "Hoy" (que ya no cabe
  // dentro del botón porque la fecha deja de ser la de hoy) va este botón que
  // vuelve.
  const todayButton = !isToday ? (
    <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={goToday}>
      Hoy
    </Button>
  ) : null

  return (
    <>
      <AdminHeaderSlot>
        <div className="hidden flex-1 items-center justify-end gap-2 lg:flex">
          {/* Centrada contra la barra superior entera (es `fixed`, así que es
              el bloque contenedor del `absolute`): así cae sobre el centro de
              la grilla de abajo. Contra el hueco del slot quedaba corrida a la
              derecha lo que mide el nombre del complejo. Debajo de `xl` va la
              fecha corta para no pisar el segmento "Grilla | Agenda". */}
          <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  onClick={() => onNavigate(addDays(date, -1))}
                  aria-label="Día anterior"
                >
                  <ChevronLeft aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Día anterior</TooltipContent>
            </Tooltip>
            <DateButton
              date={date}
              label={longWeekdayLabel(date)}
              shortLabel={dateLabel}
              todayArt={today}
              isToday={isToday}
              compact={false}
              onNavigate={onNavigate}
            />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  onClick={() => onNavigate(addDays(date, 1))}
                  aria-label="Día siguiente"
                >
                  <ChevronRight aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Día siguiente</TooltipContent>
            </Tooltip>
            {todayButton}
          </div>
          {pendingChip}
          {storyButton}
          {moreMenu}
        </div>
      </AdminHeaderSlot>

      {/* Celular y tablet (rediseño mobile, 2026-12-07): la fila de la fecha
          sube a la barra fija de arriba y la marca se va (`data-title-back`).
          Sin flechas: la fecha abre los 7 días y "Ir a otra fecha". */}
      <AdminHeaderSlot>
        <div data-title-back="" className="flex min-w-0 flex-1 items-center gap-1.5 lg:hidden">
          <DateButton
            date={date}
            label={shortDateLabel(date)}
            todayArt={today}
            isToday={isToday}
            compact
            onNavigate={onNavigate}
          />
          {!isToday && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 shrink-0 px-3 md:h-9"
              onClick={goToday}
            >
              Hoy
            </Button>
          )}
          {onOpenStory && (
            <Button
              type="button"
              variant="secondary"
              className="ml-auto size-9 shrink-0 p-0"
              onClick={onOpenStory}
              aria-label={storyLabel}
            >
              <Share2 aria-hidden />
            </Button>
          )}
        </div>
      </AdminHeaderSlot>

      {/* La tira de lo jugado y no cobrado: solo si hay algo. A la izquierda el
          mismo gesto del chip; a la derecha "Saldar varios". De borde a borde,
          como la matriz (el `-mx` es el `px` del main). */}
      {hasPending && (
        <div
          className={cn(
            // `mb-0`: pisa el `space-y-4` del padre, la matriz va pegada abajo.
            '-mx-4 -mt-4 mb-0 flex h-[34px] shrink-0 items-center justify-between gap-2 px-3 text-[13px] sm:-mx-6 lg:hidden',
            TONE_BADGE[PENDING_CHARGE_BADGE.tone],
            'ring-0 border-b border-destructive/25',
          )}
        >
          <button
            type="button"
            onClick={chipOpensCharge ? onOpenChargeMany : onToggleHighlight}
            aria-pressed={chipOpensCharge ? undefined : highlightPending}
            aria-haspopup={chipOpensCharge ? 'dialog' : undefined}
            aria-label={pendingAriaLabel}
            className={cn(
              'inline-flex h-full min-w-0 items-center gap-1.5 font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
              !chipOpensCharge && highlightPending && 'underline underline-offset-4',
            )}
          >
            <PendingIcon aria-hidden className="h-4 w-4 shrink-0" />
            <span className="truncate tabular-nums">
              {pendingSummary.count} sin cobrar · {formatArs(pendingSummary.totalCents)}
            </span>
          </button>
          {onToggleBatchSelect && (
            <button
              type="button"
              onClick={onToggleBatchSelect}
              className="inline-flex h-full shrink-0 items-center font-bold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {batchSelecting ? (
                'Cancelar selección'
              ) : (
                <>
                  Saldar varios
                  <ChevronRight aria-hidden className="h-4 w-4" />
                </>
              )}
            </button>
          )}
        </div>
      )}
    </>
  )
}
