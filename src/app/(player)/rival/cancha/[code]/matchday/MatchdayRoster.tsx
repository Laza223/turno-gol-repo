import { cn } from '@/lib/utils'
import { entrySubLabel, initialOf, pitchSubLabel } from '@/modules/rival/matchday-display'
import { assignPitch } from '@/modules/rival/matchday-pitch'
import type { MatchdayRosterEntry } from '@/modules/rival/matchday.types'

import { DotsButton } from '../../../safety/PersonSheets'
import { isAnon, type PitchEntry } from './anon-starters'

/** Qué abre tocar a alguien: su menú. `null` = no hay nada que hacer (soy yo, o es mi invitado). */
export type OptionsFor = (entry: MatchdayRosterEntry) => (() => void) | null

function Chip({ entry }: { entry: PitchEntry | null }) {
  if (!entry) {
    return (
      <span className="rs-chip rs-chip--empty" aria-hidden="true">
        +
      </span>
    )
  }
  const gk = entry.role === 'goalkeeper' ? <span className="rs-gk">ARQ</span> : null
  if (isAnon(entry)) {
    return (
      <span className="rs-chip rs-chip--anon" aria-hidden="true">
        {gk}
      </span>
    )
  }
  return (
    <span
      className={cn(
        'rs-chip',
        entry.isMe && 'rs-chip--me',
        entry.origin === 'guest' && 'rs-chip--guest',
      )}
      aria-hidden="true"
    >
      {entry.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- foto de R2 ya recortada, como en v1
        <img src={entry.avatarUrl} alt="" />
      ) : (
        initialOf(entry.displayName)
      )}
      {gk}
    </span>
  )
}

/** Lo que dice un lector de pantalla por cada lugar del dibujo. */
function slotLabel(entry: PitchEntry | null): string {
  if (!entry) return 'Lugar libre'
  const role = entry.role === 'goalkeeper' ? 'arquero' : 'jugador'
  if (isAnon(entry)) return `Lugar ocupado por un ${role}`
  const sub = entrySubLabel(entry)
  return `${entry.displayName}, ${role}${sub ? `, ${sub}` : ''}`
}

/**
 * La cancha dibujada (maqueta 1): los arcos arriba y abajo y el resto en filas. Sin sesión, fichas
 * anónimas. Los reflectores se prenden con el cupo completo; animan solo si lo completó mi toque.
 */
export function Pitch({
  starters,
  maxStarters,
  rotating = false,
  lightsOn,
  animate,
  optionsFor,
}: {
  starters: PitchEntry[]
  maxStarters: number
  /** Rotan el arco: el dibujo no separa los arcos. */
  rotating?: boolean
  lightsOn: boolean
  animate: boolean
  optionsFor?: OptionsFor
}) {
  const slots = assignPitch(starters, maxStarters, rotating)
  return (
    <div
      className={cn('rs-pitch', maxStarters > 14 && 'rs-pitch--dense')}
      data-lights={lightsOn ? 'on' : 'off'}
      data-animate={animate ? 'true' : 'false'}
    >
      <div className="rs-pitch-mid" aria-hidden="true" />
      <div className="rs-pitch-circle" aria-hidden="true" />
      <div className="rs-pitch-box rs-pitch-box--top" aria-hidden="true" />
      <div className="rs-pitch-box rs-pitch-box--bottom" aria-hidden="true" />
      <ul aria-label="Lugares en la cancha">
        {slots.map(({ slot, entry }) => {
          const sub = entry && !isAnon(entry) ? pitchSubLabel(entry) : null
          const open = entry && !isAnon(entry) ? (optionsFor?.(entry) ?? null) : null
          const body = (
            <>
              <Chip entry={entry} />
              {entry === null ? (
                <div className="rs-player-sub" aria-hidden="true">
                  Libre
                </div>
              ) : isAnon(entry) ? (
                <div className="rs-player-anon" aria-hidden="true" />
              ) : (
                <div aria-hidden="true">
                  <div className="rs-player-name">{entry.displayName}</div>
                  {sub ? <div className="rs-player-sub">{sub}</div> : null}
                </div>
              )}
            </>
          )
          return (
            <li
              key={`${slot.kind}-${slot.x}-${slot.y}`}
              className="rs-player"
              style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
              aria-label={open ? undefined : slotLabel(entry)}
            >
              {open ? (
                <button
                  type="button"
                  className="rs-pick"
                  aria-label={`Opciones de ${slotLabel(entry)}`}
                  onClick={open}
                >
                  {body}
                </button>
              ) : (
                body
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function teamName(team: 'white' | 'bib' | null): string | null {
  if (team === 'white') return 'Sin pechera'
  return team === 'bib' ? 'Con pechera' : null
}

/** La vista Lista (F8 a F11 abren acá): los titulares en filas. */
export function StartersList({
  starters,
  anonCount,
  missing,
  teamOf,
  optionsFor,
}: {
  optionsFor?: OptionsFor
  /** Con equipos guardados: el equipo de cada titular. */
  teamOf?: (entryId: string) => 'white' | 'bib' | null
  starters: MatchdayRosterEntry[]
  /** Sin sesión: cuántos hay, sin nombres. */
  anonCount: number | null
  missing: number
}) {
  return (
    <section className="rs-card" aria-labelledby="rs-starters-title">
      <h2 id="rs-starters-title">En cancha</h2>
      {anonCount !== null ? (
        <p className="rs-row">
          {anonCount === 1 ? '1 anotado' : `${anonCount} anotados`}
          <span>Los nombres se ven al entrar</span>
        </p>
      ) : (
        <ul>
          {starters.map((e) => {
            const open = optionsFor?.(e) ?? null
            return (
              <li key={e.entryId} className="rs-row">
                <b className="font-medium">{e.displayName}</b>
                <span className="ml-auto">
                  {[
                    e.role === 'goalkeeper' ? 'Arquero' : null,
                    teamName(teamOf?.(e.entryId) ?? null),
                    entrySubLabel(e),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {open ? <DotsButton name={e.displayName} onClick={open} /> : null}
              </li>
            )
          })}
        </ul>
      )}
      {missing > 0 ? (
        <p className="rs-note">{missing === 1 ? 'Falta 1' : `Faltan ${missing}`}</p>
      ) : null}
    </section>
  )
}

/** El banco en orden de llegada: el primero sube solo si alguien se baja. */
export function BenchCard({
  bench,
  anonCount,
  optionsFor,
}: {
  bench: MatchdayRosterEntry[]
  anonCount: number | null
  optionsFor?: OptionsFor
}) {
  if (anonCount === 0 || (anonCount === null && bench.length === 0)) return null
  return (
    <section className="rs-card rs-card--bench" aria-labelledby="rs-bench-title">
      <h2 id="rs-bench-title">El banco · orden de llegada</h2>
      {anonCount !== null ? (
        <p className="rs-row">{anonCount === 1 ? '1 en el banco' : `${anonCount} en el banco`}</p>
      ) : (
        <ol>
          {bench.map((e) => {
            const open = optionsFor?.(e) ?? null
            return (
              <li key={e.entryId} className="rs-row">
                <b className="font-medium">
                  {e.benchPosition}. {e.displayName}
                </b>
                <span className="ml-auto">
                  {[e.role === 'goalkeeper' ? 'Arquero' : 'Jugador', entrySubLabel(e)]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {open ? <DotsButton name={e.displayName} onClick={open} /> : null}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

/**
 * Los invitados sobre los que puedo hacer algo: los que anoté yo o, si gestiono el partido, todos.
 * Sin reclamar se pueden sacar; reclamados, volver a invitado (por si alguien eligió mal).
 */
export function GuestsCard({
  guests,
  onRemove,
  onRevert,
}: {
  guests: MatchdayRosterEntry[]
  onRemove: (entry: MatchdayRosterEntry) => void
  onRevert: (entry: MatchdayRosterEntry) => void
}) {
  if (guests.length === 0) return null
  return (
    <section className="rs-card" aria-labelledby="rs-guests-title">
      <h2 id="rs-guests-title">Invitados</h2>
      <ul>
        {guests.map((e) => (
          <li key={e.entryId} className="rs-row rs-row--action">
            <div className="min-w-0">
              <b className="block truncate font-medium">{e.displayName}</b>
              <span>
                {[
                  e.claimed ? 'Entró con su cuenta' : entrySubLabel(e),
                  e.status === 'bench' ? 'En el banco' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
            {e.canRevert ? (
              <button type="button" className="rs-ghost" onClick={() => onRevert(e)}>
                Volver a invitado
              </button>
            ) : e.canRemove ? (
              <button
                type="button"
                className="rs-ghost rs-ghost--danger"
                onClick={() => onRemove(e)}
              >
                Sacar
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
