'use client'

import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { startTransition, useId, useMemo, useState, useTransition, type FormEvent } from 'react'
import {
  isFijoSlot,
  isoWeekdayOf,
  matchdayDayTime,
  matchdayTitle,
} from '@/modules/rival/matchday-display'
import {
  MATCHDAY_FORMATS,
  maxStartersRange,
  type CreatorRole,
} from '@/modules/rival/matchday.schema'
import type { ArmarOptions } from '@/modules/rival/matchday.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import { dayLabel } from '@/modules/rival/rival-display'
import { rivalHourOptions } from '@/modules/rival/rival-hours'
import { addDays } from '@/shared/dates/art'
import type { AcceptCardAction, CreateMatchdayAction } from '../matchday-actions'
import { NicknameSheet } from '../stadium/NicknameSheet'

const ROLES: { value: CreatorRole; label: string }[] = [
  { value: 'field', label: 'Jugador' },
  { value: 'goalkeeper', label: 'Arquero' },
  { value: 'none', label: 'No juego' },
]

/** Los días de `today` a `lastDay`, ambos incluidos. */
function daysBetween(today: string, lastDay: string): string[] {
  const out: string[] = []
  for (let d = today; d <= lastDay && out.length < 31; d = addDays(d, 1)) out.push(d)
  return out
}

/**
 * Armar partido (maqueta 3). Con `?reserva=` propia, complejo, cancha, día, hora y formato salen de
 * la reserva (y se preelige el Fijo de ese día). Sin reserva, se eligen a mano y queda el aviso
 * ámbar: sirve para juntar los "Voy", el turno se reserva con el complejo. Quien no está en la
 * lista de emails solo arma fechas de sus Fijos.
 *
 * `onSubmit` y no `<form action>`: React 19 resetea el form al terminar la action y la pantalla
 * volvería a los valores de montaje si hay un error.
 */
export function ArmarForm({
  options,
  today,
  nowTime,
  lastDay,
  createAction,
  acceptCardAction,
}: {
  options: ArmarOptions
  /** Hoy y la hora en ART, del servidor (evita que la hidratación difiera). */
  today: string
  nowTime: string
  /** Último día que se puede armar (la misma ventana que v1). */
  lastDay: string
  createAction: CreateMatchdayAction
  acceptCardAction: AcceptCardAction
}) {
  const ids = useId()
  const { booking, canCreateAny, fijos } = options

  // Con reserva, solo los Fijos de ese complejo, día y hora.
  const usableFijos = useMemo(
    () =>
      booking
        ? fijos.filter((f) => f.tenantId === booking.tenantId && isFijoSlot(f, booking.startsAt))
        : fijos,
    [booking, fijos],
  )
  const [kind, setKind] = useState<'casual' | 'fijo'>(
    !canCreateAny || (booking && usableFijos.length > 0) ? 'fijo' : 'casual',
  )
  const [fijoId, setFijoId] = useState<string>(usableFijos[0]?.id ?? (canCreateAny ? 'new' : ''))
  const fijo = kind === 'fijo' ? (usableFijos.find((f) => f.id === fijoId) ?? null) : null

  const [tenantId, setTenantId] = useState(options.tenants[0]?.id ?? '')
  const days = useMemo(() => daysBetween(today, lastDay), [today, lastDay])
  // Hoy solo si la hora del Fijo todavía no pasó (si no, la base lo rechaza como vencido).
  const fijoDays = fijo
    ? days.filter(
        (d) => isoWeekdayOf(d) === fijo.weekday && (d !== today || fijo.localTime > nowTime),
      )
    : days
  const [date, setDate] = useState(today)
  const [time, setTime] = useState('')
  const [format, setFormat] = useState<number>(booking?.format ?? 5)
  const [maxStarters, setMaxStarters] = useState((booking?.format ?? 5) * 2)
  const [role, setRole] = useState<CreatorRole>('field')
  const [error, setError] = useState<string | null>(null)
  const [nicknameOpen, setNicknameOpen] = useState(false)
  const [pending, startCreate] = useTransition()

  // Lo que se manda: con reserva, solo ella; con Fijo existente, su complejo y su hora.
  const effTenantId = fijo ? fijo.tenantId : tenantId
  const effDate = fijo && !fijoDays.includes(date) ? (fijoDays[0] ?? '') : date
  const tenant = options.tenants.find((t) => t.id === effTenantId) ?? null
  const hours = rivalHourOptions({ date: effDate, today, nowTime, schedule: tenant })
  const effTime = fijo ? fijo.localTime : hours.all.includes(time) ? time : (hours.all[0] ?? '')
  const range = maxStartersRange(booking?.format ?? format)

  function changeFormat(next: number) {
    setFormat(next)
    setMaxStarters(next * 2)
  }

  function formData(): FormData {
    const fd = new FormData()
    fd.set('kind', kind)
    if (kind === 'fijo') fd.set('fijoId', fijoId)
    fd.set('maxStarters', String(maxStarters))
    fd.set('creatorRole', role)
    if (booking) {
      fd.set('bookingId', booking.id)
    } else {
      fd.set('tenantId', effTenantId)
      fd.set('date', effDate)
      fd.set('time', effTime)
      fd.set('format', String(format))
    }
    return fd
  }

  /** `null` = salió (la action redirige a La cancha). */
  async function send(): Promise<{ error: string; welcome?: boolean } | null> {
    const res = await createAction({ success: true }, formData())
    if (res.success) return null
    return { error: res.error, welcome: 'code' in res && res.code === 'welcome_required' }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    startCreate(async () => {
      try {
        const res = await send()
        if (!res) return
        startTransition(() => {
          if (res.welcome) setNicknameOpen(true)
          else setError(res.error)
        })
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  const noFijoChoice = kind === 'fijo' && !fijo && fijoId !== 'new'

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <div className="flex items-center gap-2">
          <Link href="/rival" className="rs-ghost" aria-label="Volver a RIVAL">
            <span aria-hidden="true">←</span>
          </Link>
          <h1 className="rs-brand">Armar partido</h1>
        </div>
      </header>

      <form onSubmit={submit} noValidate aria-describedby={error ? `${ids}-error` : undefined}>
        {booking ? (
          <div className="rs-booking-pill">
            <b>
              {matchdayTitle({ tenantName: booking.tenantName, courtName: booking.courtName })} · F
              {booking.format}
            </b>
            <span>{matchdayDayTime(booking.startsAt)} · Turno reservado</span>
          </div>
        ) : null}

        <fieldset>
          <legend className="rs-section">¿Qué partido es?</legend>
          <div className="grid gap-2">
            {canCreateAny ? (
              <label className="rs-option">
                <input
                  type="radio"
                  name={`${ids}-kind`}
                  checked={kind === 'casual'}
                  onChange={() => setKind('casual')}
                />
                <b>Partido suelto</b>
                <small>Una sola fecha.</small>
              </label>
            ) : null}
            <div className="rs-option">
              <label className="block">
                <input
                  type="radio"
                  name={`${ids}-kind`}
                  checked={kind === 'fijo'}
                  onChange={() => setKind('fijo')}
                />
                <b>Un Fijo</b>
                <small>El mismo grupo todas las semanas.</small>
              </label>
              {kind === 'fijo' ? (
                <div className="rs-chips" role="group" aria-label="Elegí el Fijo">
                  {usableFijos.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className="rs-pill"
                      aria-pressed={fijoId === f.id}
                      onClick={() => setFijoId(f.id)}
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
                      onClick={() => setFijoId('new')}
                    >
                      + Nuevo
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </fieldset>

        {!booking ? (
          <>
            {fijo ? (
              <div className="rs-field">
                <span className="rs-label">Complejo y hora</span>
                <p>
                  {fijo.tenantName} · {fijo.localTime}
                </p>
              </div>
            ) : (
              <div className="rs-field">
                <label htmlFor={`${ids}-tenant`}>Complejo</label>
                <select
                  id={`${ids}-tenant`}
                  className="rs-input"
                  value={effTenantId}
                  onChange={(e) => setTenantId(e.target.value)}
                >
                  {options.tenants.map((t) => (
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
                  value={effDate}
                  onChange={(e) => setDate(e.target.value)}
                >
                  {fijoDays.map((d) => (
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
                    value={effTime}
                    onChange={(e) => setTime(e.target.value)}
                  >
                    {hours.all.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {!fijo && hours.all.length === 0 ? (
              <p className="rs-error">Ese día ya no quedan horarios. Elegí otro día.</p>
            ) : null}
            <div className="rs-field">
              <label htmlFor={`${ids}-format`}>Formato</label>
              <select
                id={`${ids}-format`}
                className="rs-input"
                value={format}
                onChange={(e) => changeFormat(Number(e.target.value))}
              >
                {MATCHDAY_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    Fútbol {f}
                  </option>
                ))}
              </select>
            </div>
            <p className="rs-amber">
              Sin turno reservado en TurnoGol. Sirve para juntar los &quot;Voy&quot;. Reservalo con
              el complejo como siempre.
            </p>
          </>
        ) : null}

        <h2 className="rs-section">Ajuste rápido</h2>
        <div className="rs-card flex items-center justify-between">
          <span id={`${ids}-max`} className="font-semibold">
            En cancha
          </span>
          <div className="rs-stepper" role="group" aria-labelledby={`${ids}-max`}>
            <button
              type="button"
              aria-label="Uno menos"
              disabled={maxStarters <= range.min}
              onClick={() => setMaxStarters((n) => Math.max(range.min, n - 1))}
            >
              −
            </button>
            <output aria-live="polite">{maxStarters}</output>
            <button
              type="button"
              aria-label="Uno más"
              disabled={maxStarters >= range.max}
              onClick={() => setMaxStarters((n) => Math.min(range.max, n + 1))}
            >
              +
            </button>
          </div>
        </div>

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
                onClick={() => setRole(r.value)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <p id={`${ids}-error`} role="alert" className="rs-error">
            {error}
          </p>
        ) : null}

        <div className="rs-dock">
          <button
            type="submit"
            className="rs-cta"
            disabled={pending || noFijoChoice || (!booking && !fijo && !effTime)}
            aria-busy={pending}
          >
            {pending ? 'Armando…' : 'Crear partido y pasar el link'}
          </button>
        </div>
      </form>

      <NicknameSheet
        open={nicknameOpen}
        onOpenChange={setNicknameOpen}
        defaultNickname={options.nicknameDefault}
        submitLabel="Listo, crear partido"
        onSubmit={async (nickname) => {
          const accepted = await acceptCardAction(nickname)
          if (!accepted.success) return { error: accepted.error }
          const res = await send()
          if (!res) return null
          if (res.welcome) return { error: res.error }
          setNicknameOpen(false)
          setError(res.error)
          return null
        }}
      />
    </main>
  )
}
