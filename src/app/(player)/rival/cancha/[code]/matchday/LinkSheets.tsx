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
import { foundReason } from '../../../stadium/grid-link-text'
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
  if (written) {
    return 'No encontramos un turno a ese nombre a esa hora. Si lo anotaron sin apellido, pedile al encargado que lo agregue.'
  }
  return byName
    ? 'No encontramos un turno con tu nombre y apellido a esa hora.'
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
          {pending ? 'Guardando…' : 'Sí, es este'}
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
          {pending ? 'Guardando…' : courtId === null ? 'Listo' : 'Es este turno'}
        </button>
      </div>
    </>
  )
}

type RunInput = { courtId: string | null; name: string | null; commit: boolean }

/**
 * La búsqueda de la hoja "Vincular turno": busca una vez al abrir y, con cada respuesta, decide
 * el paso que sigue (confirmar, elegir cancha, pedir el nombre o cortar).
 */
function useLinkSearch(
  code: string,
  linkAction: LinkGridBookingAction,
  onLinked: (option: GridOption | null) => void,
) {
  const [step, setStep] = useState<Step>({ kind: 'searching' })
  const [courtId, setCourtId] = useState<string | null>(null)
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

  function run(input: RunInput) {
    setError(null)
    setNameError(null)
    startTransition(async () => {
      try {
        const res = await linkAction(code, input)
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

  return { step, courtId, setCourtId, askName, setAskName, error, nameError, pending, run }
}

/** La búsqueda cortó (tope del día o error de RIVAL): el motivo y "Listo". */
function Blocked({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <>
      <p className="rs-amber">{message}</p>
      <div className="rs-stack">
        <button type="button" className="rs-cta" onClick={onClose}>
          Listo
        </button>
      </div>
    </>
  )
}

/** Sin turno: el aviso de por qué y, para quien puede, el campo de nombre. */
function AskName({
  id,
  step,
  byName,
  name,
  onNameChange,
  onSearch,
  pending,
  error,
}: {
  id: string
  step: Step
  byName: boolean
  name: string
  onNameChange: (name: string) => void
  onSearch: () => void
  pending: boolean
  error: string | null
}) {
  return (
    <>
      {step.kind === 'not_found' ? (
        <p className="rs-amber">{notFoundText(step.written, byName)}</p>
      ) : null}
      {byName ? (
        <NameSearch
          id={id}
          value={name}
          onChange={onNameChange}
          onSearch={onSearch}
          pending={pending}
          error={error}
        />
      ) : null}
      <p className="rs-hint">Si todavía no te lo anotaron, buscalo de nuevo cuando te lo anoten.</p>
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
  const [name, setName] = useState('')
  const search = useLinkSearch(match.code, linkAction, onLinked)
  const { step, pending, run } = search
  const written = step.kind === 'found' || step.kind === 'not_found' ? step.written : null
  // Los turnos a la vista: ninguno mientras se pide el nombre.
  const options = step.kind === 'found' && !search.askName ? step.options : []
  const close = () => onOpenChange(false)

  return (
    <StadiumSheet
      open
      onOpenChange={onOpenChange}
      title={options.length === 1 ? '¿Es este tu turno?' : 'Buscar nuestro turno'}
      description={`Buscamos en ${match.tenantName}, ${whenPhrase(match.startsAt)}.`}
    >
      {step.kind === 'searching' ? (
        <p className="rs-note" role="status">
          Buscando…
        </p>
      ) : null}
      {step.kind === 'blocked' ? <Blocked message={step.message} onClose={close} /> : null}

      {options.length === 1 ? (
        <ConfirmOne
          option={options[0]!}
          startsAt={match.startsAt}
          written={written}
          pending={pending}
          onConfirm={() => run({ courtId: options[0]!.courtId, name: written, commit: true })}
          onNotThis={() => (byName ? search.setAskName(true) : close())}
        />
      ) : null}

      {options.length > 1 ? (
        <ChooseOne
          name={`${id}-court`}
          options={options}
          startsAt={match.startsAt}
          courtId={search.courtId}
          onCourtChange={search.setCourtId}
          pending={pending}
          onLink={(picked) => run({ courtId: picked, name: written, commit: true })}
          onClose={close}
        />
      ) : null}

      {search.askName ? (
        <AskName
          id={`${id}-name`}
          step={step}
          byName={byName}
          name={name}
          onNameChange={setName}
          onSearch={() => run({ courtId: null, name: name.trim(), commit: false })}
          pending={pending}
          error={search.nameError}
        />
      ) : null}

      {search.error ? (
        <p role="alert" className="rs-error">
          {search.error}
        </p>
      ) : null}
      {options.length > 0 ? (
        <p className="rs-fine">
          Si el complejo cambia la cancha o la hora, el partido se actualiza solo.
        </p>
      ) : null}
    </StadiumSheet>
  )
}

/** De dónde salió el turno, en la hoja "Turno reservado". */
function sourceLine(source: MatchdayLinkSource | null, tenantName: string): string {
  if (source === 'fijo') return 'Lo encontramos solos: es el mismo turno fijo de la semana pasada.'
  if (source === 'grid') return `Lo encontramos en ${tenantName}.`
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
            {pending ? 'Sacándolo…' : 'No es nuestro turno'}
          </button>
        ) : null}
      </div>
      {canUnlink ? <p className="rs-fine">Nadie se baja: la lista queda igual.</p> : null}
    </StadiumSheet>
  )
}
