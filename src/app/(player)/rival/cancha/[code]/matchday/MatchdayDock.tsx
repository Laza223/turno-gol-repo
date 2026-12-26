import type { ReactNode } from 'react'
import type { MatchdayRole } from '@/modules/rival/matchday.schema'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'

/** Los "Voy" y "Ya estoy en la lista" del que no tiene sesión: el ingreso de RIVAL, del servidor. */
export type MatchdayEntryGates = {
  field: ReactNode
  goalkeeper: ReactNode | null
  claim: ReactNode
  /** Ya se jugó: el resultado se ve con cuenta. */
  result: ReactNode
}

/** La barra fija de abajo: anotarse, o mi lugar y "Me bajo". */
export function Dock({
  match,
  signedIn,
  canJoin,
  canLeave,
  full,
  gkFull,
  askFirst = false,
  played = false,
  lost = false,
  pending,
  entryGates,
  myTeam = null,
  onJoin,
  onLeave,
}: {
  /** Con equipos guardados, mi equipo ("Titular · Con pechera"). */
  myTeam?: 'white' | 'bib' | null
  match: MatchdayPublic
  signedIn: boolean
  canJoin: boolean
  canLeave: boolean
  full: boolean
  gkFull: boolean
  /** Hay lugares sin reclamar: "Voy" pregunta primero, así que todavía no promete el banco. */
  askFirst?: boolean
  /** Pasó la hora y no se canceló. */
  played?: boolean
  /** El complejo canceló el turno: no hay partido al que ir. */
  lost?: boolean
  pending: boolean
  entryGates: MatchdayEntryGates | null
  onJoin: (role: MatchdayRole) => void
  onLeave: () => void
}) {
  if (match.myStatus && canLeave) {
    return (
      <MyPlaceDock
        starter={match.myStatus === 'starter'}
        goalkeeper={match.myRole === 'goalkeeper'}
        team={myTeam}
        lost={lost}
        pending={pending}
        onLeave={onLeave}
      />
    )
  }
  if (!signedIn && played && entryGates) return <div className="rs-dock">{entryGates.result}</div>
  if (!canJoin) return null
  if (!signedIn) {
    if (!entryGates) return null
    return (
      <div className="rs-dock">
        {/* Con la cancha llena, casi siempre es la lista pegada: quien está en ella ya tiene lugar. */}
        {full ? entryGates.claim : null}
        {entryGates.field}
        {entryGates.goalkeeper}
      </div>
    )
  }
  return (
    <JoinDock
      full={full}
      toBench={full && !askFirst}
      gkFull={gkFull}
      pending={pending}
      onJoin={onJoin}
    />
  )
}

/** Ya estoy anotado: titular o banco, y "Me bajo". */
function MyPlaceDock({
  starter,
  goalkeeper,
  team,
  lost,
  pending,
  onLeave,
}: {
  starter: boolean
  goalkeeper: boolean
  team: 'white' | 'bib' | null
  lost: boolean
  pending: boolean
  onLeave: () => void
}) {
  const role = goalkeeper ? 'Arquero' : 'Jugador'
  return (
    <div className="rs-dock">
      <div className="rs-status-in" role="status">
        {lost ? (
          <>
            <b className="text-(--rs-bench)">Turno cancelado</b>
            <span>Estabas anotado</span>
          </>
        ) : starter ? (
          <>
            <b>✓ Vas · {role}</b>
            <span>
              Titular
              {team ? ` · ${team === 'bib' ? 'Con pechera' : 'Sin pechera'}` : null}
            </span>
          </>
        ) : (
          <>
            <b className="text-(--rs-bench)">Estás en el banco · {role}</b>
            <span>Si alguien se baja, subís solo</span>
          </>
        )}
      </div>
      <button
        type="button"
        className="rs-ghost rs-ghost--danger"
        disabled={pending}
        aria-busy={pending}
        onClick={onLeave}
      >
        {pending ? 'Bajando…' : 'Me bajo'}
      </button>
    </div>
  )
}

function joinLabel(pending: boolean, toBench: boolean, showGk: boolean): string {
  if (pending) return 'Anotándote…'
  if (toBench) return 'Voy al banco'
  return showGk ? 'Voy · Jugador' : 'Voy'
}

/** Con sesión y sin anotarme: "Voy" (o "Voy al banco") y "Voy al arco" si queda arco. */
function JoinDock({
  full,
  toBench,
  gkFull,
  pending,
  onJoin,
}: {
  full: boolean
  toBench: boolean
  gkFull: boolean
  pending: boolean
  onJoin: (role: MatchdayRole) => void
}) {
  const showGk = !full && !gkFull
  return (
    <div className="rs-dock">
      <button
        type="button"
        className="rs-cta rs-grow"
        disabled={pending}
        aria-busy={pending}
        onClick={() => onJoin('field')}
      >
        {joinLabel(pending, toBench, showGk)}
      </button>
      {showGk ? (
        <button
          type="button"
          className="rs-ghost"
          disabled={pending}
          onClick={() => onJoin('goalkeeper')}
        >
          Voy al arco
        </button>
      ) : null}
    </div>
  )
}
