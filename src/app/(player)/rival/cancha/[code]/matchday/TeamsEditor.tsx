'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { unstable_rethrow } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { cn } from '@/lib/utils'
import { defaultPitchView, type PitchView } from '@/modules/rival/matchday-pitch'
import type { MatchdayRosterEntry, TeamsDraft } from '@/modules/rival/matchday.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import { pickOnPitch, sameTeams, teamsProblem, teamsUneven } from '@/modules/rival/team-balance'
import { TEAM_LABEL } from '@/modules/rival/matchday-display'
import type { DraftTeamsAction, SaveTeamsAction } from '../../../matchday-actions'
import { useStadiumClass } from '../../../stadium/StadiumRoot'
import { StadiumSheet } from '../../../stadium/StadiumSheet'
import { TeamPitch } from './TeamPitch'

type Teams = { white: string[]; bib: string[] }

/** Lo que vuelve al cerrar: guardados (para la hoja de WhatsApp) o un error para La cancha. */
export type TeamsEditorResult =
  | { kind: 'saved'; teams: Teams; starters: MatchdayRosterEntry[] }
  | { kind: 'stale'; error: string }

const PROBLEM_TEXT = {
  sizes: 'Los equipos tienen que quedar parejos. Como mucho, uno más de un lado.',
  goalkeepers: 'Los dos arqueros tienen que quedar en equipos distintos.',
  too_few: 'Para armar equipos hacen falta al menos 4 titulares.',
} as const

/** "se bajó Tincho y subió Juampi": quién cambió mientras se editaba (maqueta 2I). */
function changeNotice(left: string[], joined: string[]): string {
  const join = (names: string[]) =>
    names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`
  const parts = [
    left.length > 0 ? `${left.length === 1 ? 'se bajó' : 'se bajaron'} ${join(left)}` : null,
    joined.length > 0 ? `${joined.length === 1 ? 'entró' : 'entraron'} ${join(joined)}` : null,
  ].filter(Boolean)
  const what = parts.join(' y ')
  return `Cambió la lista mientras editabas. ${what.charAt(0).toUpperCase()}${what.slice(1)}. Ya actualizamos los equipos.`
}

type CallFail = { success: false; error: string; code?: string }
const isOk = <R extends { success: boolean }>(r: R): r is Extract<R, { success: true }> => r.success
const isFail = <R extends { success: boolean }>(r: R): r is R & CallFail => !r.success

/**
 * Las llamadas al servidor del editor (armar y guardar): un error queda a la vista, "cambió la
 * lista" (`stale`) cierra el editor y sin red avisa. Los `set*` después del await van en
 * `startTransition` (ver .claude/rules/server-actions.md).
 */
function useEditorCall(
  onClose: (result: TeamsEditorResult | null) => void,
  setError: (error: string | null) => void,
) {
  const [pending, startTransition] = useTransition()
  function run<R extends { success: true } | CallFail>(
    call: () => Promise<R>,
    onOk: (res: Extract<R, { success: true }>) => void,
  ) {
    setError(null)
    startTransition(async () => {
      try {
        const res = await call()
        if (isOk(res)) return onOk(res)
        if (isFail(res) && res.code === 'stale') {
          return onClose({ kind: 'stale', error: res.error })
        }
        if (isFail(res)) startTransition(() => setError(res.error))
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }
  return { pending, startTransition, run }
}

/** Compara lo que se mandó con lo que devolvió el servidor y arma el aviso. */
function listChangeNotice(
  sent: Teams,
  draft: TeamsDraft,
  byId: ReadonlyMap<string, MatchdayRosterEntry>,
): string {
  const before = new Set([...sent.white, ...sent.bib])
  const after = new Set([...draft.white, ...draft.bib])
  const left = [...before]
    .filter((id) => !after.has(id))
    .map((id) => byId.get(id)?.displayName ?? 'Invitado')
  const joined = draft.starters.filter((s) => !before.has(s.entryId)).map((s) => s.displayName)
  return changeNotice(left, joined)
}

/**
 * Armar equipos (maquetas 2E, 2F y 2I), a pantalla entera, para quien gestiona. El servidor arma
 * los equipos ("Equipos parejos"); se cruzan tocando dos ("Editado a mano"); "Mezclar de nuevo"
 * pide otra mezcla pareja y "⇅ Pecheras" da vuelta quién lleva pechera. Nunca números.
 */
export function TeamsEditor({
  code,
  format,
  rotating = false,
  starters: initialStarters,
  saved,
  onClose,
  draftAction,
  saveAction,
}: {
  code: string
  format: number
  /** Rotan el arco: el dibujo no separa los arcos. */
  rotating?: boolean
  /** Los titulares como los dibujó La cancha. */
  starters: MatchdayRosterEntry[]
  /** Los equipos guardados (si todos los titulares tienen uno) y si fueron a mano. */
  saved: { teams: Teams; manual: boolean } | null
  onClose: (result: TeamsEditorResult | null) => void
  draftAction: DraftTeamsAction
  saveAction: SaveTeamsAction
}) {
  const stadium = useStadiumClass()
  const [starters, setStarters] = useState(initialStarters)
  const [teams, setTeams] = useState<Teams | null>(saved?.teams ?? null)
  const [manual, setManual] = useState(saved?.manual ?? false)
  const [selected, setSelected] = useState<string | null>(null)
  const [view, setView] = useState<PitchView>(() => defaultPitchView(format))
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { pending, startTransition, run } = useEditorCall(onClose, setError)
  const firstDraft = useRef(false)
  // Con qué abrió el editor (los guardados o la primera mezcla del motor): si los equipos de
  // ahora son otros, cerrar pregunta antes de descartarlos.
  const baseline = useRef<Teams | null>(saved?.teams ?? null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const uneven = teams !== null && teamsUneven(teams)

  function requestClose() {
    const from = baseline.current
    if (teams && from && !sameTeams(teams, from)) setConfirmDiscard(true)
    else onClose(null)
  }

  const byId = useMemo(() => new Map(starters.map((s) => [s.entryId, s])), [starters])
  const sideOf = (ids: string[]) =>
    ids.map((id) => byId.get(id)).filter((e): e is MatchdayRosterEntry => e !== undefined)

  function applyDraft(d: TeamsDraft) {
    const next = { white: d.white, bib: d.bib }
    baseline.current ??= next
    setStarters(d.starters)
    setTeams(next)
    setManual(false)
    setSelected(null)
  }

  function draft(mode: 'balance' | 'shuffle') {
    run(
      () => draftAction(code, mode, mode === 'shuffle' ? teams : null),
      (res) => startTransition(() => applyDraft(res)),
    )
  }

  // Sin equipos guardados, el editor abre con los que arma el motor.
  useEffect(() => {
    if (teams || firstDraft.current) return
    firstDraft.current = true
    draft('balance')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una sola vez, al abrir
  }, [])

  function pick(side: 'white' | 'bib', entry: MatchdayRosterEntry | null) {
    if (!teams || pending) return
    setError(null)
    const next = pickOnPitch(teams, selected, side, entry?.entryId ?? null)
    setTeams(next.teams)
    setSelected(next.selected)
    if (next.moved) setManual(true)
  }

  function flip() {
    if (!teams) return
    setTeams({ white: teams.bib, bib: teams.white })
    setSelected(null)
  }

  function save() {
    if (!teams) return
    const problem = teamsProblem(
      teams,
      starters.map((s) => ({ id: s.entryId, goalkeeper: s.role === 'goalkeeper' })),
    )
    if (problem && problem !== 'stale') {
      setError(PROBLEM_TEXT[problem])
      return
    }
    const sent = teams
    run(
      () => saveAction(code, { ...sent, manual }),
      (res) => {
        if (res.outcome === 'saved') {
          onClose({ kind: 'saved', teams: sent, starters })
          return
        }
        const d = res.draft
        const text = listChangeNotice(sent, d, byId)
        startTransition(() => {
          setStarters(d.starters)
          setTeams({ white: d.white, bib: d.bib })
          setSelected(null)
          setNotice(text)
        })
      },
    )
  }

  const white = sideOf(teams?.white ?? [])
  const bib = sideOf(teams?.bib ?? [])
  const selectedName = selected ? (byId.get(selected)?.displayName ?? null) : null

  return (
    <DialogPrimitive.Root open onOpenChange={(o) => !o && requestClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content className={cn(stadium, 'rs-editor')} aria-describedby={undefined}>
          <header className="rs-editor-head">
            <button type="button" className="rs-text-btn" onClick={requestClose}>
              <span aria-hidden="true">✕ </span>Cancelar
            </button>
            <DialogPrimitive.Title className="rs-editor-title">Armar equipos</DialogPrimitive.Title>
            <span className="rs-editor-spacer" aria-hidden="true" />
          </header>

          <div className="rs-editor-body">
            <div className="rs-count">
              <TeamsStatus
                state={uneven ? 'uneven' : manual ? 'manual' : 'balanced'}
                pending={pending}
                onRebalance={() => draft('balance')}
                view={view}
                onView={setView}
              />
            </div>

            <TeamsBoard
              teams={teams}
              white={white}
              bib={bib}
              view={view}
              starterCount={starters.length}
              rotating={rotating}
              selected={selected}
              selectedName={selectedName}
              onPick={pick}
            />

            <div className="rs-tools">
              <button
                type="button"
                className="rs-ghost"
                disabled={!teams || pending}
                onClick={() => draft('shuffle')}
              >
                <span aria-hidden="true">↻ </span>Mezclar de nuevo
              </button>
              <button
                type="button"
                className="rs-ghost"
                disabled={!teams || pending}
                onClick={flip}
              >
                <span aria-hidden="true">⇅ </span>Pecheras
              </button>
            </div>
          </div>

          <EditorFooter
            error={error}
            notice={notice}
            canSave={teams !== null && !pending}
            saving={pending && teams !== null}
            onSave={save}
          />
          <DiscardSheet
            open={confirmDiscard}
            onOpenChange={setConfirmDiscard}
            onDiscard={() => onClose(null)}
            hasSaved={saved !== null}
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

/** La guía, y la cancha o la lista con los equipos (o "Armando…" mientras el motor trabaja). */
function TeamsBoard({
  teams,
  white,
  bib,
  view,
  starterCount,
  rotating,
  selected,
  selectedName,
  onPick,
}: {
  teams: Teams | null
  white: MatchdayRosterEntry[]
  bib: MatchdayRosterEntry[]
  view: PitchView
  starterCount: number
  rotating: boolean
  selected: string | null
  selectedName: string | null
  onPick: (side: 'white' | 'bib', entry: MatchdayRosterEntry | null) => void
}) {
  let board
  if (!teams) {
    board = (
      <p className="rs-note" role="status">
        Armando equipos parejos…
      </p>
    )
  } else if (view === 'pitch') {
    board = (
      <TeamPitch
        white={white}
        bib={bib}
        maxStarters={starterCount}
        rotating={rotating}
        showCounts
        picking={{ selected, onPick }}
      />
    )
  } else {
    board = <TeamLists white={white} bib={bib} selected={selected} onPick={onPick} />
  }
  return (
    <>
      <p className="rs-guide" aria-live="polite">
        {selectedName
          ? `Ahora tocá a quién lo cambiás por ${selectedName}.`
          : 'Tocá dos jugadores para cruzarlos de equipo.'}
      </p>
      {board}
    </>
  )
}

/** Abajo del editor: el error o el aviso arriba del dock, y "Guardar equipos". */
function EditorFooter({
  error,
  notice,
  canSave,
  saving,
  onSave,
}: {
  error: string | null
  notice: string | null
  canSave: boolean
  saving: boolean
  onSave: () => void
}) {
  return (
    <>
      <div className={error || notice ? 'rs-dock-note rs-editor-note' : undefined}>
        {error ? (
          <p role="alert" className="rs-error">
            {error}
          </p>
        ) : null}
        <p className={notice ? 'rs-note' : 'sr-only'} role="status">
          {notice}
        </p>
      </div>
      <div className="rs-dock rs-editor-dock">
        <button
          type="button"
          className="rs-cta"
          disabled={!canSave}
          aria-busy={saving}
          onClick={onSave}
        >
          {saving ? 'Guardando…' : 'Guardar equipos'}
        </button>
      </div>
    </>
  )
}

/**
 * El sello de arriba del editor: "Equipos parejos" con La cancha / Lista, o "Editado a mano" /
 * "Equipos desparejos" con "Volver a equilibrar".
 */
function TeamsStatus({
  state,
  pending,
  onRebalance,
  view,
  onView,
}: {
  state: 'balanced' | 'manual' | 'uneven'
  pending: boolean
  onRebalance: () => void
  view: PitchView
  onView: (view: PitchView) => void
}) {
  if (state !== 'balanced') {
    return (
      <>
        <b className="rs-teams-badge rs-teams-badge--manual">
          {state === 'uneven' ? 'Equipos desparejos' : 'Editado a mano'}
        </b>
        <button type="button" className="rs-ghost" disabled={pending} onClick={onRebalance}>
          <span aria-hidden="true">↺ </span>Volver a equilibrar
        </button>
      </>
    )
  }
  return (
    <>
      <b className="rs-teams-badge">
        <span aria-hidden="true">● </span>Equipos parejos
      </b>
      <div className="rs-seg" role="group" aria-label="Cómo ver los equipos">
        <button type="button" aria-pressed={view === 'pitch'} onClick={() => onView('pitch')}>
          La cancha
        </button>
        <button type="button" aria-pressed={view === 'list'} onClick={() => onView('list')}>
          Lista
        </button>
      </div>
    </>
  )
}

/** "¿Descartar los cambios?": cerrar el editor con equipos sin guardar. El foco arranca en Volver. */
function DiscardSheet({
  open,
  onOpenChange,
  onDiscard,
  hasSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDiscard: () => void
  /** Si ya había equipos guardados, esos quedan. */
  hasSaved: boolean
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
      title="¿Descartar los cambios?"
      description={
        hasSaved
          ? 'Quedan los equipos que ya estaban guardados.'
          : 'Los equipos que armaste no se guardan.'
      }
    >
      <div className="rs-stack">
        <button type="button" className="rs-ghost rs-ghost--danger" onClick={onDiscard}>
          Sí, descartar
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

/** La vista Lista del editor: los dos equipos en columnas, cada jugador es un botón. */
function TeamLists({
  white,
  bib,
  selected,
  onPick,
}: {
  white: MatchdayRosterEntry[]
  bib: MatchdayRosterEntry[]
  selected: string | null
  onPick: (side: 'white' | 'bib', entry: MatchdayRosterEntry | null) => void
}) {
  return (
    <div className="rs-team-lists">
      {(['white', 'bib'] as const).map((side) => {
        const members = side === 'white' ? white : bib
        return (
          <section
            key={side}
            className="rs-card"
            aria-label={`${TEAM_LABEL[side]}, ${members.length}`}
          >
            <h2 aria-hidden="true">
              <i className={cn('rs-ring', side === 'white' ? 'rs-ring--white' : 'rs-ring--bib')} />
              {TEAM_LABEL[side]} · {members.length}
            </h2>
            <ul>
              {members.map((e) => (
                <li key={e.entryId}>
                  <button
                    type="button"
                    className={cn('rs-team-row', selected === e.entryId && 'rs-pick--on')}
                    aria-pressed={selected === e.entryId}
                    onClick={() => onPick(side, e)}
                  >
                    <b>{e.displayName}</b>
                    {e.role === 'goalkeeper' ? <span>Arquero</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
