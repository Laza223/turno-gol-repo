import type { ReactNode } from 'react'
import type { MatchdayRole } from '@/modules/rival/matchday.schema'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'

/** Los "Voy" y "Reclamar mi lugar" del que no tiene sesión: el ingreso de RIVAL, del servidor. */
export type MatchdayEntryGates = {
  field: ReactNode
  goalkeeper: ReactNode | null
  claim: ReactNode
}

/** La barra fija de abajo: anotarse, o mi lugar y "Me bajo". */
export function Dock({
  match,
  signedIn,
  canJoin,
  canLeave,
  full,
  gkFull,
  pending,
  entryGates,
  onJoin,
  onLeave,
}: {
  match: MatchdayPublic
  signedIn: boolean
  canJoin: boolean
  canLeave: boolean
  full: boolean
  gkFull: boolean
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
        pending={pending}
        onLeave={onLeave}
      />
    )
  }
  if (!canJoin) return null
  if (!signedIn) {
    if (!entryGates) return null
    return (
      <div className="rs-dock">
        {entryGates.field}
        {entryGates.goalkeeper}
      </div>
    )
  }
  return <JoinDock full={full} gkFull={gkFull} pending={pending} onJoin={onJoin} />
}

/** Ya estoy anotado: titular o banco, y "Me bajo". */
function MyPlaceDock({
  starter,
  goalkeeper,
  pending,
  onLeave,
}: {
  starter: boolean
  goalkeeper: boolean
  pending: boolean
  onLeave: () => void
}) {
  const role = goalkeeper ? 'Arquero' : 'Jugador'
  return (
    <div className="rs-dock">
      <div className="rs-status-in" role="status">
        {starter ? (
          <>
            <b>✓ Vas · {role}</b>
            <span>Titular</span>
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

function joinLabel(pending: boolean, full: boolean, showGk: boolean): string {
  if (pending) return 'Anotándote…'
  if (full) return 'Voy al banco'
  return showGk ? 'Voy · Jugador' : 'Voy'
}

/** Con sesión y sin anotarme: "Voy" (o "Voy al banco") y "Arquero" si queda arco. */
function JoinDock({
  full,
  gkFull,
  pending,
  onJoin,
}: {
  full: boolean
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
        {joinLabel(pending, full, showGk)}
      </button>
      {showGk ? (
        <button
          type="button"
          className="rs-ghost"
          disabled={pending}
          onClick={() => onJoin('goalkeeper')}
        >
          Arquero
        </button>
      ) : null}
    </div>
  )
}
