import { cn } from '@/lib/utils'
import {
  entrySubLabel,
  initialOf,
  pitchSubLabel,
  TEAM_LABEL,
} from '@/modules/rival/matchday-display'
import { assignTeamHalf, teamCapacity } from '@/modules/rival/matchday-pitch'
import type { MatchdayRosterEntry, TeamSide } from '@/modules/rival/matchday.types'

/** Para el editor: qué ficha está marcada y qué pasa al tocar una ficha o un lugar libre. */
type Picking = {
  selected: string | null
  onPick: (side: TeamSide, entry: MatchdayRosterEntry | null) => void
}

function TeamChip({ entry, side }: { entry: MatchdayRosterEntry | null; side: TeamSide }) {
  if (!entry) {
    return (
      <span className="rs-chip rs-chip--empty" aria-hidden="true">
        +
      </span>
    )
  }
  return (
    <span
      className={cn(
        'rs-chip',
        side === 'white' ? 'rs-chip--white' : 'rs-chip--bib',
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
      {entry.role === 'goalkeeper' ? <span className="rs-gk">ARQ</span> : null}
    </span>
  )
}

function label(entry: MatchdayRosterEntry | null, side: TeamSide): string {
  if (!entry) return `Lugar libre, ${TEAM_LABEL[side].toLowerCase()}`
  const sub = entrySubLabel(entry)
  return [
    entry.displayName,
    entry.role === 'goalkeeper' ? 'arquero' : null,
    TEAM_LABEL[side].toLowerCase(),
    sub,
  ]
    .filter(Boolean)
    .join(', ')
}

/**
 * La cancha con los dos equipos (maquetas 2E, 2F y 2H): sin pechera arriba, con pechera abajo,
 * cada uno con su anillo. En La cancha es un dibujo; en el editor, cada ficha es un botón.
 * Nunca muestra números ni barras de fuerza.
 */
export function TeamPitch({
  white,
  bib,
  maxStarters,
  rotating = false,
  lightsOn = false,
  showCounts = false,
  picking,
  optionsFor,
}: {
  /** En La cancha: tocar una ficha abre su menú. En el editor manda `picking`. */
  optionsFor?: (entry: MatchdayRosterEntry) => (() => void) | null
  white: MatchdayRosterEntry[]
  bib: MatchdayRosterEntry[]
  maxStarters: number
  /** Rotan el arco: el dibujo no separa los arcos. */
  rotating?: boolean
  lightsOn?: boolean
  /** "Sin pechera · 5" en el editor; en La cancha, solo el nombre del equipo. */
  showCounts?: boolean
  picking?: Picking
}) {
  const halves = (['white', 'bib'] as const).map((side) => {
    const members = side === 'white' ? white : bib
    return {
      side,
      count: members.length,
      slots: assignTeamHalf(side, members, teamCapacity(maxStarters, side), rotating),
    }
  })
  return (
    <div
      className={cn('rs-pitch rs-pitch--teams', maxStarters > 14 && 'rs-pitch--dense')}
      data-lights={lightsOn ? 'on' : 'off'}
    >
      <div className="rs-pitch-mid" aria-hidden="true" />
      <div className="rs-pitch-circle" aria-hidden="true" />
      <div className="rs-pitch-box rs-pitch-box--top" aria-hidden="true" />
      <div className="rs-pitch-box rs-pitch-box--bottom" aria-hidden="true" />
      {halves.map(({ side, count, slots }) => (
        <section
          key={side}
          aria-label={showCounts ? `${TEAM_LABEL[side]}, ${count}` : TEAM_LABEL[side]}
        >
          <p
            className={cn('rs-team-label', side === 'bib' && 'rs-team-label--bottom')}
            aria-hidden="true"
          >
            <i className={cn('rs-ring', side === 'white' ? 'rs-ring--white' : 'rs-ring--bib')} />
            {TEAM_LABEL[side]}
            {showCounts ? ` · ${count}` : null}
          </p>
          <ul>
            {slots.map(({ slot, entry }) => {
              const sub = entry ? pitchSubLabel(entry) : null
              // En el editor el botón toma el nombre de lo que se ve (axe pide que el texto visible
              // esté en el nombre): el apodo y "Libre" a la vista, el puesto y el equipo solo para
              // lectores de pantalla. La inicial y "ARQ" de la ficha quedan ocultas.
              const extra = `${entry?.role === 'goalkeeper' ? ', arquero' : ''}, ${TEAM_LABEL[side].toLowerCase()}`
              const body = (
                <>
                  <TeamChip entry={entry} side={side} />
                  {entry ? (
                    <div aria-hidden={picking ? undefined : true}>
                      <div className="rs-player-name">
                        {entry.displayName}
                        {picking ? <span className="sr-only">{extra}</span> : null}
                      </div>
                      {sub ? <div className="rs-player-sub">{sub}</div> : null}
                    </div>
                  ) : (
                    <div className="rs-player-sub" aria-hidden={picking ? undefined : true}>
                      Libre
                      {picking ? <span className="sr-only">{extra}</span> : null}
                    </div>
                  )}
                </>
              )
              const key = `${side}-${slot.kind}-${slot.x}-${slot.y}`
              const style = { left: `${slot.x}%`, top: `${slot.y}%` }
              if (!picking) {
                const open = entry ? (optionsFor?.(entry) ?? null) : null
                return (
                  <li
                    key={key}
                    className="rs-player"
                    style={style}
                    aria-label={open ? undefined : label(entry, side)}
                  >
                    {open ? (
                      <button
                        type="button"
                        className="rs-pick"
                        aria-label={`Opciones de ${label(entry, side)}`}
                        onClick={open}
                      >
                        {body}
                      </button>
                    ) : (
                      body
                    )}
                  </li>
                )
              }
              const selected = entry !== null && picking.selected === entry.entryId
              return (
                <li key={key} className="rs-player" style={style}>
                  <button
                    type="button"
                    className={cn('rs-pick', selected && 'rs-pick--on')}
                    aria-pressed={entry ? selected : undefined}
                    onClick={() => picking.onPick(side, entry)}
                  >
                    {body}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
