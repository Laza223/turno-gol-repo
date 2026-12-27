'use client'

import { LinkSimpleIcon } from '@phosphor-icons/react/ssr'
import { unstable_rethrow } from 'next/navigation'
import { startTransition, useId, useMemo, useState, useTransition, type FormEvent } from 'react'
import { isFijoSlot, isoWeekdayOf } from '@/modules/rival/matchday-display'
import { fitList, indexOfMe, type ListPlayer } from '@/modules/rival/match-list'
import { FIRST_FIELD_SEAT, seatWithin } from '@/modules/rival/matchday-pitch'
import { maxStartersRange } from '@/modules/rival/matchday.schema'
import type { ArmarOptions, MyFijo } from '@/modules/rival/matchday.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import { artTimeOf } from '@/modules/rival/rival-display'
import { rivalHourOptions } from '@/modules/rival/rival-hours'
import { addDays } from '@/shared/dates/art'
import { artDateOf } from '@/shared/time/art-date'
import type { AcceptCardAction, CreateMatchdayAction } from '../matchday-actions'
import { NicknameSheet } from '../stadium/NicknameSheet'
import { ArmarPitch } from './ArmarPitch'
import {
  ArmarHeader,
  ComplexRow,
  PitchControlsBar,
  PitchFooterBar,
  StatusMicroLine,
  TurnoFijoRow,
  WhenCards,
  type ArmarKind,
} from './ArmarSections'
import { ComplexSheet, DaySheet, FormatSheet, HourSheet, KindSheet } from './ArmarSheets'
import { ListSheet } from './ListSheet'
import './armar.css'

/** Los días de `today` a `lastDay`, ambos incluidos. */
function daysBetween(today: string, lastDay: string): string[] {
  const out: string[] = []
  for (let d = today; d <= lastDay && out.length < 31; d = addDays(d, 1)) out.push(d)
  return out
}

type ActiveSheet = 'format' | 'day' | 'hour' | 'complex' | 'kind' | 'list' | null

/**
 * Armar partido (IA-RIVAL §3.5): vista mobile de una sola pantalla sin scroll vertical en vidrio
 * Nocturna, con la cancha como protagonista elástica y selectores en bottom sheets.
 * Sin opción Mi Club ni jerga de grilla: el vínculo con reservas propias ocurre en silencio en el
 * servidor al crear el partido.
 */
export function ArmarForm({
  options,
  today,
  nowTime,
  lastDay,
  createAction,
  acceptCardAction,
  initialFijoId = null,
  otherSlot = false,
}: {
  /** "Armar próximo partido" desde un Fijo (`?fijo=`): entra elegido si se puede usar. */
  initialFijoId?: string | null
  /** "Armar en otro horario" (`&otro=1`): a ese Fijo se le eligen día y hora. */
  otherSlot?: boolean
  options: ArmarOptions
  /** Hoy y la hora en ART, del servidor (evita que la hidratación difiera). */
  today: string
  nowTime: string
  /** Último día que se puede armar. */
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
  const preset = usableFijos.find((f) => f.id === initialFijoId) ?? null
  const wantsNewFijo = initialFijoId === 'nuevo' && canCreateAny
  const [kind, setKind] = useState<ArmarKind>(
    preset || wantsNewFijo || !canCreateAny || (booking && usableFijos.length > 0)
      ? 'fijo'
      : 'casual',
  )
  const [fijoId, setFijoId] = useState<string>(
    preset?.id ??
      (wantsNewFijo ? 'new' : undefined) ??
      usableFijos[0]?.id ??
      (canCreateAny ? 'new' : ''),
  )
  const fijo = kind === 'fijo' ? (usableFijos.find((f) => f.id === fijoId) ?? null) : null
  const freeSlot = otherSlot && !booking && fijo !== null && fijo.id === initialFijoId
  const lockedFijo = freeSlot ? null : fijo

  const [tenantId, setTenantId] = useState(
    options.lastTenantId ?? (options.tenants.length === 1 ? options.tenants[0]!.id : ''),
  )
  const days = useMemo(() => daysBetween(today, lastDay), [today, lastDay])
  const nextSevenDays = useMemo(() => days.slice(0, 7), [days])
  const slotDays = (f: MyFijo) =>
    days.filter((d) => isoWeekdayOf(d) === f.weekday && (d !== today || f.localTime > nowTime))
  const fijoDays = lockedFijo ? slotDays(lockedFijo) : nextSevenDays
  const [date, setDate] = useState(() => {
    if (otherSlot && preset) return slotDays(preset)[0] ?? today
    const schedule = options.tenants.find((t) => t.id === tenantId) ?? null
    const hasHours = (d: string) =>
      rivalHourOptions({ date: d, today, nowTime, schedule }).all.some((t) => t.endsWith(':00'))
    return nextSevenDays.find(hasHours) ?? today
  })
  const [time, setTime] = useState('')
  const [format, setFormat] = useState<number>(booking?.format ?? 5)
  const [maxStarters, setMaxStarters] = useState((booking?.format ?? 5) * 2)
  // Mi lugar en el dibujo (0 y 1 son los arcos). `null` = lo armo pero no juego.
  const [seat, setSeat] = useState<number | null>(FIRST_FIELD_SEAT)
  const [goalChoice, setGoalChoice] = useState<boolean | null>(null)
  const [pasted, setPasted] = useState<ListPlayer[]>([])
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null)
  const [error, setError] = useState<string | null>(null)
  const [nicknameOpen, setNicknameOpen] = useState(false)
  const [pending, startCreate] = useTransition()

  const effTenantId = fijo ? fijo.tenantId : tenantId
  const effDate = fijo && !fijoDays.includes(date) ? (fijoDays[0] ?? '') : date
  const tenant = options.tenants.find((t) => t.id === effTenantId) ?? null
  const hours = rivalHourOptions({ date: effDate, today, nowTime, schedule: tenant })
  const hourlyTimes = hours.all.filter((t) => t.endsWith(':00'))
  const addSlot =
    freeSlot &&
    (effDate !== today || fijo.localTime > nowTime) &&
    !hourlyTimes.includes(fijo.localTime)
  const times = addSlot ? [...hourlyTimes, fijo.localTime].sort() : hourlyTimes
  const wanted = time || (freeSlot ? fijo.localTime : '')
  const effTime = lockedFijo ? lockedFijo.localTime : times.includes(wanted) ? wanted : ''

  const effFormat = booking?.format ?? format
  const range = maxStartersRange(effFormat)
  const clampMax = (n: number) => Math.min(range.max, Math.max(range.min, n))
  const effMax = clampMax(maxStarters)

  const group =
    fijo ??
    (booking
      ? usableFijos[0]
      : usableFijos.find(
          (f) =>
            f.tenantId === effTenantId &&
            f.localTime === effTime &&
            effDate !== '' &&
            isoWeekdayOf(effDate) === f.weekday,
        ))
  const rotating = goalChoice ?? (kind === 'fijo' && (group?.rotatesGoal ?? true))
  const mySeat = seatWithin(seat, effMax, rotating)
  const role =
    mySeat === null ? 'none' : !rotating && mySeat < FIRST_FIELD_SEAT ? 'goalkeeper' : 'field'
  const room = effMax - (mySeat === null ? 0 : 1)
  const gloves = rotating ? 0 : role === 'goalkeeper' ? 1 : 2
  const me = mySeat === null ? -1 : indexOfMe(pasted, options.nicknameDefault)
  const others = pasted.filter((_, i) => i !== me)
  const list = fitList(others, room, gloves)
  const leftOut = others.length - list.length

  const displayDate = booking ? artDateOf(booking.startsAt) : effDate
  const displayTime = booking ? artTimeOf(booking.startsAt) : effTime

  function changeFormat(next: number) {
    setFormat(next)
    setMaxStarters(next * 2)
  }

  function formData(): FormData {
    const fd = new FormData()
    fd.set('kind', kind)
    if (kind === 'fijo') fd.set('fijoId', fijoId)
    if (freeSlot) fd.set('otherSlot', '1')
    fd.set('maxStarters', String(effMax))
    fd.set('creatorRole', role)
    fd.set('rotatingGoal', rotating ? '1' : '0')
    if (list.length > 0) fd.set('list', JSON.stringify(list))
    if (booking) {
      fd.set('bookingId', booking.id)
    } else {
      fd.set('tenantId', effTenantId)
      fd.set('date', effDate)
      fd.set('time', effTime)
      fd.set('format', String(format))
      // Vínculo silencioso en servidor con cualquier reserva propia en ese horario.
      fd.set('linkMode', 'auto')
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

  /** La hoja de apodo: acepta la carta y vuelve a mandar el armado. */
  async function acceptAndCreate(nickname: string): Promise<{ error: string } | null> {
    const accepted = await acceptCardAction(nickname)
    if (!accepted.success) return { error: accepted.error }
    const res = await send()
    if (!res) return null
    if (res.welcome) return { error: res.error }
    setNicknameOpen(false)
    setError(res.error)
    return null
  }

  const noFijoChoice = kind === 'fijo' && !fijo && fijoId !== 'new'
  const missing =
    booking || lockedFijo ? null : !effTenantId ? 'complejo' : !effTime ? 'hora' : null
  const formatLocked = booking ? booking.format : null
  const canOpenComplex = !booking && !fijo && options.tenants.length > 0

  const ctaLabel = pending
    ? 'Armando…'
    : missing
      ? `Elegí ${missing === 'hora' ? 'la hora' : 'el complejo'}`
      : 'Crear y pasar el link'

  return (
    <main className="ra-screen">
      <ArmarHeader
        booking={booking}
        listCount={list.length}
        onOpenList={() => setActiveSheet('list')}
      />

      <form
        onSubmit={submit}
        noValidate
        aria-describedby={error ? `${ids}-error` : undefined}
        className="ra-form"
      >
        {/* Bloque protagonista: controles de cancha + cancha elástica + micro-barra */}
        <section className="ra-hero" aria-label="Cancha y lugares">
          <PitchControlsBar
            format={effFormat}
            maxStarters={effMax}
            rotating={rotating}
            onOpenFormat={() => setActiveSheet('format')}
            onToggleGoal={() => setGoalChoice(!rotating)}
          />

          <ArmarPitch
            maxStarters={effMax}
            mySeat={mySeat}
            myName={options.nicknameDefault}
            list={list}
            rotating={rotating}
            onSeat={setSeat}
          />

          <PitchFooterBar
            playing={mySeat !== null}
            rotating={rotating}
            onTogglePlay={() => setSeat(mySeat === null ? FIRST_FIELD_SEAT : null)}
          />
        </section>

        {/* Controles agrupados en la zona del pulgar */}
        <section className="ra-controls" aria-label="Cuándo y dónde">
          <WhenCards
            date={displayDate}
            today={today}
            time={displayTime}
            dayLocked={booking !== null}
            hourLocked={booking !== null || lockedFijo !== null}
            needsTenant={!booking && !lockedFijo && !effTenantId}
            onOpenDay={() => setActiveSheet('day')}
            onOpenHour={() => setActiveSheet('hour')}
          />

          <ComplexRow
            booking={booking}
            name={fijo ? fijo.tenantName : (tenant?.name ?? '')}
            city={tenant?.city ?? null}
            tenantId={effTenantId}
            canOpen={canOpenComplex}
            onOpen={() => setActiveSheet('complex')}
          />

          <TurnoFijoRow
            canCreateAny={canCreateAny}
            kind={kind}
            fijo={fijo}
            fijos={usableFijos}
            date={displayDate}
            time={displayTime}
            onToggleSimple={() => {
              if (kind === 'fijo') {
                setKind('casual')
              } else {
                setKind('fijo')
                setFijoId('new')
              }
            }}
            onOpenKindSheet={() => setActiveSheet('kind')}
          />
        </section>

        {/* Pie fijo dentro de la vista: micro-estado + CTA principal */}
        <div className="ra-footer">
          <StatusMicroLine
            errorId={`${ids}-error`}
            error={error}
            leftOut={leftOut}
            canAddRoom={effMax < range.max}
            playing={mySeat !== null}
            listCount={list.length}
            maxStarters={effMax}
          />
          <button
            type="submit"
            className="rs-cta ra-cta"
            disabled={pending || noFijoChoice || missing !== null}
            aria-busy={pending}
          >
            <LinkSimpleIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />
            <span>{ctaLabel}</span>
          </button>
        </div>
      </form>

      <FormatSheet
        open={activeSheet === 'format'}
        onOpenChange={(o) => setActiveSheet(o ? 'format' : null)}
        format={format}
        lockedFormat={formatLocked}
        maxStarters={effMax}
        range={range}
        onFormat={changeFormat}
        onMaxStarters={setMaxStarters}
      />

      <DaySheet
        open={activeSheet === 'day'}
        onOpenChange={(o) => setActiveSheet(o ? 'day' : null)}
        days={fijoDays}
        today={today}
        date={effDate}
        onDate={setDate}
      />

      <HourSheet
        open={activeSheet === 'hour'}
        onOpenChange={(o) => setActiveSheet(o ? 'hour' : null)}
        hours={times}
        closed={hours.reason === 'closed'}
        time={effTime}
        onTime={setTime}
      />

      <ComplexSheet
        open={activeSheet === 'complex'}
        onOpenChange={(o) => setActiveSheet(o ? 'complex' : null)}
        tenants={options.tenants}
        tenantId={effTenantId}
        onTenant={setTenantId}
      />

      <KindSheet
        open={activeSheet === 'kind'}
        onOpenChange={(o) => setActiveSheet(o ? 'kind' : null)}
        canCreateAny={canCreateAny}
        kind={kind}
        fijos={usableFijos}
        fijoId={fijoId}
        date={displayDate}
        time={displayTime}
        onKind={setKind}
        onFijo={setFijoId}
      />

      <ListSheet
        open={activeSheet === 'list'}
        onOpenChange={(o) => setActiveSheet(o ? 'list' : null)}
        room={room}
        gloves={gloves}
        myName={options.nicknameDefault}
        playing={mySeat !== null}
        hasList={pasted.length > 0}
        onConfirm={setPasted}
      />

      <NicknameSheet
        open={nicknameOpen}
        onOpenChange={setNicknameOpen}
        defaultNickname={options.nicknameDefault}
        submitLabel="Listo, crear partido"
        onSubmit={acceptAndCreate}
      />
    </main>
  )
}
