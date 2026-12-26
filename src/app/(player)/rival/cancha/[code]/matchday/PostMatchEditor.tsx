'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { unstable_rethrow } from 'next/navigation'
import { useState, useTransition } from 'react'
import { cn } from '@/lib/utils'
import { matchdayDayTime, matchdayTitle } from '@/modules/rival/matchday-display'
import type {
  MatchdayPublic,
  MatchdayResult,
  MatchdayRosterEntry,
  TeamSide,
} from '@/modules/rival/matchday.types'
import {
  bumpGoal,
  goalsLoaded,
  initialPostMatch,
  playedOf,
  postMatchChanged,
  postMatchProblem,
  resultPayload,
  setScore,
  sideMembers,
  swapSides,
  switchSide,
  toggleRemoved,
  type PostMatchState,
} from '@/modules/rival/post-match'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { SaveResultAction } from '../../../matchday-actions'
import { useStadiumClass } from '../../../stadium/StadiumRoot'
import {
  AttendanceCard,
  BibPicker,
  DiscardResultSheet,
  FiguraPicker,
  OriginSeal,
  ScoreCard,
  SideGoals,
  TeamsCheck,
} from './PostMatchParts'

const PROBLEM_TEXT = {
  no_bib: 'Marcá quiénes jugaron con pechera: los goles van con su equipo.',
  // Con equipos guardados, un lado quedó vacío al ajustar quiénes vinieron.
  no_bib_teams: 'Quedó un equipo sin nadie. Revisá quiénes vinieron o guardá solo el marcador.',
  too_few: 'Tienen que haber jugado al menos dos.',
} as const

/** Lo que vuelve al cerrar: guardado, "cambió la lista" (con el error para La cancha) o nada. */
export type PostMatchResult = { kind: 'saved' } | { kind: 'stale'; error: string }

const STALE_MESSAGE = 'Cambió la lista del partido. Volvé a cargar el resultado.'

/**
 * Post-partido (maquetas 3B, 3C y 3D), a pantalla entera, para quien gestiona. Marcador con − y +;
 * "¿Jugaron así?" con los equipos guardados (tocar dos para cruzar) o, si no se armaron, "Tocá los
 * que jugaron con pechera"; "Ajustar quiénes vinieron"; Figura y goleadores opcionales, cerrados.
 * Con el marcador solo ya se guarda: sin pecheras marcadas ni goles, "Guardar resultado" manda eso.
 */
export function PostMatchEditor({
  match,
  starters,
  teams,
  result,
  onClose,
  saveAction,
}: {
  match: MatchdayPublic
  starters: MatchdayRosterEntry[]
  /** Equipos guardados antes del partido (`null` = no se armaron: maqueta 3D). */
  teams: Record<string, TeamSide> | null
  /** Corregir: el resultado guardado. */
  result: MatchdayResult | null
  onClose: (result: PostMatchResult | null) => void
  saveAction: SaveResultAction
}) {
  const stadium = useStadiumClass()
  // Con qué abrió: cerrar con algo distinto pregunta antes de descartarlo.
  const [initial] = useState<PostMatchState>(() => initialPostMatch(starters, teams, result))
  const [state, setState] = useState<PostMatchState>(initial)
  // Con equipos (guardados antes, o un resultado con equipos) se cruzan de a dos; sin, se tocan.
  const hadTeams = result ? result.split : teams !== null
  const [selected, setSelected] = useState<string | null>(null)
  const [adjust, setAdjust] = useState(false)
  const [extras, setExtras] = useState(
    result !== null && (Object.keys(result.goals).length > 0 || result.figuraEntryId !== null),
  )
  const [error, setError] = useState<string | null>(null)
  /** Guardar 0 a 0 sin haberlo tocado pregunta antes: es con lo que abre la pantalla. */
  const [askZero, setAskZero] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [pending, startTransition] = useTransition()

  const played = playedOf(starters, state)
  const white = sideMembers(starters, state, 'white')
  const bib = sideMembers(starters, state, 'bib')

  function update(next: PostMatchState) {
    setError(null)
    setAskZero(false)
    setState(next)
  }

  function requestClose() {
    if (postMatchChanged(state, initial)) setConfirmDiscard(true)
    else onClose(null)
  }

  function pickToSwap(entryId: string) {
    if (selected === null) return setSelected(entryId)
    if (selected === entryId) return setSelected(null)
    if (state.side[selected] === state.side[entryId]) return setSelected(entryId)
    update(swapSides(state, selected, entryId))
    setSelected(null)
  }

  function save(split: boolean) {
    if (split) {
      const problem = postMatchProblem(starters, state)
      if (problem) {
        setError(PROBLEM_TEXT[problem === 'no_bib' && hadTeams ? 'no_bib_teams' : problem])
        return
      }
    }
    if (result === null && state.whiteScore === 0 && state.bibScore === 0 && !askZero) {
      setAskZero(true)
      setError('¿Terminó 0 a 0? Si no, poné el marcador arriba.')
      return
    }
    const payload = resultPayload(starters, state, split)
    setError(null)
    startTransition(async () => {
      try {
        const res = await saveAction(match.code, payload)
        if (res.success && res.outcome === 'saved') return onClose({ kind: 'saved' })
        if (res.success || ('code' in res && res.code === 'stale')) {
          return onClose({ kind: 'stale', error: res.success ? STALE_MESSAGE : res.error })
        }
        const msg = res.error
        startTransition(() => setError(msg))
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  const verified = match.bookingState === 'verified'
  // Un lado sin nadie: o no se marcaron las pecheras, o quedó vacío al ajustar quiénes vinieron.
  const oneSide = white.length === 0 || bib.length === 0
  const hasGoals =
    Object.keys(state.goals).length > 0 || state.ownGoalsWhite > 0 || state.ownGoalsBib > 0
  // Con equipos armados, "Guardar solo el marcador" es un botón aparte (decisión del dueño,
  // 2026-12-14). Sin equipos no hace falta: guardar así ya guarda eso, salvo que se pierdan goles.
  const scoreOnly = oneSide && (hadTeams || hasGoals)
  const saveAsScore = !hadTeams && oneSide && !hasGoals
  const half = Math.ceil(played.length / 2)

  return (
    <DialogPrimitive.Root open onOpenChange={(o) => !o && requestClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content className={cn(stadium, 'rs-editor')} aria-describedby="pm-sub">
          <header className="rs-editor-head">
            <button type="button" className="rs-text-btn" onClick={requestClose}>
              <span aria-hidden="true">✕ </span>Cancelar
            </button>
            <DialogPrimitive.Title className="rs-editor-title">Resultado</DialogPrimitive.Title>
            <span className="rs-editor-spacer" aria-hidden="true" />
          </header>

          <div className="rs-editor-body">
            <p id="pm-sub" className="rs-when">
              {matchdayTitle(match)} · {matchdayDayTime(match.startsAt)}
            </p>

            <ScoreCard
              white={state.whiteScore}
              bib={state.bibScore}
              onChange={(side, d) =>
                update(
                  setScore(
                    starters,
                    state,
                    side,
                    (side === 'white' ? state.whiteScore : state.bibScore) + d,
                  ),
                )
              }
            />

            {hadTeams ? (
              <TeamsCheck white={white} bib={bib} selected={selected} onPick={pickToSwap} />
            ) : (
              <BibPicker
                played={played}
                sideOf={(id) => state.side[id] ?? 'white'}
                onToggle={(id) => update(switchSide(state, id))}
                half={half}
              />
            )}

            <button
              type="button"
              className="rs-link rs-adjust"
              aria-expanded={adjust}
              onClick={() => setAdjust((a) => !a)}
            >
              Ajustar quiénes vinieron
            </button>
            {adjust ? (
              <AttendanceCard
                starters={starters}
                removed={state.removed}
                onToggle={(id) => {
                  setSelected(null)
                  update(toggleRemoved(state, id))
                }}
              />
            ) : null}

            <button
              type="button"
              className="rs-acc"
              aria-expanded={extras}
              aria-controls="pm-extras"
              onClick={() => setExtras((x) => !x)}
            >
              <span>{extras ? '− Goleadores y Figura' : '+ Sumar goleadores o Figura'}</span>
              <span className="rs-acc-hint">Opcional</span>
            </button>
            {extras ? (
              <section id="pm-extras" className="rs-card" aria-label="Goleadores y Figura">
                <FiguraPicker
                  played={played}
                  figura={state.figuraEntryId}
                  onPick={(id) => update({ ...state, figuraEntryId: id })}
                />
                {hadTeams || (bib.length > 0 && white.length > 0) ? (
                  (['white', 'bib'] as const).map((side) => (
                    <SideGoals
                      key={side}
                      side={side}
                      members={side === 'white' ? white : bib}
                      goals={state.goals}
                      ownGoals={side === 'white' ? state.ownGoalsWhite : state.ownGoalsBib}
                      loaded={goalsLoaded(starters, state, side)}
                      score={side === 'white' ? state.whiteScore : state.bibScore}
                      onBump={(id, d) => update(bumpGoal(starters, state, side, id, d))}
                    />
                  ))
                ) : (
                  <p className="rs-hint">
                    Para cargar goles, marcá antes quiénes jugaron con pechera.
                  </p>
                )}
              </section>
            ) : null}

            <OriginSeal verified={verified} />
          </div>

          <div
            className={
              error
                ? cn('rs-dock-note rs-editor-note', scoreOnly && 'rs-editor-note--tall')
                : undefined
            }
          >
            {error ? (
              <p role="alert" className="rs-error">
                {error}
              </p>
            ) : null}
          </div>
          <div className="rs-dock rs-editor-dock rs-dock--stack">
            <button
              type="button"
              className="rs-cta"
              disabled={pending}
              aria-busy={pending}
              onClick={() => save(!saveAsScore)}
            >
              {pending
                ? 'Guardando…'
                : askZero && !scoreOnly
                  ? 'Sí, terminó 0 a 0'
                  : 'Guardar resultado'}
            </button>
            {scoreOnly ? (
              <button
                type="button"
                className="rs-ghost"
                disabled={pending}
                onClick={() => save(false)}
              >
                {askZero ? 'Sí, terminó 0 a 0' : 'Guardar solo el marcador'}
              </button>
            ) : null}
          </div>
          <DiscardResultSheet
            open={confirmDiscard}
            onOpenChange={setConfirmDiscard}
            onDiscard={() => onClose(null)}
            correcting={result !== null}
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
