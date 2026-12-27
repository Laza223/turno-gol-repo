import {
  ArrowsClockwiseIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CaretRightIcon,
  ClipboardTextIcon,
  ClockIcon,
  MapPinIcon,
} from '@phosphor-icons/react/ssr'
import { capitalizeFirst } from '@/lib/format'
import { cn } from '@/lib/utils'
import { isoWeekdayOf, matchdayTitle } from '@/modules/rival/matchday-display'
import type { ArmarBooking, MyFijo } from '@/modules/rival/matchday.types'
import { addDays } from '@/shared/dates/art'
import { BackLink } from '../stadium/BackLink'
import type { useArmarGridLink } from './ArmarGridLink'
import { GloveIcon } from './ArmarPitch'

/** Qué se arma: un partido suelto, una fecha de un Fijo o un partido de mi club. */
export type ArmarKind = 'casual' | 'fijo' | 'club'

const SHORT_DOW = new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: 'UTC' })

const WEEKDAY_PLURAL: Record<number, string> = {
  1: 'lunes',
  2: 'martes',
  3: 'miércoles',
  4: 'jueves',
  5: 'viernes',
  6: 'sábados',
  7: 'domingos',
}

/** "2026-12-14" → "Lun 14". */
function shortDayWithNum(date: string): string {
  const dow = SHORT_DOW.format(new Date(`${date}T12:00:00Z`))
    .replace('.', '')
    .slice(0, 3)
  return `${capitalizeFirst(dow)} ${Number(date.slice(8))}`
}

/** Etiqueta legible para la tarjeta y la hoja de Día: "Hoy · Lun 14", "Mañana · Mar 15" o "Mié 16". */
export function formatDayLabel(date: string, today: string): string {
  if (!date) return 'Elegí el día'
  const base = shortDayWithNum(date)
  if (date === today) return `Hoy · ${base}`
  if (date === addDays(today, 1)) return `Mañana · ${base}`
  return base
}

/** "2026-12-19" → "sábados". */
export function weekdayPluralOf(date: string): string {
  if (!date) return 'días'
  return WEEKDAY_PLURAL[isoWeekdayOf(date)] ?? 'días'
}

/** Encabezado compacto en 1 sola línea: volver, título y acceso liviano a pegar lista. */
export function ArmarHeader({
  booking,
  showList,
  listCount,
  onOpenList,
}: {
  booking: ArmarBooking | null
  showList: boolean
  listCount: number
  onOpenList: () => void
}) {
  return (
    <header className="ra-head">
      <div className="ra-head-left">
        <BackLink {...(booking ? { href: '/mis-reservas' } : {})} />
        <h1 className="ra-title">Armar partido</h1>
      </div>
      {showList ? (
        <button
          type="button"
          className={cn('ra-paste-btn', listCount > 0 && 'ra-pill--active')}
          onClick={onOpenList}
        >
          <ClipboardTextIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{listCount > 0 ? `Lista · ${listCount}` : 'Pegar lista'}</span>
        </button>
      ) : null}
    </header>
  )
}

/** Barra compacta de 2 controles sobre la cancha: formato/cupos y arqueros. */
export function PitchControlsBar({
  format,
  maxStarters,
  formatEditable,
  isClub,
  rotating,
  onOpenFormat,
  onToggleGoal,
}: {
  format: number
  maxStarters: number
  /** Permite abrir el bottom sheet de formato y cupos. */
  formatEditable: boolean
  isClub: boolean
  rotating: boolean
  onOpenFormat: () => void
  onToggleGoal: () => void
}) {
  const formatText = isClub ? `F${format} · Club` : `F${format} · ${maxStarters} jug.`
  return (
    <div className="ra-bar">
      {formatEditable ? (
        <button type="button" className="ra-ctrl-btn" onClick={onOpenFormat}>
          <span className="sr-only">Formato y cupos: </span>
          <span>{formatText}</span>
          <CaretDownIcon className="size-3.5 text-[var(--rs-muted)]" aria-hidden="true" />
        </button>
      ) : (
        <span className="ra-ctrl-btn ra-ctrl-btn--static">{formatText}</span>
      )}

      {isClub ? null : (
        <button
          type="button"
          className={cn('ra-ctrl-btn', !rotating && 'ra-ctrl-btn--active')}
          aria-pressed={!rotating}
          onClick={onToggleGoal}
        >
          <GloveIcon className="size-3.5 shrink-0" />
          <span>{rotating ? 'Rotamos el arco' : 'Con arqueros'}</span>
        </button>
      )}
    </div>
  )
}

/** Micro-barra discreta debajo de la cancha: guía corta y toggle "Solo lo armo, no juego". */
export function PitchFooterBar({
  playing,
  rotating,
  onTogglePlay,
}: {
  playing: boolean
  rotating: boolean
  onTogglePlay: () => void
}) {
  const hint = !playing
    ? 'No ocupás lugar en la cancha'
    : rotating
      ? 'Tocá tu lugar en la cancha'
      : 'Tocá tu lugar o un arco'
  return (
    <div className="ra-pitch-foot">
      <p className="ra-pitch-hint">{hint}</p>
      <button
        type="button"
        className={cn('ra-play-toggle', !playing && 'ra-play-toggle--active')}
        aria-pressed={!playing}
        onClick={onTogglePlay}
      >
        Solo lo armo, no juego
      </button>
    </div>
  )
}

/** Dos tarjetas lado a lado (Día y Hora) en la zona del pulgar. */
export function WhenCards({
  date,
  today,
  time,
  dayLocked,
  hourLocked,
  needsTenant,
  onOpenDay,
  onOpenHour,
}: {
  date: string
  today: string
  time: string
  dayLocked: boolean
  hourLocked: boolean
  needsTenant: boolean
  onOpenDay: () => void
  onOpenHour: () => void
}) {
  const dayText = formatDayLabel(date, today)
  const hourText = time ? `${time} hs` : needsTenant ? 'Elegí complejo' : 'Elegir'
  return (
    <div className="ra-when-grid">
      <button
        type="button"
        className={cn('ra-card-btn', dayLocked && 'ra-card-btn--locked')}
        disabled={dayLocked}
        onClick={onOpenDay}
      >
        <span className="ra-card-eyebrow">
          <CalendarBlankIcon className="size-3 shrink-0" aria-hidden="true" />
          <span>Día</span>
        </span>
        <span className="ra-card-val-row">
          <span className="ra-card-val">{dayText}</span>
          {dayLocked ? null : (
            <CaretDownIcon
              className="size-3.5 shrink-0 text-[var(--rs-muted)]"
              aria-hidden="true"
            />
          )}
        </span>
      </button>

      <button
        type="button"
        className={cn(
          'ra-card-btn',
          hourLocked && 'ra-card-btn--locked',
          !hourLocked && !time && !needsTenant && 'ra-card-btn--pending',
        )}
        disabled={hourLocked || needsTenant}
        onClick={onOpenHour}
      >
        <span className="ra-card-eyebrow">
          <ClockIcon className="size-3 shrink-0" aria-hidden="true" />
          <span>Hora</span>
        </span>
        <span className="ra-card-val-row">
          <span className={cn('ra-card-val', !time && 'ra-card-val--placeholder')}>{hourText}</span>
          {hourLocked || needsTenant ? null : (
            <CaretDownIcon
              className="size-3.5 shrink-0 text-[var(--rs-muted)]"
              aria-hidden="true"
            />
          )}
        </span>
      </button>
    </div>
  )
}

type ComplexStatus = {
  badge: string
  tone: 'green' | 'amber' | 'neutral'
  sub: string
  action: string
}

function complexStatusOf({
  booking,
  tenantId,
  kind,
  grid,
}: {
  booking: ArmarBooking | null
  tenantId: string
  kind: ArmarKind
  grid: ReturnType<typeof useArmarGridLink>
}): ComplexStatus {
  if (booking) {
    return {
      badge: 'Turno reservado',
      tone: 'green',
      sub: booking.courtName,
      action: '',
    }
  }
  if (!tenantId) {
    return {
      badge: 'Pendiente',
      tone: 'amber',
      sub: 'Elegí dónde se juega',
      action: 'Elegir',
    }
  }
  const { phase } = grid
  if (phase.kind === 'searching') {
    return {
      badge: 'Buscando…',
      tone: 'neutral',
      sub: 'Consultando turno en la grilla',
      action: 'Cambiar',
    }
  }
  if (phase.kind === 'found' && phase.options.length === 1) {
    const opt = phase.options[0]!
    return {
      badge: 'Turno confirmado',
      tone: 'green',
      sub:
        opt.source === 'fijo'
          ? `${opt.courtName} · Turno fijo`
          : `${opt.courtName} · F${opt.format}`,
      action: 'Cambiar',
    }
  }
  if (phase.kind === 'found' && phase.options.length > 1) {
    const picked = phase.options.find((o) => o.courtId === grid.courtId)
    return picked
      ? {
          badge: 'Turno confirmado',
          tone: 'green',
          sub: `${picked.courtName} · ${phase.options.length} turnos`,
          action: 'Elegir',
        }
      : {
          badge: 'Elegir cancha',
          tone: 'amber',
          sub: `${phase.options.length} turnos a esa hora`,
          action: 'Elegir',
        }
  }
  if (phase.kind === 'not_found' && phase.byName) {
    return {
      badge: 'Sin turno',
      tone: 'amber',
      sub: '¿A otro nombre? Buscalo acá',
      action: 'Buscar',
    }
  }
  if (phase.kind === 'blocked') {
    return {
      badge: 'Sin turno',
      tone: 'amber',
      sub: 'Tope diario de búsquedas',
      action: 'Ver',
    }
  }
  return {
    badge: 'Sin turno',
    tone: 'amber',
    sub: kind === 'club' ? 'Sin turno, no es oficial' : 'Se reserva con el complejo',
    action: 'Cambiar',
  }
}

/** Fila compacta de Complejo con estado del turno y acción Cambiar. */
export function ComplexRow({
  booking,
  name,
  tenantId,
  kind,
  grid,
  canOpen,
  onOpen,
}: {
  booking: ArmarBooking | null
  name: string
  tenantId: string
  kind: ArmarKind
  grid: ReturnType<typeof useArmarGridLink>
  canOpen: boolean
  onOpen: () => void
}) {
  const status = complexStatusOf({ booking, tenantId, kind, grid })
  const title = booking
    ? matchdayTitle({ tenantName: booking.tenantName, courtName: booking.courtName })
    : name || 'Elegí tu complejo'

  const content = (
    <>
      <div className="ra-row-main">
        <span className="ra-row-ico" aria-hidden="true">
          <MapPinIcon className="size-4" />
        </span>
        <div className="ra-row-copy">
          <span className="ra-row-title">{title}</span>
          <span className="ra-row-meta">
            <span className={cn('ra-badge', `ra-badge--${status.tone}`)}>{status.badge}</span>
            <span className="ra-row-sub">{status.sub}</span>
          </span>
        </div>
      </div>
      {canOpen && status.action ? (
        <span className="ra-row-action">
          <span>{status.action}</span>
          <CaretRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        </span>
      ) : null}
    </>
  )

  if (!canOpen) {
    return <div className="ra-row-card ra-row-card--static">{content}</div>
  }
  return (
    <button type="button" className="ra-row-card" onClick={onOpen}>
      <span className="sr-only">Complejo: </span>
      {content}
    </button>
  )
}

/**
 * Fila de Turno fijo: switch directo cuando solo alterna Suelto / Fijo nuevo, o selector de hoja
 * cuando el usuario tiene Fijos existentes o Mi Club.
 */
export function TurnoFijoRow({
  canCreateAny,
  kind,
  fijo,
  fijos,
  club,
  date,
  time,
  onToggleSimple,
  onOpenKindSheet,
}: {
  canCreateAny: boolean
  kind: ArmarKind
  fijo: MyFijo | null
  fijos: MyFijo[]
  club: { name: string } | null
  date: string
  time: string
  onToggleSimple: () => void
  onOpenKindSheet: () => void
}) {
  const simpleSwitch = canCreateAny && fijos.length === 0 && club === null
  const scheduleSummary = `Todos los ${weekdayPluralOf(date)}${time ? ` · ${time} hs` : ''}`

  if (simpleSwitch) {
    const on = kind === 'fijo'
    return (
      <button
        type="button"
        role="switch"
        aria-checked={on}
        className="ra-row-card"
        onClick={onToggleSimple}
      >
        <div className="ra-row-main">
          <span className={cn('ra-row-ico', on && 'ra-row-ico--on')} aria-hidden="true">
            <ArrowsClockwiseIcon className="size-4" />
          </span>
          <div className="ra-row-copy">
            <span className="ra-row-title">Turno fijo</span>
            <span className={cn('ra-row-sub', on && 'ra-row-sub--on')}>
              {on ? scheduleSummary : 'Repetir cada semana'}
            </span>
          </div>
        </div>
        <span className={cn('ra-switch', on && 'ra-switch--on')} aria-hidden="true">
          <span className="ra-switch-thumb" />
        </span>
      </button>
    )
  }

  const canChange = canCreateAny || fijos.length > 1
  const isFijo = kind === 'fijo'
  const isClub = kind === 'club' && club !== null
  const title = isClub ? `Mi Club · ${club.name}` : isFijo && fijo ? fijo.name : 'Turno fijo'
  const sub = isClub
    ? 'Contra otro club · resultado oficial'
    : isFijo
      ? scheduleSummary
      : 'Repetir cada semana o elegir un Fijo'

  const inner = (
    <>
      <div className="ra-row-main">
        <span
          className={cn('ra-row-ico', (isFijo || isClub) && 'ra-row-ico--on')}
          aria-hidden="true"
        >
          <ArrowsClockwiseIcon className="size-4" />
        </span>
        <div className="ra-row-copy">
          <span className="ra-row-title">{title}</span>
          <span className={cn('ra-row-sub', (isFijo || isClub) && 'ra-row-sub--on')}>{sub}</span>
        </div>
      </div>
      {canChange ? (
        <span className="ra-row-action">
          <span>Cambiar</span>
          <CaretRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        </span>
      ) : null}
    </>
  )

  if (!canChange) {
    return <div className="ra-row-card ra-row-card--static">{inner}</div>
  }
  return (
    <button type="button" className="ra-row-card" onClick={onOpenKindSheet}>
      <span className="sr-only">Tipo de partido: </span>
      {inner}
    </button>
  )
}

/** Micro-línea de estado justo arriba del CTA principal. */
export function StatusMicroLine({
  errorId,
  error,
  leftOut,
  canAddRoom,
  isClub,
  format,
  playing,
  listCount,
  maxStarters,
}: {
  errorId: string
  error: string | null
  leftOut: number
  canAddRoom: boolean
  isClub: boolean
  format: number
  playing: boolean
  listCount: number
  maxStarters: number
}) {
  if (error) {
    return (
      <p id={errorId} role="alert" className="ra-micro ra-micro--error">
        {error}
      </p>
    )
  }
  if (leftOut > 0) {
    return (
      <p className="ra-micro ra-micro--amber">
        {leftOut === 1 ? '1 de la lista quedó afuera.' : `${leftOut} de la lista quedaron afuera.`}{' '}
        {canAddRoom ? 'Sumá lugares en Formato.' : 'No entran más en esta cancha.'}
      </p>
    )
  }
  if (isClub) {
    return <p className="ra-micro">Juegan hasta {format + 2} por club, con suplentes.</p>
  }
  const total = listCount + (playing ? 1 : 0)
  const remaining = Math.max(0, maxStarters - total)
  if (remaining === 0) {
    return (
      <p className="ra-micro ra-micro--ok">
        Cancha completa · {total}/{maxStarters} lugares
      </p>
    )
  }
  const faltan = remaining === 1 ? 'Falta 1 lugar' : `Faltan ${remaining} lugares`
  if (playing && listCount === 0) {
    return <p className="ra-micro">Quedás anotado · {faltan}</p>
  }
  if (!playing && listCount === 0) {
    return <p className="ra-micro">Solo organizás · {maxStarters} lugares libres</p>
  }
  return (
    <p className="ra-micro">
      {total} de {maxStarters} en cancha{playing ? ' (con vos)' : ''} · {faltan}
    </p>
  )
}
