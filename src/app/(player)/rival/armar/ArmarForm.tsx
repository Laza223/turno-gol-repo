'use client'

import { unstable_rethrow } from 'next/navigation'
import { startTransition, useId, useMemo, useState, useTransition, type FormEvent } from 'react'
import { isFijoSlot, isoWeekdayOf } from '@/modules/rival/matchday-display'
import { fitList, indexOfMe, type ListPlayer } from '@/modules/rival/match-list'
import { FIRST_FIELD_SEAT, seatWithin } from '@/modules/rival/matchday-pitch'
import { maxStartersRange } from '@/modules/rival/matchday.schema'
import type { ArmarOptions, MyFijo } from '@/modules/rival/matchday.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import { artInstantOf } from '@/modules/rival/rival-display'
import { rivalHourOptions } from '@/modules/rival/rival-hours'
import { addDays } from '@/shared/dates/art'
import type { CreateClubMatchAction } from '../club-match-actions'
import type {
  AcceptCardAction,
  CreateMatchdayAction,
  FindGridBookingAction,
} from '../matchday-actions'
import { NicknameSheet } from '../stadium/NicknameSheet'
import { BackLink } from '../stadium/BackLink'
import { RivalLogo } from '../stadium/RivalLogo'
import { ArmarGridLink, useArmarGridLink } from './ArmarGridLink'
import { ArmarPitch } from './ArmarPitch'
import {
  BookingPill,
  FormatPicker,
  GoalPicker,
  KindPicker,
  ListMeter,
  ListRow,
  SeatBar,
  SlotStrips,
  TenantRow,
  type ArmarKind,
} from './ArmarSections'
import { ListSheet } from './ListSheet'
import './armar.css'

/** Los días de `today` a `lastDay`, ambos incluidos. */
function daysBetween(today: string, lastDay: string): string[] {
  const out: string[] = []
  for (let d = today; d <= lastDay && out.length < 31; d = addDays(d, 1)) out.push(d)
  return out
}

/**
 * Armar partido (láminas del 2026-12-23): la cancha dibujada, un toque para mi lugar y la lista de
 * WhatsApp pegada. Mi lugar decide solo si atajo o juego: el puesto exacto no se guarda. Si rotan el
 * arco no hay arqueros y todos van de jugador. Con `?reserva=` propia, complejo, cancha, día, hora y formato salen de
 * la reserva (y se preelige el Fijo de ese día). Sin reserva, van arriba y los elige la persona: el
 * botón no se prende con una hora o un complejo que nadie tocó. Queda el aviso ámbar: sirve para
 * juntar los "Voy", el turno se reserva con el complejo. Quien no está en la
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
  findAction,
  initialFijoId = null,
  otherSlot = false,
  club = null,
  initialClub = false,
  createClubAction,
}: {
  /** Mi club, si puedo armar un partido de club (capitán o subcapitán, oficial con 5 o más). */
  club?: { name: string } | null
  /** "Armar partido del club" desde la página del club (`?club=1`). */
  initialClub?: boolean
  createClubAction: CreateClubMatchAction
  /** "Armar próximo partido" desde un Fijo (`?fijo=`): entra elegido si se puede usar. */
  initialFijoId?: string | null
  /** "Armar en otro horario" (`&otro=1`): a ese Fijo se le eligen día y hora. */
  otherSlot?: boolean
  options: ArmarOptions
  /** Hoy y la hora en ART, del servidor (evita que la hidratación difiera). */
  today: string
  nowTime: string
  /** Último día que se puede armar (la misma ventana que v1). */
  lastDay: string
  createAction: CreateMatchdayAction
  acceptCardAction: AcceptCardAction
  /** Busca el turno de la grilla a esa hora (maquetas 1A a 1C y 1F). */
  findAction: FindGridBookingAction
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
  // "Fijo nuevo" desde Mis Fijos (`?fijo=nuevo`).
  const wantsNewFijo = initialFijoId === 'nuevo' && canCreateAny
  const [kind, setKind] = useState<ArmarKind>(
    club && initialClub && !preset
      ? 'club'
      : preset || wantsNewFijo || !canCreateAny || (booking && usableFijos.length > 0)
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
  // Solo el Fijo por el que se entró, y sin reserva (con reserva, el horario es el del turno).
  const freeSlot = otherSlot && !booking && fijo !== null && fijo.id === initialFijoId
  const lockedFijo = freeSlot ? null : fijo

  const [tenantId, setTenantId] = useState(
    options.lastTenantId ?? (options.tenants.length === 1 ? options.tenants[0]!.id : ''),
  )
  const days = useMemo(() => daysBetween(today, lastDay), [today, lastDay])
  // Los días en que cae el Fijo. Hoy solo si su hora todavía no pasó (si no, la base lo rechaza
  // como vencido).
  const slotDays = (f: MyFijo) =>
    days.filter((d) => isoWeekdayOf(d) === f.weekday && (d !== today || f.localTime > nowTime))
  const fijoDays = lockedFijo ? slotDays(lockedFijo) : days
  // En otro horario abre en el próximo día del grupo (suele ser el del turno que se cayó) y no en
  // hoy: que "Crear partido" sin tocar nada no arme un día que nadie eligió.
  const [date, setDate] = useState(() => {
    if (otherSlot && preset) return slotDays(preset)[0] ?? today
    // Tarde a la noche hoy ya no tiene horas: abre en el primer día que sí.
    const schedule = options.tenants.find((t) => t.id === tenantId) ?? null
    const hasHours = (d: string) =>
      rivalHourOptions({ date: d, today, nowTime, schedule }).all.length > 0
    return days.find(hasHours) ?? today
  })
  const [time, setTime] = useState('')
  const [format, setFormat] = useState<number>(booking?.format ?? 5)
  const [maxStarters, setMaxStarters] = useState((booking?.format ?? 5) * 2)
  // Mi lugar en el dibujo (0 y 1 son los arcos). `null` = lo armo pero no juego.
  const [seat, setSeat] = useState<number | null>(FIRST_FIELD_SEAT)
  // Hasta que lo toque: un Fijo abre como se jugó la última fecha (uno nuevo, rotando) y un partido
  // suelto, con arqueros. `null` = no lo tocó.
  const [goalChoice, setGoalChoice] = useState<boolean | null>(null)
  // Los elegidos en la hoja, sin recortar y conmigo adentro si estaba: el cupo y mi lugar cambian.
  const [pasted, setPasted] = useState<ListPlayer[]>([])
  const [listOpen, setListOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nicknameOpen, setNicknameOpen] = useState(false)
  const [pending, startCreate] = useTransition()

  // Lo que se manda: con reserva, solo ella; con Fijo existente, su complejo y su hora.
  const effTenantId = fijo ? fijo.tenantId : tenantId
  const effDate = fijo && !fijoDays.includes(date) ? (fijoDays[0] ?? '') : date
  const tenant = options.tenants.find((t) => t.id === effTenantId) ?? null
  const hours = rivalHourOptions({ date: effDate, today, nowTime, schedule: tenant })
  // En otro horario la hora del grupo se ofrece siempre que no haya pasado, aunque no sea en punto o
  // y media o quede fuera del horario cargado: abrir en otra armaría una hora que nadie eligió.
  const addSlot =
    freeSlot &&
    (effDate !== today || fijo.localTime > nowTime) &&
    !hours.all.includes(fijo.localTime)
  const times = addSlot ? [...hours.all, fijo.localTime].sort() : hours.all
  const wanted = time || (freeSlot ? fijo.localTime : '')
  // Sin elegir queda vacía: nunca una hora de muestra.
  const effTime = lockedFijo ? lockedFijo.localTime : times.includes(wanted) ? wanted : ''
  // El turno de la grilla: busca recién cuando la persona eligió la hora (o un Fijo, que la trae).
  // Cada búsqueda que no termina en vínculo cuenta para el tope del día.
  // En otro horario, elegir el día también busca, a la hora del grupo.
  const [dayTouched, setDayTouched] = useState(false)
  const picked = time !== '' || (freeSlot && dayTouched)
  const grid = useArmarGridLink({
    enabled: !booking && !!effTenantId && !!effDate && !!effTime && (lockedFijo !== null || picked),
    searchKey: `${effTenantId}|${effDate}|${effTime}|${fijo?.id ?? ''}`,
    query: { tenantId: effTenantId, date: effDate, time: effTime, fijoId: fijo?.id ?? null },
    findAction,
  })
  const gridFormat = grid.linked ? grid.fields() : null
  const linkedFormat = gridFormat?.linkMode === 'grid' ? gridFormat.format : null
  const range = maxStartersRange(booking?.format ?? linkedFormat ?? format)
  // Un turno encontrado puede ser de otro formato: el cupo se acomoda a su rango.
  const clampMax = (n: number) => Math.min(range.max, Math.max(range.min, n))
  const effMax = clampMax(maxStarters)

  // "Fijo nuevo" en el día y la hora de uno que ya tengo sigue siendo ese grupo.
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
  // Un partido de club lleva un arquero por club: no se elige.
  const rotating =
    kind !== 'club' && (goalChoice ?? (kind === 'fijo' && (group?.rotatesGoal ?? true)))
  const mySeat = seatWithin(seat, effMax, rotating)
  const role =
    mySeat === null ? 'none' : !rotating && mySeat < FIRST_FIELD_SEAT ? 'goalkeeper' : 'field'
  // Un partido de club no lleva invitados. Si achicó la cancha o pasó a atajar, entran los que entran.
  const room = effMax - (mySeat === null ? 0 : 1)
  const gloves = rotating ? 0 : role === 'goalkeeper' ? 1 : 2
  const me = mySeat === null ? -1 : indexOfMe(pasted, options.nicknameDefault)
  const others = kind === 'club' ? [] : pasted.filter((_, i) => i !== me)
  const list = fitList(others, room, gloves)
  const leftOut = others.length - list.length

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
    if (kind !== 'club') fd.set('rotatingGoal', rotating ? '1' : '0')
    if (list.length > 0) fd.set('list', JSON.stringify(list))
    if (booking) {
      fd.set('bookingId', booking.id)
    } else {
      fd.set('tenantId', effTenantId)
      fd.set('date', effDate)
      fd.set('time', effTime)
      fd.set('format', String(format))
      const link = grid.fields()
      fd.set('linkMode', link.linkMode)
      if (link.linkMode === 'grid') {
        if (link.courtId) fd.set('linkCourtId', link.courtId)
        if (link.name) fd.set('linkName', link.name)
        // Con turno encontrado, el formato es el de su cancha.
        if (link.format !== null) fd.set('format', String(link.format))
      }
    }
    return fd
  }

  /** `null` = salió (la action redirige a La cancha). */
  async function send(): Promise<{ error: string; welcome?: boolean } | null> {
    const res =
      kind === 'club'
        ? await createClubAction({ success: true }, formData())
        : await createAction({ success: true }, formData())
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
  // Lo que falta elegir va en el botón: el horario está arriba y puede quedar fuera de la vista.
  const missing =
    booking || lockedFijo ? null : !effTenantId ? 'complejo' : !effTime ? 'hora' : null

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <div className="flex items-center gap-2">
          <BackLink {...(booking ? { href: '/mis-reservas' } : {})} />
          <h1 className="rs-brand">Armar partido</h1>
        </div>
        <RivalLogo />
      </header>

      <form onSubmit={submit} noValidate aria-describedby={error ? `${ids}-error` : undefined}>
        {booking ? <BookingPill booking={booking} /> : null}

        <KindPicker
          canCreateAny={canCreateAny}
          kind={kind}
          onKind={setKind}
          fijos={usableFijos}
          fijoId={fijoId}
          onFijo={setFijoId}
          club={club}
        />

        {booking ? null : (
          <>
            <TenantRow
              id={`${ids}-tenant`}
              name={
                fijo
                  ? `${fijo.tenantName}${lockedFijo ? ` · ${lockedFijo.localTime}` : ''}`
                  : (tenant?.name ?? '')
              }
              tenants={fijo ? null : options.tenants}
              tenantId={effTenantId}
              onTenant={setTenantId}
              note={
                !effTenantId || grid.linked || grid.quietSlotNote
                  ? null
                  : kind === 'club'
                    ? 'Todavía sin turno reservado. Sin turno, el resultado no es oficial.'
                    : 'Todavía sin turno reservado. Se reserva con el complejo.'
              }
            />
            <SlotStrips
              // Otro complejo, otro horario: la tira de horas vuelve a acomodarse.
              key={effTenantId}
              days={fijoDays}
              today={today}
              date={effDate}
              onDate={(d) => {
                setDayTouched(true)
                setDate(d)
              }}
              // Las horas son las del complejo: sin elegirlo no hay qué mostrar.
              hours={lockedFijo || !effTenantId ? null : times}
              closed={hours.reason === 'closed'}
              time={effTime}
              onTime={setTime}
            />
            <ArmarGridLink
              ids={ids}
              link={grid}
              tenantName={tenant?.name ?? fijo?.tenantName ?? ''}
              startsAt={effDate && effTime ? artInstantOf(effDate, effTime) : null}
            />
            <FormatPicker format={format} linkedFormat={linkedFormat} onFormat={changeFormat} />
          </>
        )}

        {kind === 'club' ? null : (
          <>
            <GoalPicker rotating={rotating} onRotating={setGoalChoice} />
            <ListRow count={list.length} onOpen={() => setListOpen(true)} />
          </>
        )}

        {mySeat === null ? null : (
          <p className="rs-hint mb-2">
            {rotating
              ? 'Tocá tu lugar en la cancha.'
              : 'Tocá tu lugar en la cancha. Si atajás, tocá un arco.'}
          </p>
        )}
        <ArmarPitch
          maxStarters={effMax}
          mySeat={mySeat}
          myName={options.nicknameDefault}
          list={list}
          rotating={rotating}
          onSeat={setSeat}
        />
        <SeatBar
          playing={mySeat !== null}
          onNotPlaying={() => setSeat(null)}
          maxStarters={effMax}
          range={range}
          onMaxStarters={setMaxStarters}
          fixedQuota={
            kind === 'club'
              ? `Juegan hasta ${(booking?.format ?? linkedFormat ?? format) + 2} por club, con suplentes.`
              : null
          }
        />

        {list.length > 0 ? (
          <ListMeter
            total={list.length + (mySeat === null ? 0 : 1)}
            max={effMax}
            withMe={mySeat !== null}
          />
        ) : null}
        {leftOut > 0 ? (
          <p className="rs-amber">
            {leftOut === 1
              ? '1 de la lista quedó afuera.'
              : `${leftOut} de la lista quedaron afuera.`}{' '}
            {effMax < range.max
              ? 'Si juegan todos, sumá lugares con el +.'
              : 'No entran más en esta cancha.'}
          </p>
        ) : null}

        {/* Arriba del dock: al final del form quedaría tapado por él. */}
        {error ? (
          <div className="rs-dock-note">
            <p id={`${ids}-error`} role="alert" className="rs-error">
              {error}
            </p>
          </div>
        ) : null}

        <div className="rs-dock">
          <button
            type="submit"
            className="rs-cta"
            disabled={pending || noFijoChoice || missing !== null}
            aria-busy={pending}
          >
            {pending
              ? 'Armando…'
              : missing
                ? `Elegí ${missing === 'hora' ? 'la hora' : 'el complejo'}`
                : grid.withoutBooking && !booking
                  ? 'Crear partido sin turno'
                  : 'Crear y pasar el link'}
          </button>
        </div>
      </form>

      <ListSheet
        open={listOpen}
        onOpenChange={setListOpen}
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
