import { matchdayDayTime } from '@/modules/rival/matchday-display'
import type { GridOption } from '@/modules/rival/matchday.types'

/**
 * Piezas del vínculo con el turno de la grilla (maquetas 1A, 1B, 1C y 1E), compartidas por Armar
 * y la hoja "Vincular turno" de La cancha. Nunca muestran el nombre con que está anotado el turno:
 * solo cancha y formato (la base tampoco lo devuelve).
 */

/** "Cancha 2 · Fútbol 5". */
export const optionLabel = (o: Pick<GridOption, 'courtName' | 'format'>) =>
  `${o.courtName} · Fútbol ${o.format}`

/** Por qué es este turno: a tu nombre, al nombre que escribiste o el turno fijo del grupo. */
export function foundReason(o: Pick<GridOption, 'source'>, byWrittenName: boolean): string {
  if (o.source === 'fijo') return 'Es el mismo turno fijo del grupo.'
  if (o.source === 'own') return 'Es tu reserva.'
  return byWrittenName
    ? 'Lo anotó el complejo a ese nombre.'
    : 'Te lo anotó el complejo a tu nombre.'
}

/** La tarjeta verde "Encontramos tu turno" (1A) o el turno a confirmar de la hoja (1E). */
export function FoundCard({
  title,
  option,
  startsAt,
  reason,
  onDismiss,
  dismissLabel,
}: {
  title: string
  option: GridOption
  startsAt: Date
  reason: string
  onDismiss?: () => void
  dismissLabel?: string
}) {
  return (
    <div className="rs-found" role="status">
      <span className="rs-dot" aria-hidden="true" />
      <div>
        <b>{title}</b>
        <span>
          {optionLabel(option)} · {matchdayDayTime(startsAt)}
        </span>
        <span className="rs-why">{reason}</span>
        {onDismiss ? (
          <button type="button" className="rs-text-btn" onClick={onDismiss}>
            {dismissLabel ?? 'No es mi turno'}
          </button>
        ) : null}
      </div>
    </div>
  )
}

/** "¿Cuál es tu turno?" (1C): una opción por cancha y "Ninguno de estos". */
export function CourtChoice({
  name,
  options,
  startsAt,
  value,
  onChange,
  noneHint,
}: {
  name: string
  options: GridOption[]
  startsAt: Date
  /** `null` = "Ninguno de estos". */
  value: string | null
  onChange: (courtId: string | null) => void
  noneHint: string
}) {
  return (
    <fieldset>
      <legend className="rs-section">¿Cuál es tu turno?</legend>
      {options.map((o) => (
        <label key={o.courtId} className="rs-court-opt">
          <input
            type="radio"
            name={name}
            checked={value === o.courtId}
            onChange={() => onChange(o.courtId)}
          />
          <span className="rs-radio" aria-hidden="true" />
          <span>
            <b>{optionLabel(o)}</b>
            <span>{matchdayDayTime(startsAt)}</span>
          </span>
        </label>
      ))}
      <label className="rs-court-opt">
        <input type="radio" name={name} checked={value === null} onChange={() => onChange(null)} />
        <span className="rs-radio" aria-hidden="true" />
        <span>
          <b>Ninguno de estos</b>
          <span>{noneHint}</span>
        </span>
      </label>
    </fieldset>
  )
}

/** "¿A nombre de quién lo anotó el encargado?" con "Buscar" (1B). */
export function NameSearch({
  id,
  value,
  onChange,
  onSearch,
  pending,
  error,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  onSearch: () => void
  pending: boolean
  error: string | null
}) {
  return (
    <div className="rs-field">
      <label htmlFor={id}>¿A nombre de quién lo anotó el encargado?</label>
      <div className="rs-search">
        <input
          id={id}
          className="rs-input"
          value={value}
          maxLength={40}
          autoComplete="off"
          enterKeyHint="search"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              onSearch()
            }
          }}
        />
        <button
          type="button"
          className="rs-ghost"
          disabled={pending || value.trim() === ''}
          aria-busy={pending}
          onClick={onSearch}
        >
          {pending ? 'Buscando…' : 'Buscar'}
        </button>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="rs-error">
          {error}
        </p>
      ) : null}
    </div>
  )
}
