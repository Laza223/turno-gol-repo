'use client'

import { unstable_rethrow } from 'next/navigation'
import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { matchdayDayTime } from '@/modules/rival/matchday-display'
import type {
  GridOption,
  GridResult,
  MatchdayLinkSource,
  MatchdayPublic,
} from '@/modules/rival/matchday.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { LinkGridBookingAction, UnlinkBookingAction } from '../../../matchday-actions'
import { CourtChoice, FoundCard, NameSearch } from '../../../stadium/GridLinkParts'
import { foundReason, optionLabel } from '../../../stadium/grid-link-text'
import { StadiumSheet } from '../../../stadium/StadiumSheet'

type Step =
  | { kind: 'searching' }
  | { kind: 'found'; options: GridOption[]; written: string | null }
  | { kind: 'not_found'; written: string | null }
  | { kind: 'blocked'; message: string }

/** "el martes 15 a las 21:00". */
function whenPhrase(startsAt: Date): string {
  const [weekdayDay, time] = matchdayDayTime(startsAt).split(' · ')
  const [weekday, day] = (weekdayDay ?? '').split(' ')
  return `el ${(weekday ?? '').toLowerCase()} ${day ?? ''} a las ${time ?? ''}`
}

/** El aviso ámbar cuando no hubo turno: al nombre escrito, al de la cuenta o el turno fijo. */
function notFoundText(written: string | null, byName: boolean): string {
  if (written) return 'No encontramos un turno a ese nombre a esa hora.'
  return byName
    ? 'No encontramos un turno a tu nombre a esa hora.'
    : 'No encontramos el turno fijo del grupo a esa hora.'
}

/** Un solo turno: confirmarlo ("Es este, vincular") o seguir buscando ("No es este"). */
function ConfirmOne({
  option,
  startsAt,
  written,
  pending,
  onConfirm,
  onNotThis,
}: {
  option: GridOption
  startsAt: Date
  written: string | null
  pending: boolean
  onConfirm: () => void
  onNotThis: () => void
}) {
  return (
    <>
      <FoundCard
        title={optionLabel(option)}
        option={option}
        startsAt={startsAt}
        reason={foundReason(option, written !== null)}
      />
      <div className="rs-stack">
        <button
          type="button"
          className="rs-cta"
          disabled={pending}
          aria-busy={pending}
          onClick={onConfirm}
        >
          {pending ? 'Vinculando…' : 'Es este, vincular'}
        </button>
        <button type="button" className="rs-ghost" disabled={pending} onClick={onNotThis}>
          No es este
        </button>
      </div>
    </>
  )
}

/** Varios turnos: elegir la cancha o dejarlo sin turno. */
function ChooseOne({
  name,
  options,
  startsAt,
  courtId,
  onCourtChange,
  pending,
  onLink,
  onClose,
}: {
  name: string
  options: GridOption[]
  startsAt: Date
  courtId: string | null
  onCourtChange: (courtId: string | null) => void
  pending: boolean
  onLink: (courtId: string) => void
  onClose: () => void
}) {
  return (
    <>
      <CourtChoice
        name={name}
        options={options}
        startsAt={startsAt}
        value={courtId}
        onChange={onCourtChange}
        noneHint="Dejarlo sin turno"
      />
      <div className="rs-stack">
        <button
          type="button"
          className="rs-cta"
          disabled={pending}
          aria-busy={pending}
          onClick={() => (courtId === null ? onClose() : onLink(courtId))}
        >
          {pending ? 'Vinculando…' : courtId === null ? 'Listo' : 'Vincular este turno'}
        </button>
      </div>
    </>
  )
}

/**
 * La hoja "Vincular turno" (maqueta 1E). Al abrir busca a la hora del partido a nombre de la
 * cuenta (o el turno fijo del grupo): si lo encuentra, pide confirmar; si hay varios, elegir
 * cancha; si no, el campo de nombre (solo para quien puede buscar por nombre). Se monta al abrir:
 * cada apertura es una búsqueda nueva.
 */
export function LinkSheet({
  match,
  byName,
  onOpenChange,
  linkAction,
  onLinked,
}: {
  match: MatchdayPublic
  byName: boolean
  onOpenChange: (open: boolean) => void
  linkAction: LinkGridBookingAction
  onLinked: (option: GridOption | null) => void
}) {
  const id = useId()
  const [step, setStep] = useState<Step>({ kind: 'searching' })
  const [courtId, setCourtId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [askName, setAskName] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const started = useRef(false)

  function show(res: Awaited<ReturnType<LinkGridBookingAction>>, written: string | null) {
    if (!res.success) {
      if ('field' in res && res.field === 'name') {
        setNameError(res.error)
        return
      }
      // En La cancha el texto general del tope ("desde el partido") no aplica: ya está acá.
      const limit = 'code' in res && res.code === 'link_limit'
      setStep({
        kind: 'blocked',
        message: limit
          ? 'Ya buscaste muchas veces hoy. Mañana podés volver a buscarlo acá.'
          : res.error,
      })
      setAskName(false)
      return
    }
    const r: GridResult = res
    if (r.outcome === 'linked') {
      onLinked(r.options[0] ?? null)
      return
    }
    if (r.outcome === 'choose' && r.options.length > 0) {
      setStep({ kind: 'found', options: r.options, written })
      setCourtId(r.options[0]!.courtId)
      setAskName(false)
      return
    }
    setStep({ kind: 'not_found', written })
    setAskName(true)
  }

  function run(input: { courtId: string | null; name: string | null; commit: boolean }) {
    setError(null)
    setNameError(null)
    startTransition(async () => {
      try {
        const res = await linkAction(match.code, input)
        startTransition(() => show(res, input.name))
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  // Al abrir: una sola búsqueda (el ref ataja el doble efecto de StrictMode).
  useEffect(() => {
    if (started.current) return
    started.current = true
    run({ courtId: null, name: null, commit: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar
  }, [])

  const written = step.kind === 'found' || step.kind === 'not_found' ? step.written : null
  const single = step.kind === 'found' && step.options.length === 1 ? step.options[0]! : null

  return (
    <StadiumSheet
      open
      onOpenChange={onOpenChange}
      title="Vincular turno"
      description={`Buscamos en la grilla de ${match.tenantName}, ${whenPhrase(match.startsAt)}.`}
    >
      {step.kind === 'searching' ? (
        <p className="rs-note" role="status">
          Buscando…
        </p>
      ) : null}
      {step.kind === 'blocked' ? (
        <>
          <p className="rs-amber">{step.message}</p>
          <div className="rs-stack">
            <button type="button" className="rs-cta" onClick={() => onOpenChange(false)}>
              Listo
            </button>
          </div>
        </>
      ) : null}

      {single && !askName ? (
        <ConfirmOne
          option={single}
          startsAt={match.startsAt}
          written={written}
          pending={pending}
          onConfirm={() => run({ courtId: single.courtId, name: written, commit: true })}
          onNotThis={() => (byName ? setAskName(true) : onOpenChange(false))}
        />
      ) : null}

      {step.kind === 'found' && step.options.length > 1 && !askName ? (
        <ChooseOne
          name={`${id}-court`}
          options={step.options}
          startsAt={match.startsAt}
          courtId={courtId}
          onCourtChange={setCourtId}
          pending={pending}
          onLink={(picked) => run({ courtId: picked, name: step.written, commit: true })}
          onClose={() => onOpenChange(false)}
        />
      ) : null}

      {askName ? (
        <>
          {step.kind === 'not_found' ? (
            <p className="rs-amber">{notFoundText(step.written, byName)}</p>
          ) : null}
          {byName ? (
            <NameSearch
              id={`${id}-name`}
              value={name}
              onChange={setName}
              onSearch={() => run({ courtId: null, name: name.trim(), commit: false })}
              pending={pending}
              error={nameError}
            />
          ) : null}
          <p className="rs-hint">Si todavía no te lo anotaron, vinculalo cuando te lo anoten.</p>
        </>
      ) : null}

      {error ? (
        <p role="alert" className="rs-error">
          {error}
        </p>
      ) : null}
      <p className="rs-fine">
        Si el complejo cambia la cancha o la hora, el partido se actualiza solo.
      </p>
    </StadiumSheet>
  )
}

/** De dónde salió el turno, en la hoja "Turno reservado". */
function sourceLine(source: MatchdayLinkSource | null, tenantName: string): string {
  if (source === 'fijo') return 'Se vinculó solo: es el mismo turno fijo de la semana pasada.'
  if (source === 'grid') return `Lo encontramos en la grilla de ${tenantName}.`
  return `Es tu reserva en ${tenantName}.`
}

/**
 * "Turno reservado ›" (maqueta 1G): de dónde salió el turno y, para quien gestiona, "No es nuestro
 * turno, desvincular". El partido vuelve a "Sin turno" y la lista queda igual.
 */
export function LinkedSheet({
  match,
  source,
  canUnlink,
  onOpenChange,
  unlinkAction,
  onUnlinked,
}: {
  match: MatchdayPublic
  source: MatchdayLinkSource | null
  canUnlink: boolean
  onOpenChange: (open: boolean) => void
  unlinkAction: UnlinkBookingAction
  onUnlinked: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const doneRef = useRef<HTMLButtonElement>(null)

  function unlink() {
    setError(null)
    startTransition(async () => {
      try {
        const res = await unlinkAction(match.code)
        if (!res.success) {
          const msg = res.error
          startTransition(() => setError(msg))
          return
        }
        onUnlinked()
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  const court = match.courtName ? `${match.courtName} · ` : ''
  return (
    <StadiumSheet
      open
      onOpenChange={onOpenChange}
      // El foco arranca en "Listo": un Enter apurado no desvincula.
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        doneRef.current?.focus()
      }}
      title="Turno reservado"
      description={`${court}Fútbol ${match.format} · ${whenPhrase(match.startsAt)}. ${sourceLine(source, match.tenantName)}`}
    >
      {error ? (
        <p role="alert" className="rs-error">
          {error}
        </p>
      ) : null}
      <div className="rs-stack">
        <button
          ref={doneRef}
          type="button"
          className="rs-ghost"
          onClick={() => onOpenChange(false)}
        >
          Listo
        </button>
        {canUnlink ? (
          <button
            type="button"
            className="rs-ghost rs-ghost--danger"
            disabled={pending}
            aria-busy={pending}
            onClick={unlink}
          >
            {pending ? 'Desvinculando…' : 'No es nuestro turno, desvincular'}
          </button>
        ) : null}
      </div>
      {canUnlink ? <p className="rs-fine">Nadie se baja: la lista queda igual.</p> : null}
    </StadiumSheet>
  )
}
