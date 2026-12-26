import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { matchdayDayTime, matchdayTitle } from '@/modules/rival/matchday-display'
import { MATCHDAY_FORMATS } from '@/modules/rival/matchday.schema'
import type { ArmarBooking, ArmarOptions, MyFijo } from '@/modules/rival/matchday.types'

/** La reserva de la que sale el partido (`?reserva=`). */
export function BookingPill({ booking }: { booking: ArmarBooking }) {
  return (
    <div className="rs-booking-pill">
      <b>
        {matchdayTitle({ tenantName: booking.tenantName, courtName: booking.courtName })} · F
        {booking.format}
      </b>
      <span>{matchdayDayTime(booking.startsAt)} · Turno reservado</span>
    </div>
  )
}

/** Qué se arma: un partido suelto, una fecha de un Fijo o un partido de mi club. */
export type ArmarKind = 'casual' | 'fijo' | 'club'

/**
 * Una fila que se desliza con el dedo. Lo elegido entra en pantalla al montar: el día o la hora
 * pueden venir puestos y quedar fuera de los 390 px. Sin nada elegido, entra lo marcado con
 * `data-start`.
 */
function Strip({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div
      ref={(el) => {
        const on =
          el?.querySelector<HTMLElement>('[aria-pressed="true"]') ??
          el?.querySelector<HTMLElement>('[data-start]')
        if (el && on && !el.dataset.placed) {
          el.dataset.placed = '1'
          el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
        }
      }}
      className={cn('ra-strip', className)}
      role="group"
      aria-label={label}
    >
      {children}
    </div>
  )
}

/** Suelto, cada Fijo, un Fijo nuevo o Mi Club: todo en una fila. */
export function KindPicker({
  canCreateAny,
  kind,
  onKind,
  fijos,
  fijoId,
  onFijo,
  club = null,
}: {
  /** Mi club, si puedo armar un partido de club (capitán o subcapitán, oficial con 5 o más). */
  club?: { name: string } | null
  canCreateAny: boolean
  kind: ArmarKind
  onKind: (kind: ArmarKind) => void
  fijos: MyFijo[]
  fijoId: string
  onFijo: (id: string) => void
}) {
  const pickFijo = (id: string) => {
    onKind('fijo')
    onFijo(id)
  }
  const hint =
    kind === 'club' && club
      ? `${club.name} contra otro club, por un resultado oficial.`
      : kind === 'fijo' && fijoId === 'new'
        ? 'El mismo grupo todas las semanas, este día y a esta hora.'
        : null
  return (
    <>
      <Strip label="Qué partido es">
        {canCreateAny ? (
          <button
            type="button"
            className="rs-pill"
            aria-pressed={kind === 'casual'}
            onClick={() => onKind('casual')}
          >
            Suelto
          </button>
        ) : null}
        {fijos.map((f) => (
          <button
            key={f.id}
            type="button"
            className="rs-pill"
            aria-pressed={kind === 'fijo' && fijoId === f.id}
            onClick={() => pickFijo(f.id)}
          >
            {f.name}
          </button>
        ))}
        {canCreateAny ? (
          <button
            type="button"
            className="rs-pill"
            aria-pressed={kind === 'fijo' && fijoId === 'new'}
            onClick={() => pickFijo('new')}
          >
            Fijo nuevo
          </button>
        ) : null}
        {club ? (
          <button
            type="button"
            className="rs-pill"
            aria-pressed={kind === 'club'}
            onClick={() => onKind('club')}
          >
            Mi Club
          </button>
        ) : null}
      </Strip>
      {hint ? <p className="rs-hint">{hint}</p> : null}
    </>
  )
}

/** F4 a F11. Con el turno encontrado el formato es el de su cancha y no se elige. */
export function FormatPicker({
  format,
  linkedFormat,
  onFormat,
}: {
  format: number
  linkedFormat: number | null
  onFormat: (format: number) => void
}) {
  if (linkedFormat !== null) {
    return <p className="ra-fixed">Fútbol {linkedFormat}, como tu turno</p>
  }
  return (
    <div className="ra-formats" role="group" aria-label="Formato">
      {MATCHDAY_FORMATS.map((f) => (
        <button key={f} type="button" aria-pressed={format === f} onClick={() => onFormat(f)}>
          F{f}
        </button>
      ))}
    </div>
  )
}

/** ¿Hay arqueros o rotan? Cambia el dibujo: rotando no hay arcos para elegir. */
export function GoalPicker({
  rotating,
  onRotating,
}: {
  rotating: boolean
  onRotating: (rotating: boolean) => void
}) {
  return (
    <div className="rs-seg rs-seg--full ra-goal" role="group" aria-label="El arco">
      <button type="button" aria-pressed={!rotating} onClick={() => onRotating(false)}>
        Con arqueros
      </button>
      <button type="button" aria-pressed={rotating} onClick={() => onRotating(true)}>
        Rotamos el arco
      </button>
    </div>
  )
}

/** Debajo de la cancha: mi lugar y cuántos entran. */
export function SeatBar({
  playing,
  onNotPlaying,
  maxStarters,
  range,
  onMaxStarters,
  fixedQuota = null,
}: {
  playing: boolean
  onNotPlaying: () => void
  maxStarters: number
  range: { min: number; max: number }
  onMaxStarters: (n: number) => void
  /** Partido de club: el cupo no se elige (es por club). */
  fixedQuota?: string | null
}) {
  return (
    <>
      <div className="ra-seatbar">
        <div>
          <b>{playing ? 'Vos jugás' : 'Lo armás pero no jugás'}</b>
          {playing ? (
            <button type="button" className="ra-link" onClick={onNotPlaying}>
              Lo armo pero no juego
            </button>
          ) : (
            <small>Si jugás, tocá un lugar.</small>
          )}
        </div>
        {fixedQuota ? null : (
          <div className="rs-stepper" role="group" aria-label="Cuántos en cancha">
            <button
              type="button"
              aria-label="Uno menos"
              disabled={maxStarters <= range.min}
              onClick={() => onMaxStarters(maxStarters - 1)}
            >
              −
            </button>
            <span className="ra-count">
              <output aria-live="polite">{maxStarters}</output> en cancha
            </span>
            <button
              type="button"
              aria-label="Uno más"
              disabled={maxStarters >= range.max}
              onClick={() => onMaxStarters(maxStarters + 1)}
            >
              +
            </button>
          </div>
        )}
      </div>
      {fixedQuota ? <p className="rs-hint">{fixedQuota}</p> : null}
    </>
  )
}

const DOW = new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: 'UTC' })

/** "2026-12-25" → "vie". */
const shortDay = (date: string) =>
  DOW.format(new Date(`${date}T12:00:00Z`))
    .replace('.', '')
    .slice(0, 3)

/** Sin reserva: el día y la hora con un toque. Con Fijo, solo sus fechas (la hora es la suya). */
export function SlotStrips({
  days,
  today,
  date,
  onDate,
  hours,
  closed = false,
  time,
  onTime,
}: {
  days: string[]
  today: string
  date: string
  onDate: (date: string) => void
  /** `null` = la hora no se elige (la del Fijo) o falta el complejo. */
  hours: string[] | null
  /** El complejo figura cerrado ese día: van todas las horas, con el aviso. */
  closed?: boolean
  time: string
  onTime: (time: string) => void
}) {
  // La tira abre donde se juega: a las 19:00 y no en la primera hora libre de la mañana.
  const start = hours?.find((t) => t >= '19:00')
  return (
    <>
      <Strip label="Día" className="ra-days">
        {days.map((d) => (
          <button key={d} type="button" aria-pressed={d === date} onClick={() => onDate(d)}>
            {d === today ? 'Hoy' : shortDay(d)} <b>{Number(d.slice(8))}</b>
          </button>
        ))}
      </Strip>
      {hours === null ? null : hours.length === 0 ? (
        <p className="rs-error">Ese día ya no quedan horarios. Elegí otro día.</p>
      ) : (
        <>
          <Strip label="Hora" className="ra-hours">
            {hours.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={t === time}
                data-start={t === start ? '' : undefined}
                onClick={() => onTime(t)}
              >
                {t}
              </button>
            ))}
          </Strip>
          {closed ? (
            <p className="rs-amber">
              Ese día el complejo figura cerrado en TurnoGol. Si tenés la cancha igual, elegí tu
              hora.
            </p>
          ) : null}
        </>
      )}
    </>
  )
}

/** El complejo en una fila. "Cambiar" es el selector del teléfono, encima de toda la fila. */
export function TenantRow({
  id,
  name,
  tenants,
  tenantId,
  onTenant,
  note,
}: {
  id: string
  name: string
  /** `null` = no se cambia (es el del Fijo). */
  tenants: ArmarOptions['tenants'] | null
  tenantId: string
  onTenant: (id: string) => void
  note: string | null
}) {
  return (
    <div className="ra-row">
      <div>
        <b>{name || 'Elegí tu complejo'}</b>
        {note ? <small className="ra-warn">{note}</small> : null}
      </div>
      {tenants && tenants.length > 1 ? (
        <>
          <span className="ra-go" aria-hidden="true">
            {tenantId ? 'Cambiar' : 'Elegir'}
          </span>
          <label htmlFor={id} className="sr-only">
            Complejo
          </label>
          <select id={id} value={tenantId} onChange={(e) => onTenant(e.target.value)}>
            {tenantId ? null : (
              <option value="" disabled>
                Elegí tu complejo
              </option>
            )}
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.city ? ` · ${t.city}` : ''}
              </option>
            ))}
          </select>
        </>
      ) : null}
    </div>
  )
}

/** La entrada a "Pegá la lista" y, ya pegada, cuántos van. */
export function ListRow({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button type="button" className="ra-row" onClick={onOpen}>
      <span>
        <b>
          {count === 0
            ? '¿Ya tenés la lista?'
            : count === 1
              ? '1 que pegaste'
              : `${count} que pegaste`}
        </b>
        <small>{count === 0 ? 'Pegala como está en WhatsApp' : 'Ya están en la cancha'}</small>
      </span>
      <span className="ra-go">{count === 0 ? 'Pegar' : 'Cambiar'}</span>
    </button>
  )
}

/** Con la lista puesta: cuántos van. */
export function ListMeter({
  total,
  max,
  withMe,
}: {
  total: number
  max: number
  /** Juego: el total me cuenta, y el número de la lista no. */
  withMe: boolean
}) {
  const full = total >= max
  return (
    <div className="ra-meter">
      <p>
        <span>
          <b>{total}</b> de {max} en cancha{withMe ? ', con vos' : ''}
        </span>
        <span className={full ? 'ra-full' : undefined}>
          {full ? 'Completo' : max - total === 1 ? 'Falta 1' : `Faltan ${max - total}`}
        </span>
      </p>
      <div className="rs-meter" aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <i key={i} data-on={i < total ? 'true' : 'false'} />
        ))}
      </div>
    </div>
  )
}
