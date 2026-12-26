'use client'

import { unstable_rethrow } from 'next/navigation'
import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { entrySubLabel, GUEST_RELATION_LABEL } from '@/modules/rival/matchday-display'
import {
  GUEST_RELATIONS,
  type GuestRelation,
  type MatchdayRole,
} from '@/modules/rival/matchday.schema'
import type { MatchdayRosterEntry } from '@/modules/rival/matchday.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import { StadiumSheet } from '../../../stadium/StadiumSheet'

const MAX_NAME = 18

/** "Familiar de Nico" → "familiar de Nico": el apodo del anfitrión no se toca. */
const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase('es-AR') + s.slice(1)

type SheetResult = { error: string; field?: string } | null

/** Corre la acción de una hoja y deja el error pintado con los controles ya habilitados. */
function useSheetAction() {
  const [error, setError] = useState<{ error: string; field?: string } | null>(null)
  const [pending, startTransition] = useTransition()
  function run(fn: () => Promise<SheetResult>) {
    setError(null)
    startTransition(async () => {
      try {
        const res = await fn()
        if (res) startTransition(() => setError(res))
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError({ error: RIVAL_OFFLINE_MESSAGE }))
      }
    })
  }
  return { error, setError, pending, run }
}

/**
 * Anotar a un invitado (maqueta 2B): el amigo sin cuenta, como en la lista de WhatsApp. Sin
 * casilla: la línea debajo del botón es la declaración de quien lo anota (mayor de 18 y avisado).
 */
export function AddGuestSheet({
  open,
  onOpenChange,
  hostName,
  goalkeeperFull,
  rotating = false,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Mi apodo: "Rahul · Familiar de Nico". */
  hostName: string
  /** Con dos arqueros titulares y lugar en la cancha, no se puede anotar otro arquero. */
  goalkeeperFull: boolean
  /** Rotan el arco: no se elige puesto. */
  rotating?: boolean
  onSubmit: (input: {
    name: string
    relation: GuestRelation
    role: MatchdayRole
  }) => Promise<SheetResult>
}) {
  const ids = useId()
  const [name, setName] = useState('')
  const [relation, setRelation] = useState<GuestRelation>('friend')
  const [role, setRole] = useState<MatchdayRole>('field')
  const { error, setError, pending, run } = useSheetAction()

  function reset() {
    setName('')
    setRelation('friend')
    setRole('field')
    setError(null)
  }

  // Si se llenaron los dos arcos con la hoja abierta, el invitado va de jugador.
  const effectiveRole: MatchdayRole = goalkeeperFull || rotating ? 'field' : role
  const shownName = name.trim()
  const nameError = error && (error.field === 'name' || !error.field) ? error : null

  return (
    <StadiumSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) reset()
        onOpenChange(next)
      }}
      title="Anotar a un invitado"
      description="Para el amigo que no tiene cuenta. Si después entra con la suya, elige su nombre y el lugar pasa a ser suyo."
    >
      <form
        className="rs-stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            const res = await onSubmit({ name, relation, role: effectiveRole })
            if (!res) reset()
            return res
          })
        }}
      >
        <div className="rs-field">
          <div className="flex items-baseline justify-between">
            <label htmlFor={`${ids}-name`}>Nombre o apodo</label>
            <span className="rs-label" aria-hidden="true">
              {name.length}/{MAX_NAME}
            </span>
          </div>
          <input
            id={`${ids}-name`}
            className="rs-input"
            value={name}
            maxLength={MAX_NAME}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? `${ids}-error` : undefined}
          />
        </div>
        <div>
          <span id={`${ids}-rel`} className="rs-label">
            Es tu…
          </span>
          <div className="rs-chips" role="group" aria-labelledby={`${ids}-rel`}>
            {GUEST_RELATIONS.map((r) => (
              <button
                key={r}
                type="button"
                className="rs-pill"
                aria-pressed={relation === r}
                onClick={() => setRelation(r)}
              >
                {GUEST_RELATION_LABEL[r]}
              </button>
            ))}
          </div>
        </div>
        {rotating ? null : (
          <div>
            <span id={`${ids}-role`} className="rs-label">
              Juega de
            </span>
            <div className="rs-chips" role="group" aria-labelledby={`${ids}-role`}>
              <button
                type="button"
                className="rs-pill"
                aria-pressed={effectiveRole === 'field'}
                onClick={() => setRole('field')}
              >
                Jugador
              </button>
              <button
                type="button"
                className="rs-pill"
                aria-pressed={effectiveRole === 'goalkeeper'}
                disabled={goalkeeperFull}
                onClick={() => setRole('goalkeeper')}
              >
                {goalkeeperFull ? 'Arquero · 2/2' : 'Arquero'}
              </button>
            </div>
          </div>
        )}
        {error ? (
          <p id={`${ids}-error`} role="alert" className="rs-error">
            {error.error}
          </p>
        ) : null}
        <button type="submit" className="rs-cta" disabled={pending} aria-busy={pending}>
          {pending ? 'Anotando…' : 'Anotarlo'}
        </button>
        <p className="rs-legal">
          Al anotarlo confirmás que es mayor de 18 y que sabe que lo anotás. Si no quiere figurar,{' '}
          <a href="mailto:privacidad@turnogol.app">escribinos</a> y lo sacamos.
        </p>
        {shownName ? (
          <p className="rs-legal">
            Se ve como &quot;{shownName} · {GUEST_RELATION_LABEL[relation]} de {hostName}&quot;.
          </p>
        ) : null}
      </form>
    </StadiumSheet>
  )
}

/**
 * "Elegir mi nombre": me anotaron como invitado y entro con mi cuenta. Primero elijo cuál de los
 * invitados soy y confirmo en un toque ("¿Sos Rahul, familiar de Nico?"). Me quedo con esa misma
 * ficha: el lugar, el orden en el banco y el puesto.
 */
export function ClaimSheet({
  open,
  onOpenChange,
  guests,
  onClaim,
  joinInstead = null,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Los invitados sin reclamar que puedo reclamar (`canClaim`). */
  guests: MatchdayRosterEntry[]
  onClaim: (entryId: string) => Promise<SheetResult>
  /** Llegó tocando "Voy": si no es ninguno, se anota igual. */
  joinInstead?: { label: string; onJoin: () => void } | null
}) {
  const [picked, setPicked] = useState<MatchdayRosterEntry | null>(null)
  const { error, setError, pending, run } = useSheetAction()
  const backRef = useRef<HTMLButtonElement>(null)

  // El diálogo es el mismo al pasar a "¿Sos X?" (no se vuelve a abrir): el foco va a "No soy yo"
  // a mano, así un Enter apurado no reclama un lugar ajeno.
  useEffect(() => {
    if (picked) backRef.current?.focus()
  }, [picked])

  function close(next: boolean) {
    if (!next) {
      setPicked(null)
      setError(null)
    }
    onOpenChange(next)
  }

  if (picked) {
    const sub = entrySubLabel(picked)
    return (
      <StadiumSheet
        open={open}
        onOpenChange={close}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          backRef.current?.focus()
        }}
        title={`¿Sos ${picked.displayName}${sub ? `, ${lowerFirst(sub)}` : ''}?`}
        description="Te quedás con su lugar en el partido. Entrás con tu cuenta y dejás de figurar como invitado."
      >
        {error ? (
          <p role="alert" className="rs-error">
            {error.error}
          </p>
        ) : null}
        <div className="rs-stack">
          <button
            type="button"
            className="rs-cta"
            disabled={pending}
            aria-busy={pending}
            onClick={() => run(() => onClaim(picked.entryId))}
          >
            {pending ? 'Guardando…' : 'Sí, soy yo'}
          </button>
          <button
            ref={backRef}
            type="button"
            className="rs-ghost"
            onClick={() => {
              setPicked(null)
              setError(null)
            }}
          >
            No soy yo
          </button>
        </div>
      </StadiumSheet>
    )
  }

  return (
    <StadiumSheet
      open={open}
      onOpenChange={close}
      title="¿Ya estás en la lista?"
      description={
        guests.length > 0
          ? 'Elegí tu nombre y te quedás con ese lugar.'
          : 'En este partido no hay nadie anotado sin cuenta. Si vas, anotate con "Voy".'
      }
    >
      <div className="rs-stack">
        {guests.map((g) => {
          const sub = entrySubLabel(g)
          return (
            <button
              key={g.entryId}
              type="button"
              className="rs-option"
              onClick={() => setPicked(g)}
            >
              <b>{g.displayName}</b>
              <small>
                {[sub, g.status === 'bench' ? `En el banco, ${g.benchPosition}º` : 'En cancha']
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </button>
          )
        })}
        {/* Fijo abajo: con una lista larga, quien no está en ella no lo encontraría. */}
        <div className="rs-sheet-foot">
          {joinInstead ? (
            <button type="button" className="rs-ghost" onClick={joinInstead.onJoin}>
              {joinInstead.label}
            </button>
          ) : (
            <button type="button" className="rs-ghost" onClick={() => close(false)}>
              Volver
            </button>
          )}
        </div>
      </div>
    </StadiumSheet>
  )
}

/** Confirmación de sacar a un invitado o de revertir un reclamo. */
export function GuestChangeSheet({
  open,
  onOpenChange,
  entry,
  kind,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  entry: MatchdayRosterEntry
  kind: 'remove' | 'revert'
  onConfirm: () => Promise<SheetResult>
}) {
  const { error, setError, pending, run } = useSheetAction()
  const backRef = useRef<HTMLButtonElement>(null)
  const name = entry.displayName
  return (
    <StadiumSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null)
        onOpenChange(next)
      }}
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        backRef.current?.focus()
      }}
      title={
        kind === 'remove' ? `¿Sacar a ${name} del partido?` : `¿El lugar de ${name} no era suyo?`
      }
      description={
        kind === 'remove'
          ? 'Su lugar queda libre. Si hay alguien en el banco, sube solo.'
          : 'Es por si alguien eligió un nombre que no era el suyo. Vuelve a figurar como invitado, sin cuenta. Si quien lo anotó ya se bajó, ese lugar queda libre.'
      }
    >
      {error ? (
        <p role="alert" className="rs-error">
          {error.error}
        </p>
      ) : null}
      <div className="rs-stack">
        <button
          type="button"
          className="rs-ghost rs-ghost--danger"
          disabled={pending}
          aria-busy={pending}
          onClick={() => run(onConfirm)}
        >
          {pending
            ? kind === 'remove'
              ? 'Sacando…'
              : 'Devolviendo…'
            : kind === 'remove'
              ? `Sí, sacar a ${name}`
              : 'Sí, devolver el lugar'}
        </button>
        <button
          ref={backRef}
          type="button"
          className="rs-ghost"
          onClick={() => onOpenChange(false)}
        >
          Volver
        </button>
      </div>
    </StadiumSheet>
  )
}

/** Qué pasa si me bajo: mis invitados salen conmigo y mi lugar puede quedar para otro. */
function leaveDescription(guestNames: string[], onBench: boolean, hasBench: boolean): string {
  if (guestNames.length > 0) {
    const who =
      guestNames.length === 1
        ? `${guestNames[0]} también sale`
        : `${guestNames.slice(0, -1).join(', ')} y ${guestNames.at(-1)} también salen`
    return `Los anotaste vos, así que ${who} del partido. Si hay gente en el banco, sube sola.`
  }
  if (onBench) return 'Perdés tu lugar en el banco. Si volvés, vas al final.'
  return hasBench
    ? 'Tu lugar pasa al primero del banco. Si volvés, vas al final del banco.'
    : 'Tu lugar queda libre y se lo puede quedar otro.'
}

/** "Me bajo" siempre pregunta: está donde hasta recién estaba "Voy" y el lugar se puede perder. */
export function LeaveSheet({
  open,
  onOpenChange,
  guestNames,
  onBench = false,
  hasBench,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Mis invitados sin reclamar: salen conmigo. */
  guestNames: string[]
  /** Estoy en el banco, no de titular. */
  onBench?: boolean
  /** Hay alguien esperando mi lugar. */
  hasBench: boolean
  onConfirm: () => void
}) {
  const backRef = useRef<HTMLButtonElement>(null)
  return (
    <StadiumSheet
      open={open}
      onOpenChange={onOpenChange}
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        backRef.current?.focus()
      }}
      title="¿Te bajás del partido?"
      description={leaveDescription(guestNames, onBench, hasBench)}
    >
      <div className="rs-stack">
        <button
          type="button"
          className="rs-ghost rs-ghost--danger"
          onClick={() => {
            onOpenChange(false)
            onConfirm()
          }}
        >
          Sí, me bajo
        </button>
        <button
          ref={backRef}
          type="button"
          className="rs-ghost"
          onClick={() => onOpenChange(false)}
        >
          Volver
        </button>
      </div>
    </StadiumSheet>
  )
}
