'use client'

import { CheckIcon, MinusIcon, PlusIcon } from '@phosphor-icons/react/ssr'
import { cn } from '@/lib/utils'
import { MATCHDAY_FORMATS } from '@/modules/rival/matchday.schema'
import type { ArmarOptions, MyFijo } from '@/modules/rival/matchday.types'
import { StadiumSheet } from '../stadium/StadiumSheet'
import { ArmarGridLink, type useArmarGridLink } from './ArmarGridLink'
import { formatDayLabel, weekdayPluralOf, type ArmarKind } from './ArmarSections'

const POPULAR_FORMATS = [5, 7, 11] as const
const OTHER_FORMATS = MATCHDAY_FORMATS.filter(
  (f) => !(POPULAR_FORMATS as readonly number[]).includes(f),
)

/** Hoja de formato (F4–F11) y cupos totales (`maxStarters`). */
export function FormatSheet({
  open,
  onOpenChange,
  format,
  lockedFormat,
  maxStarters,
  range,
  fixedQuota,
  onFormat,
  onMaxStarters,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  format: number
  /** Con reserva o turno encontrado, el formato sale de la cancha y no se cambia. */
  lockedFormat: number | null
  maxStarters: number
  range: { min: number; max: number }
  /** Partido de club: el cupo es por club y no se ajusta a mano. */
  fixedQuota: string | null
  onFormat: (next: number) => void
  onMaxStarters: (next: number) => void
}) {
  const effectiveFormat = lockedFormat ?? format
  return (
    <StadiumSheet open={open} onOpenChange={onOpenChange} title="Formato y cupos">
      <div className="ra-sheet-body">
        {lockedFormat !== null ? (
          <p className="ra-sheet-note">Fútbol {lockedFormat}, como tu turno.</p>
        ) : (
          <>
            <p className="ra-sheet-label">Más usados</p>
            <div className="ra-fmt-popular" role="group" aria-label="Formato">
              {POPULAR_FORMATS.map((f) => {
                const selected = format === f
                return (
                  <button
                    key={f}
                    type="button"
                    className={cn('ra-opt ra-opt--col', selected && 'ra-opt--selected')}
                    aria-pressed={selected}
                    onClick={() => onFormat(f)}
                  >
                    <span className="ra-opt-big">F{f}</span>
                    <span className="ra-opt-sub">{f * 2} jug.</span>
                  </button>
                )
              })}
            </div>

            <p className="ra-sheet-label">Otros formatos</p>
            <div className="ra-fmt-others" role="group" aria-label="Otros formatos">
              {OTHER_FORMATS.map((f) => {
                const selected = format === f
                return (
                  <button
                    key={f}
                    type="button"
                    className={cn('ra-opt ra-opt--center', selected && 'ra-opt--selected')}
                    aria-pressed={selected}
                    onClick={() => onFormat(f)}
                  >
                    F{f}
                  </button>
                )
              })}
            </div>
          </>
        )}

        {fixedQuota ? (
          <p className="ra-sheet-note">{fixedQuota}</p>
        ) : (
          <div className="ra-quota-box">
            <div>
              <p className="ra-quota-title">Cupos totales</p>
              <p className="ra-quota-sub">
                Por defecto para F{effectiveFormat} son {effectiveFormat * 2} jugadores
              </p>
            </div>
            <div className="ra-stepper" role="group" aria-label="Cuántos en cancha">
              <button
                type="button"
                className="ra-step-btn"
                aria-label="Uno menos"
                disabled={maxStarters <= range.min}
                onClick={() => onMaxStarters(maxStarters - 1)}
              >
                <MinusIcon className="size-4" aria-hidden="true" />
              </button>
              <output className="ra-step-val" aria-live="polite">
                {maxStarters}
              </output>
              <button
                type="button"
                className="ra-step-btn"
                aria-label="Uno más"
                disabled={maxStarters >= range.max}
                onClick={() => onMaxStarters(maxStarters + 1)}
              >
                <PlusIcon className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <button type="button" className="rs-cta w-full" onClick={() => onOpenChange(false)}>
          Listo
        </button>
      </div>
    </StadiumSheet>
  )
}

/** Hoja de Día: próximos 7 días (o las fechas válidas del Fijo). */
export function DaySheet({
  open,
  onOpenChange,
  days,
  today,
  date,
  onDate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  days: string[]
  today: string
  date: string
  onDate: (next: string) => void
}) {
  return (
    <StadiumSheet open={open} onOpenChange={onOpenChange} title="Elegí el día">
      <div className="ra-sheet-list" role="group" aria-label="Día">
        {days.map((d) => {
          const selected = d === date
          return (
            <button
              key={d}
              type="button"
              className={cn('ra-opt ra-opt--row', selected && 'ra-opt--selected')}
              aria-pressed={selected}
              onClick={() => {
                onDate(d)
                onOpenChange(false)
              }}
            >
              <span>{formatDayLabel(d, today)}</span>
              {selected ? <CheckIcon className="size-4 shrink-0" aria-hidden="true" /> : null}
            </button>
          )
        })}
      </div>
    </StadiumSheet>
  )
}

/** Hoja de Hora: solo horarios en punto en grilla de 3 columnas (más la hora propia del Fijo si aplica). */
export function HourSheet({
  open,
  onOpenChange,
  hours,
  closed,
  time,
  onTime,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  hours: string[]
  closed: boolean
  time: string
  onTime: (next: string) => void
}) {
  return (
    <StadiumSheet open={open} onOpenChange={onOpenChange} title="Elegí la hora">
      <div className="ra-sheet-body">
        {hours.length === 0 ? (
          <p className="rs-error">Ese día ya no quedan horarios. Elegí otro día.</p>
        ) : (
          <div className="ra-hour-grid" role="group" aria-label="Hora">
            {hours.map((t) => {
              const selected = t === time
              return (
                <button
                  key={t}
                  type="button"
                  className={cn('ra-opt ra-opt--center', selected && 'ra-opt--selected')}
                  aria-pressed={selected}
                  onClick={() => {
                    onTime(t)
                    onOpenChange(false)
                  }}
                >
                  {t} hs
                </button>
              )
            })}
          </div>
        )}
        {closed ? (
          <p className="rs-amber">
            Ese día el complejo figura cerrado en TurnoGol. Si tenés la cancha igual, elegí tu hora.
          </p>
        ) : null}
      </div>
    </StadiumSheet>
  )
}

/** Hoja de Complejo y estado del turno en la grilla (`ArmarGridLink`). */
export function ComplexSheet({
  open,
  onOpenChange,
  ids,
  tenants,
  tenantId,
  tenantName,
  startsAt,
  grid,
  onTenant,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  ids: string
  /** `null` cuando el complejo viene fijado por un Fijo existente. */
  tenants: ArmarOptions['tenants'] | null
  tenantId: string
  tenantName: string
  startsAt: Date | null
  grid: ReturnType<typeof useArmarGridLink>
  onTenant: (id: string) => void
}) {
  const showGrid = grid.phase.kind !== 'auto'
  return (
    <StadiumSheet
      open={open}
      onOpenChange={onOpenChange}
      title={tenants ? 'Elegir complejo' : 'Turno en el complejo'}
    >
      <div className="ra-sheet-body">
        {tenants ? (
          <div className="ra-sheet-list" role="group" aria-label="Complejo">
            {tenants.map((t) => {
              const selected = t.id === tenantId
              return (
                <button
                  key={t.id}
                  type="button"
                  className={cn('ra-opt ra-opt--row', selected && 'ra-opt--selected')}
                  aria-pressed={selected}
                  onClick={() => {
                    onTenant(t.id)
                    if (!showGrid || t.id !== tenantId) onOpenChange(false)
                  }}
                >
                  <span className="ra-opt-stack">
                    <span className="ra-opt-name">{t.name}</span>
                    {t.city ? <span className="ra-opt-sub">{t.city}</span> : null}
                  </span>
                  {selected ? <CheckIcon className="size-4 shrink-0" aria-hidden="true" /> : null}
                </button>
              )
            })}
          </div>
        ) : null}

        {showGrid ? (
          <div className="ra-grid-wrap">
            <ArmarGridLink ids={ids} link={grid} tenantName={tenantName} startsAt={startsAt} />
          </div>
        ) : null}

        {showGrid ? (
          <button type="button" className="rs-cta w-full" onClick={() => onOpenChange(false)}>
            Listo
          </button>
        ) : null}
      </div>
    </StadiumSheet>
  )
}

/** Hoja de Tipo de partido / Fijo (solo cuando el jugador tiene Fijos existentes o Mi Club). */
export function KindSheet({
  open,
  onOpenChange,
  canCreateAny,
  kind,
  fijos,
  fijoId,
  club,
  date,
  time,
  onKind,
  onFijo,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  canCreateAny: boolean
  kind: ArmarKind
  fijos: MyFijo[]
  fijoId: string
  club: { name: string } | null
  date: string
  time: string
  onKind: (next: ArmarKind) => void
  onFijo: (id: string) => void
}) {
  const pickFijo = (id: string) => {
    onKind('fijo')
    onFijo(id)
    onOpenChange(false)
  }
  return (
    <StadiumSheet open={open} onOpenChange={onOpenChange} title="Tipo de partido">
      <div className="ra-sheet-list" role="group" aria-label="Qué partido es">
        {canCreateAny ? (
          <button
            type="button"
            className={cn('ra-opt ra-opt--row', kind === 'casual' && 'ra-opt--selected')}
            aria-pressed={kind === 'casual'}
            onClick={() => {
              onKind('casual')
              onOpenChange(false)
            }}
          >
            <span className="ra-opt-stack">
              <span className="ra-opt-name">Partido suelto</span>
              <span className="ra-opt-sub">Una sola vez, sin repetir</span>
            </span>
            {kind === 'casual' ? (
              <CheckIcon className="size-4 shrink-0" aria-hidden="true" />
            ) : null}
          </button>
        ) : null}

        {fijos.map((f) => {
          const selected = kind === 'fijo' && fijoId === f.id
          return (
            <button
              key={f.id}
              type="button"
              className={cn('ra-opt ra-opt--row', selected && 'ra-opt--selected')}
              aria-pressed={selected}
              onClick={() => pickFijo(f.id)}
            >
              <span className="ra-opt-stack">
                <span className="ra-opt-name">{f.name}</span>
                <span className="ra-opt-sub">Turno fijo del grupo</span>
              </span>
              {selected ? <CheckIcon className="size-4 shrink-0" aria-hidden="true" /> : null}
            </button>
          )
        })}

        {canCreateAny ? (
          <button
            type="button"
            className={cn(
              'ra-opt ra-opt--row',
              kind === 'fijo' && fijoId === 'new' && 'ra-opt--selected',
            )}
            aria-pressed={kind === 'fijo' && fijoId === 'new'}
            onClick={() => pickFijo('new')}
          >
            <span className="ra-opt-stack">
              <span className="ra-opt-name">Fijo nuevo</span>
              <span className="ra-opt-sub">
                Todos los {weekdayPluralOf(date)}
                {time ? ` · ${time} hs` : ''}
              </span>
            </span>
            {kind === 'fijo' && fijoId === 'new' ? (
              <CheckIcon className="size-4 shrink-0" aria-hidden="true" />
            ) : null}
          </button>
        ) : null}

        {club ? (
          <button
            type="button"
            className={cn('ra-opt ra-opt--row', kind === 'club' && 'ra-opt--selected')}
            aria-pressed={kind === 'club'}
            onClick={() => {
              onKind('club')
              onOpenChange(false)
            }}
          >
            <span className="ra-opt-stack">
              <span className="ra-opt-name">Mi Club · {club.name}</span>
              <span className="ra-opt-sub">Contra otro club, por un resultado oficial</span>
            </span>
            {kind === 'club' ? <CheckIcon className="size-4 shrink-0" aria-hidden="true" /> : null}
          </button>
        ) : null}
      </div>
    </StadiumSheet>
  )
}
