import type { ReactNode } from 'react'
import { matchdayDayTime, matchdayTitle } from '@/modules/rival/matchday-display'
import { MATCHDAY_FORMATS, type CreatorRole } from '@/modules/rival/matchday.schema'
import type { ArmarBooking, ArmarOptions, MyFijo } from '@/modules/rival/matchday.types'
import { dayLabel } from '@/modules/rival/rival-display'

const ROLES: { value: CreatorRole; label: string }[] = [
  { value: 'field', label: 'Jugador' },
  { value: 'goalkeeper', label: 'Arquero' },
  { value: 'none', label: 'No juego' },
]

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

/** "¿Qué partido es?": suelto o un Fijo, con los chips de Fijos y "+ Nuevo". */
/** Qué se arma: un partido suelto, una fecha de un Fijo o un partido de mi club. */
export type ArmarKind = 'casual' | 'fijo' | 'club'

function KindOption({
  name,
  value,
  kind,
  onKind,
  title,
  hint,
}: {
  name: string
  value: ArmarKind
  kind: ArmarKind
  onKind: (kind: ArmarKind) => void
  title: string
  hint: string
}) {
  return (
    <label className="rs-option">
      <input type="radio" name={name} checked={kind === value} onChange={() => onKind(value)} />
      <b>{title}</b>
      <small>{hint}</small>
    </label>
  )
}

export function KindPicker({
  name,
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
  name: string
  canCreateAny: boolean
  kind: ArmarKind
  onKind: (kind: ArmarKind) => void
  fijos: MyFijo[]
  fijoId: string
  onFijo: (id: string) => void
}) {
  return (
    <fieldset>
      <legend className="rs-section">¿Qué partido es?</legend>
      <div className="grid gap-2">
        {canCreateAny ? (
          <KindOption
            name={name}
            value="casual"
            kind={kind}
            onKind={onKind}
            title="Partido suelto"
            hint="Una sola fecha."
          />
        ) : null}
        <div className="rs-option">
          <label className="block">
            <input
              type="radio"
              name={name}
              checked={kind === 'fijo'}
              onChange={() => onKind('fijo')}
            />
            <b>Un Fijo</b>
            <small>El mismo grupo todas las semanas.</small>
          </label>
          {kind === 'fijo' ? (
            <div className="rs-chips" role="group" aria-label="Elegí el Fijo">
              {fijos.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="rs-pill"
                  aria-pressed={fijoId === f.id}
                  onClick={() => onFijo(f.id)}
                >
                  {fijoId === f.id ? '✓ ' : ''}
                  {f.name}
                </button>
              ))}
              {canCreateAny ? (
                <button
                  type="button"
                  className="rs-pill"
                  aria-pressed={fijoId === 'new'}
                  onClick={() => onFijo('new')}
                >
                  + Nuevo
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {club ? (
          <KindOption
            name={name}
            value="club"
            kind={kind}
            onKind={onKind}
            title="Partido de Mi Club"
            hint={`${club.name} contra otro club, por un resultado oficial.`}
          />
        ) : null}
      </div>
    </fieldset>
  )
}

/**
 * Sin reserva: complejo (o el del Fijo), día, hora, el turno de la grilla (`children`), formato y
 * el aviso ámbar. Con el turno encontrado (`linked`), el formato sale de su cancha y no hay aviso.
 * `slotNote = false` calla el aviso mientras busca o cuando el turno de la grilla ya dice lo mismo.
 */
export function ManualSlotFields({
  ids,
  fijo,
  fixedTenant = null,
  tenants,
  tenantId,
  onTenant,
  days,
  today,
  date,
  onDate,
  hours,
  time,
  onTime,
  format,
  onFormat,
  linked = false,
  slotNote = true,
  clubNote = false,
  children,
}: {
  /** Partido de club: el aviso dice que sin turno el resultado no es oficial. */
  clubNote?: boolean
  ids: string
  /** Con su día y hora fijos: solo se elige la fecha. */
  fijo: MyFijo | null
  /** Fijo en otro horario: el complejo no se cambia, el día y la hora sí. */
  fixedTenant?: string | null
  tenants: ArmarOptions['tenants']
  tenantId: string
  onTenant: (id: string) => void
  days: string[]
  today: string
  date: string
  onDate: (date: string) => void
  hours: string[]
  time: string
  onTime: (time: string) => void
  format: number
  onFormat: (format: number) => void
  linked?: boolean
  slotNote?: boolean
  children?: ReactNode
}) {
  return (
    <>
      {fijo ? (
        <div className="rs-field">
          <span className="rs-label">Complejo y hora</span>
          <p>
            {fijo.tenantName} · {fijo.localTime}
          </p>
        </div>
      ) : fixedTenant ? (
        <div className="rs-field">
          <span className="rs-label">Complejo</span>
          <p>{fixedTenant}</p>
        </div>
      ) : (
        <div className="rs-field">
          <label htmlFor={`${ids}-tenant`}>Complejo</label>
          <select
            id={`${ids}-tenant`}
            className="rs-input"
            value={tenantId}
            onChange={(e) => onTenant(e.target.value)}
          >
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.city ? ` · ${t.city}` : ''}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div className="rs-field">
          <label htmlFor={`${ids}-date`}>Día</label>
          <select
            id={`${ids}-date`}
            className="rs-input"
            value={date}
            onChange={(e) => onDate(e.target.value)}
          >
            {days.map((d) => (
              <option key={d} value={d}>
                {d === today ? 'Hoy' : dayLabel(d)}
              </option>
            ))}
          </select>
        </div>
        {fijo ? null : (
          <div className="rs-field">
            <label htmlFor={`${ids}-time`}>Hora</label>
            <select
              id={`${ids}-time`}
              className="rs-input"
              value={time}
              onChange={(e) => onTime(e.target.value)}
            >
              {hours.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {!fijo && hours.length === 0 ? (
        <p className="rs-error">Ese día ya no quedan horarios. Elegí otro día.</p>
      ) : null}
      {children}
      {linked ? null : (
        <>
          <div className="rs-field">
            <label htmlFor={`${ids}-format`}>Formato</label>
            <select
              id={`${ids}-format`}
              className="rs-input"
              value={format}
              onChange={(e) => onFormat(Number(e.target.value))}
            >
              {MATCHDAY_FORMATS.map((f) => (
                <option key={f} value={f}>
                  Fútbol {f}
                </option>
              ))}
            </select>
          </div>
          {slotNote ? (
            <p className="rs-amber">
              {clubNote
                ? 'Sin turno reservado en TurnoGol. Reservalo con el complejo y vinculalo desde el partido: sin turno, el resultado no es oficial.'
                : 'Sin turno reservado en TurnoGol. Sirve para juntar los "Voy". Reservalo con el complejo como siempre.'}
            </p>
          ) : null}
        </>
      )}
    </>
  )
}

/** "Ajuste rápido": cuántos en cancha y mi lugar. */
export function QuickSettings({
  ids,
  maxStarters,
  range,
  onMaxStarters,
  role,
  onRole,
  fixedQuota = null,
}: {
  /** Partido de club: el cupo no se elige (es por club). */
  fixedQuota?: string | null
  ids: string
  maxStarters: number
  range: { min: number; max: number }
  onMaxStarters: (update: (n: number) => number) => void
  role: CreatorRole
  onRole: (role: CreatorRole) => void
}) {
  return (
    <>
      <h2 className="rs-section">Ajuste rápido</h2>
      {fixedQuota ? (
        <p className="rs-card">{fixedQuota}</p>
      ) : (
        <div className="rs-card flex items-center justify-between">
          <span id={`${ids}-max`} className="font-semibold">
            En cancha
          </span>
          <div className="rs-stepper" role="group" aria-labelledby={`${ids}-max`}>
            <button
              type="button"
              aria-label="Uno menos"
              disabled={maxStarters <= range.min}
              onClick={() => onMaxStarters((n) => Math.max(range.min, n - 1))}
            >
              −
            </button>
            <output aria-live="polite">{maxStarters}</output>
            <button
              type="button"
              aria-label="Uno más"
              disabled={maxStarters >= range.max}
              onClick={() => onMaxStarters((n) => Math.min(range.max, n + 1))}
            >
              +
            </button>
          </div>
        </div>
      )}

      <div className="rs-card">
        <span id={`${ids}-role`} className="rs-label">
          Tu lugar
        </span>
        <div className="rs-chips" role="group" aria-labelledby={`${ids}-role`}>
          {ROLES.map((r) => (
            <button
              key={r.value}
              type="button"
              className="rs-pill"
              aria-pressed={role === r.value}
              onClick={() => onRole(r.value)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
