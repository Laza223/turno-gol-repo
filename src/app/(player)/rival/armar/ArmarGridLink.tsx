'use client'

import { unstable_rethrow } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import type { GridOption, GridResult } from '@/modules/rival/matchday.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { FindGridBookingAction } from '../matchday-actions'
import { CourtChoice, FoundCard, NameSearch } from '../stadium/GridLinkParts'
import { foundReason } from '../stadium/grid-link-text'

/**
 * El turno de la grilla en Armar (maquetas 1A, 1B, 1C y 1F). Al elegir la hora (o un Fijo), busca
 * un turno anotado a nombre de la cuenta o el turno fijo del grupo. Cada búsqueda que no termina en
 * vínculo cuenta para el tope del día (lo cuenta la base): por eso busca recién cuando la persona
 * eligió la hora, con una pausa, y no repite una búsqueda ya hecha.
 *
 * Solo se vincula lo que la persona vio en la tarjeta: sin búsqueda terminada no se manda vínculo.
 *
 * - `auto`: todavía no buscó (o no puede: sin apodo). Se arma sin turno; se vincula desde el partido.
 * - `found`: hay uno (tarjeta verde) o varios (elegir cancha).
 * - `not_found` / `none` / `blocked`: se arma sin turno ("Crear partido sin turno").
 */
export type GridPhase =
  | { kind: 'auto' }
  | { kind: 'searching' }
  | { kind: 'found'; options: GridOption[]; byName: boolean; written: string | null }
  | { kind: 'not_found'; byName: boolean; written: string | null }
  /** Dijo "No es mi turno": puede arrepentirse o buscarlo por nombre. */
  | { kind: 'none'; was: Extract<GridPhase, { kind: 'found' }> | null }
  | { kind: 'blocked'; message: string }

/** Lo que el form manda para el vínculo. */
export type GridLinkFields =
  | { linkMode: 'grid'; courtId: string | null; name: string | null; format: number | null }
  | { linkMode: 'none' }

const SEARCH_DELAY_MS = 600

export function useArmarGridLink({
  enabled,
  searchKey,
  query,
  findAction,
}: {
  /** Sin reserva propia y con el horario elegido a propósito. */
  enabled: boolean
  /** Complejo, día, hora y Fijo: una búsqueda por combinación. */
  searchKey: string
  query: { tenantId: string; date: string; time: string; fijoId: string | null }
  findAction: FindGridBookingAction
}) {
  const [phase, setPhase] = useState<GridPhase>({ kind: 'auto' })
  const [courtId, setCourtId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [namePending, startName] = useTransition()
  const cache = useRef(new Map<string, GridPhase>())
  const queryRef = useRef(query)
  // Antes que el efecto de la búsqueda: los efectos corren en orden de declaración.
  useEffect(() => {
    queryRef.current = query
  })

  function apply(next: GridPhase) {
    setPhase(next)
    setCourtId(next.kind === 'found' ? (next.options[0]?.courtId ?? null) : null)
  }

  function toPhase(
    res: Awaited<ReturnType<FindGridBookingAction>>,
    written: string | null,
  ): GridPhase {
    if (!res.success) {
      // Sin apodo todavía: se arma sin turno y se vincula después desde La cancha.
      if ('code' in res && res.code === 'welcome_required') return { kind: 'auto' }
      return { kind: 'blocked', message: res.error }
    }
    const r: GridResult = res
    if (r.outcome !== 'not_found' && r.options.length > 0) {
      return { kind: 'found', options: r.options, byName: r.byName, written }
    }
    return { kind: 'not_found', byName: r.byName, written }
  }

  useEffect(() => {
    if (!enabled) {
      apply({ kind: 'auto' })
      return
    }
    const cached = cache.current.get(searchKey)
    if (cached) {
      apply(cached)
      return
    }
    setPhase({ kind: 'searching' })
    let alive = true
    const timer = window.setTimeout(() => {
      findAction({ ...queryRef.current, name: null })
        .then((res) => {
          const next = toPhase(res, null)
          if (next.kind !== 'blocked') cache.current.set(searchKey, next)
          if (alive) apply(next)
        })
        .catch((err: unknown) => {
          unstable_rethrow(err)
          if (alive) apply({ kind: 'blocked', message: RIVAL_OFFLINE_MESSAGE })
        })
    }, SEARCH_DELAY_MS)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la combinación la resume searchKey
  }, [enabled, searchKey])

  /** "Buscar" con el nombre que escribió. */
  function searchName() {
    const written = name.trim()
    if (!written) return
    setNameError(null)
    startName(async () => {
      try {
        const res = await findAction({ ...queryRef.current, name: written })
        if (!res.success && 'field' in res && res.field === 'name') {
          const msg = res.error
          startName(() => setNameError(msg))
          return
        }
        const next = toPhase(res, written)
        startName(() => apply(next))
      } catch (err) {
        unstable_rethrow(err)
        startName(() => setNameError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  /** Lo que se manda al crear: un turno solo si la persona lo vio en la tarjeta. */
  function fields(): GridLinkFields {
    if (phase.kind === 'found' && courtId !== null) {
      const option = phase.options.find((o) => o.courtId === courtId)
      return {
        linkMode: 'grid',
        courtId,
        name: phase.written,
        format: option?.format ?? null,
      }
    }
    return { linkMode: 'none' }
  }

  const linked = phase.kind === 'found' && courtId !== null
  const withoutBooking =
    phase.kind === 'not_found' ||
    phase.kind === 'none' ||
    phase.kind === 'blocked' ||
    (phase.kind === 'found' && courtId === null)

  return {
    phase,
    courtId,
    setCourtId,
    name,
    setName,
    nameError,
    namePending,
    searchName,
    dismiss: () => apply({ kind: 'none', was: phase.kind === 'found' ? phase : null }),
    undoDismiss: () => {
      if (phase.kind === 'none' && phase.was) apply(phase.was)
    },
    fields,
    linked,
    withoutBooking,
    /** El aviso ámbar de "sin turno" sobra: está buscando o el no encontrado ya lo explica. */
    quietSlotNote: phase.kind === 'searching' || (phase.kind === 'not_found' && phase.byName),
  }
}

/** Lo que se ve entre el horario y el formato. */
export function ArmarGridLink({
  ids,
  link,
  tenantName,
  startsAt,
}: {
  ids: string
  link: ReturnType<typeof useArmarGridLink>
  tenantName: string
  startsAt: Date | null
}) {
  const { phase } = link
  if (phase.kind === 'searching') {
    return (
      <p className="rs-note" role="status">
        Buscando tu turno en {tenantName}…
      </p>
    )
  }
  if (phase.kind === 'blocked') return <p className="rs-amber">{phase.message}</p>
  if (!startsAt) return null

  if (phase.kind === 'found' && phase.options.length === 1) {
    const option = phase.options[0]!
    return (
      <FoundCard
        title="Encontramos tu turno"
        option={option}
        startsAt={startsAt}
        reason={foundReason(option, phase.written !== null)}
        onDismiss={link.dismiss}
      />
    )
  }
  if (phase.kind === 'found') {
    return (
      <CourtChoice
        name={`${ids}-court`}
        options={phase.options}
        startsAt={startsAt}
        value={link.courtId}
        onChange={link.setCourtId}
        noneHint="Armarlo sin turno"
      />
    )
  }
  if (phase.kind === 'none' && phase.was) {
    return (
      <>
        <p className="rs-hint">
          Lo armás sin ese turno.{' '}
          <button type="button" className="rs-link" onClick={link.undoDismiss}>
            Sí era mi turno
          </button>
        </p>
        {phase.was.byName ? (
          <NameSearch
            id={`${ids}-grid-name`}
            value={link.name}
            onChange={link.setName}
            onSearch={link.searchName}
            pending={link.namePending}
            error={link.nameError}
          />
        ) : null}
      </>
    )
  }
  if (phase.kind === 'not_found' && phase.byName) {
    return (
      <>
        <p className="rs-amber">
          {phase.written
            ? `No encontramos un turno a ese nombre a esa hora en ${tenantName}. Si lo anotaron sin apellido, pedile al encargado que lo agregue.`
            : `No encontramos un turno con tu nombre y apellido a esa hora en ${tenantName}.`}
        </p>
        <NameSearch
          id={`${ids}-grid-name`}
          value={link.name}
          onChange={link.setName}
          onSearch={link.searchName}
          pending={link.namePending}
          error={link.nameError}
        />
        <p className="rs-hint">
          Si todavía no te lo anotaron, armalo igual: sirve para juntar los &quot;Voy&quot; y lo
          buscás después desde el partido.
        </p>
      </>
    )
  }
  return null
}
