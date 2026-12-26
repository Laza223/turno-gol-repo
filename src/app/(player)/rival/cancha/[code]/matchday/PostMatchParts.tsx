'use client'

import { useRef } from 'react'
import { cn } from '@/lib/utils'
import { TEAM_LABEL } from '@/modules/rival/matchday-display'
import { MAX_SCORE } from '@/modules/rival/matchday.schema'
import type { MatchdayRosterEntry, TeamSide } from '@/modules/rival/matchday.types'
import { StadiumSheet } from '../../../stadium/StadiumSheet'

// Las piezas del editor del post-partido (maquetas 3B, 3C y 3D). Sin estado propio: todo vive en
// `PostMatchEditor`.

/** Un contador con − y +, de 44 px por botón. */
function Stepper({
  value,
  label,
  canAdd,
  onChange,
  big = false,
}: {
  value: number
  /** De quién es el número: "Sin pechera", "Nico", "Gol en contra de sin pechera". */
  label: string
  canAdd: boolean
  onChange: (delta: 1 | -1) => void
  big?: boolean
}) {
  return (
    <div className={cn('rs-stepper', big && 'rs-stepper--big')} role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Restar uno: ${label}`}
        disabled={value <= 0}
        onClick={() => onChange(-1)}
      >
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button
        type="button"
        aria-label={`Sumar uno: ${label}`}
        disabled={!canAdd || value >= MAX_SCORE}
        onClick={() => onChange(1)}
      >
        +
      </button>
    </div>
  )
}

/** "Marcador final": sin pechera y con pechera, con − y +. */
export function ScoreCard({
  white,
  bib,
  onChange,
}: {
  white: number
  bib: number
  onChange: (side: TeamSide, delta: 1 | -1) => void
}) {
  return (
    <section className="rs-card" aria-labelledby="pm-score">
      <h2 id="pm-score">Marcador final</h2>
      <div className="rs-score">
        {(['white', 'bib'] as const).map((side) => (
          <div key={side} className="rs-score-side">
            <small>
              <i className={cn('rs-ring', side === 'white' ? 'rs-ring--white' : 'rs-ring--bib')} />
              {TEAM_LABEL[side]}
            </small>
            <Stepper
              big
              value={side === 'white' ? white : bib}
              label={TEAM_LABEL[side]}
              canAdd
              onChange={(d) => onChange(side, d)}
            />
          </div>
        ))}
      </div>
    </section>
  )
}

/** "¿Jugaron así?" con equipos: las dos columnas; se cruza tocando uno de cada lado (3B). */
export function TeamsCheck({
  white,
  bib,
  selected,
  onPick,
}: {
  white: MatchdayRosterEntry[]
  bib: MatchdayRosterEntry[]
  selected: string | null
  onPick: (entryId: string) => void
}) {
  const selectedName = [...white, ...bib].find((e) => e.entryId === selected)?.displayName
  return (
    <section className="rs-card" aria-labelledby="pm-teams">
      <h2 id="pm-teams">¿Jugaron así?</h2>
      <div className="rs-team-lists rs-team-lists--flat">
        {(['white', 'bib'] as const).map((side) => (
          <div key={side}>
            <small className="rs-label" aria-hidden="true">
              {TEAM_LABEL[side]}
            </small>
            <ul aria-label={TEAM_LABEL[side]}>
              {(side === 'white' ? white : bib).map((e) => (
                <li key={e.entryId}>
                  <button
                    type="button"
                    className={cn('rs-team-row', selected === e.entryId && 'rs-pick--on')}
                    aria-pressed={selected === e.entryId}
                    onClick={() => onPick(e.entryId)}
                  >
                    <b>
                      <i
                        aria-hidden="true"
                        className={cn(
                          'rs-ring',
                          side === 'white' ? 'rs-ring--white' : 'rs-ring--bib',
                        )}
                      />
                      {e.displayName}
                    </b>
                    {e.role === 'goalkeeper' ? <span>Arq</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="rs-guide" aria-live="polite">
        {selectedName
          ? `Ahora tocá con quién cambiás a ${selectedName}.`
          : 'Si cambiaron en la cancha, tocá dos para cruzarlos.'}
      </p>
    </section>
  )
}

/** Sin equipos armados (3D): todos arrancan sin pechera; se tocan los que jugaron con pechera. */
export function BibPicker({
  played,
  sideOf,
  onToggle,
  half,
}: {
  played: MatchdayRosterEntry[]
  sideOf: (entryId: string) => TeamSide
  onToggle: (entryId: string) => void
  /** La mitad de los que jugaron: "3 de 5". */
  half: number
}) {
  const bib = played.filter((e) => sideOf(e.entryId) === 'bib').length
  return (
    <section className="rs-card" aria-labelledby="pm-bib">
      <h2 id="pm-bib">
        Tocá los que jugaron con pechera · {bib} de {half}
      </h2>
      <p className="rs-hint">Si no te acordás, dejalo así y se guarda solo el marcador.</p>
      <div className="rs-tapgrid">
        {played.map((e) => {
          const on = sideOf(e.entryId) === 'bib'
          return (
            <button
              key={e.entryId}
              type="button"
              className={cn('rs-tap', on && 'rs-tap--bib')}
              aria-pressed={on}
              onClick={() => onToggle(e.entryId)}
            >
              <i
                aria-hidden="true"
                className={cn('rs-ring', on ? 'rs-ring--bib' : 'rs-ring--white')}
              />
              {e.displayName}
            </button>
          )
        })}
      </div>
    </section>
  )
}

/** "Ajustar quiénes vinieron": marcados los que jugaron; desmarcar borra su lugar al guardar. */
export function AttendanceCard({
  starters,
  removed,
  onToggle,
}: {
  starters: MatchdayRosterEntry[]
  removed: string[]
  onToggle: (entryId: string) => void
}) {
  return (
    <section className="rs-card" aria-labelledby="pm-came">
      <h2 id="pm-came">¿Quiénes vinieron?</h2>
      <p className="rs-hint">Tocá a quien no vino. Sale del partido y no queda registro.</p>
      <div className="rs-tapgrid">
        {starters.map((e) => {
          const came = !removed.includes(e.entryId)
          return (
            <button
              key={e.entryId}
              type="button"
              className={cn('rs-tap', came && 'rs-tap--came')}
              aria-pressed={came}
              onClick={() => onToggle(e.entryId)}
            >
              <span aria-hidden="true" className="rs-tap-check">
                {came ? '✓' : ''}
              </span>
              {e.displayName}
            </button>
          )
        })}
      </div>
    </section>
  )
}

/** Goles de un lado (3C): uno por jugador más "Gol en contra". Si pasan el marcador, lo suben. */
export function SideGoals({
  side,
  members,
  goals,
  ownGoals,
  loaded,
  score,
  onBump,
}: {
  side: TeamSide
  members: MatchdayRosterEntry[]
  goals: Record<string, number>
  ownGoals: number
  loaded: number
  score: number
  onBump: (entryId: string | null, delta: 1 | -1) => void
}) {
  const canAdd = loaded < score || score < MAX_SCORE
  const full = loaded === score && score > 0
  return (
    <div className="rs-goals">
      <p className={cn('rs-gcount', full && 'rs-gcount--ok')}>
        {TEAM_LABEL[side]}
        {score > 0 ? ` · ${loaded} de ${score} ${full ? '✓' : 'cargados'}` : null}
      </p>
      <ul>
        {members.map((e) => (
          <li key={e.entryId} className="rs-goal-row">
            <span>{e.displayName}</span>
            <Stepper
              value={goals[e.entryId] ?? 0}
              label={`Goles de ${e.displayName}`}
              canAdd={canAdd}
              onChange={(d) => onBump(e.entryId, d)}
            />
          </li>
        ))}
        <li className="rs-goal-row">
          <span>Gol en contra</span>
          <Stepper
            value={ownGoals}
            label={`Gol en contra que suma a ${TEAM_LABEL[side].toLowerCase()}`}
            canAdd={canAdd}
            onChange={(d) => onBump(null, d)}
          />
        </li>
      </ul>
    </div>
  )
}

/** La Figura (3C): una sola, un toque, en dorado. Tocar la elegida la saca. */
export function FiguraPicker({
  played,
  figura,
  onPick,
}: {
  played: MatchdayRosterEntry[]
  figura: string | null
  onPick: (entryId: string | null) => void
}) {
  return (
    <div className="rs-goals">
      <p className="rs-gcount" id="pm-figura">
        <span aria-hidden="true">★ </span>Figura · opcional
      </p>
      <div className="rs-figs" role="group" aria-labelledby="pm-figura">
        {played.map((e) => {
          const on = figura === e.entryId
          return (
            <button
              key={e.entryId}
              type="button"
              className={cn('rs-fig', on && 'rs-fig--on')}
              aria-pressed={on}
              onClick={() => onPick(on ? null : e.entryId)}
            >
              {on ? <span aria-hidden="true">★ </span> : null}
              {e.displayName}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** El sello de origen: "Cargado por el equipo" con turno; "Sin cancha verificada" sin turno. */
export function OriginSeal({ verified }: { verified: boolean }) {
  return (
    <p className={cn('rs-seal', !verified && 'rs-seal--unverified')}>
      <i aria-hidden="true" />
      {verified ? 'Cargado por el equipo' : 'Sin cancha verificada'}
    </p>
  )
}

/** "¿Descartar los cambios?" al cerrar con algo sin guardar. El foco arranca en "Volver". */
export function DiscardResultSheet({
  open,
  onOpenChange,
  onDiscard,
  correcting,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDiscard: () => void
  correcting: boolean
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
        correcting ? 'Queda el resultado que ya estaba guardado.' : 'El resultado no se guarda.'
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
