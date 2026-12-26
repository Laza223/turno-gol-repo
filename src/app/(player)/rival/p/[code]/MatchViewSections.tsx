import type { ReactNode } from 'react'
import { PlusIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { matchTypeLabel } from '@/modules/rival/rival-display'
import type { RivalPublicMatch, RivalRosterEntry } from '@/modules/rival/rival.types'
import type { ActionResult } from '@/shared/types/action-result'
import type { RivalFormResult } from '../../actions'
import { CanceledCard } from '../../MatchBits'
import { RIVAL_ACTION } from '../../rival-classes'
import { canSeekRival } from './organizer-rules'
import { CancelMatch, OrganizerActions } from './OrganizerActions'
import { MyStatusNote, myStatusLine, PeopleSection, type RowActionProps } from './People'
import { ShirtGrid } from './ShirtGrid'
import { VoyPanel, type VoyWelcome } from './VoyPanel'
import './partido.css'

/** El aviso de "recién armado" que sube sobre el partido. */
export function CreatedBanner({ title, line }: { title: string; line: string }) {
  return (
    <div role="status" className="pa-note rp-place gap-1">
      <p className="text-lg font-bold leading-tight text-portal-ink">{title}</p>
      <p className="rv-small">{line}</p>
    </div>
  )
}

/** Mi estado y el cupo (camisetas); cancelado, la tarjeta de cancelado. */
export function StatusCard({
  match,
  canceled,
  ended,
  open,
  signedIn,
  me,
}: {
  match: RivalPublicMatch
  canceled: boolean
  ended: boolean
  open: boolean
  signedIn: boolean
  me: RivalRosterEntry | undefined
}) {
  if (canceled) return <CanceledCard signedIn={signedIn} />
  const myLine = me && open && !match.isOrganizer ? myStatusLine(me.status) : null
  return (
    <section className="rv-panel glass-painted rv-rise">
      {/* El organizador no "va": su línea sería ruido en cada visita. */}
      {myLine && <MyStatusNote line={myLine} inside={me?.status === 'confirmed'} />}
      <ShirtGrid
        capacity={match.capacity}
        confirmed={match.confirmedCount}
        ended={ended}
        // Un equipo que busca rival todavía no sabe si se juega: el titular es "Buscan rival".
        headline={match.seeking === 'rival' ? 'Buscan rival' : undefined}
      />
    </section>
  )
}

/** Las acciones del organizador: compartir y publicar (`main`) o cancelar (`cancel`). Sin render si no corresponde. */
export function OrganizerPart({
  part,
  open,
  match,
  roster,
  shareUrl,
  shareHref,
  whatsappPrefill,
  cancelAction,
  publishAction,
  unpublishAction,
}: {
  part: 'main' | 'cancel'
  open: boolean
  match: RivalPublicMatch
  roster: RivalRosterEntry[]
  shareUrl: string
  shareHref: string
  whatsappPrefill: string | null
  cancelAction: (matchId: string) => Promise<ActionResult>
  publishAction: (prev: RivalFormResult, formData: FormData) => Promise<RivalFormResult>
  unpublishAction: (matchId: string) => Promise<ActionResult>
}) {
  if (!open || !match.isOrganizer) return null
  if (part === 'cancel') return <CancelMatch matchId={match.id} cancelAction={cancelAction} />
  return (
    <OrganizerActions
      matchId={match.id}
      shareUrl={shareUrl}
      shareHref={shareHref}
      boardLabel={match.seeking === null ? null : matchTypeLabel(match)}
      whatsappPrefill={whatsappPrefill}
      canSeekRival={canSeekRival(match, roster)}
      publishAction={publishAction}
      unpublishAction={unpublishAction}
    />
  )
}

/** "Voy" pegado al cupo ("Faltan 3" → "Voy"), no detrás del plantel. */
export function JoinBlock({
  canJoin,
  signedIn,
  full,
  voyGate,
  code,
  welcome,
  autoJoin,
  openWelcome,
  intentParam,
  joinAction,
  acceptAndJoinAction,
}: {
  canJoin: boolean
  signedIn: boolean
  full: boolean
  voyGate?: ReactNode | ((full: boolean) => ReactNode)
  code: string
  welcome: VoyWelcome | null
  autoJoin: boolean
  openWelcome: boolean
  intentParam: string
  joinAction: (code: string) => Promise<RivalFormResult>
  acceptAndJoinAction: (prev: RivalFormResult, formData: FormData) => Promise<RivalFormResult>
}) {
  if (!canJoin) return null
  return (
    <>
      {full && (signedIn || voyGate) && (
        <p className="rv-small">
          El partido está completo. Si te sumás, quedás en el banco y entrás si alguien se baja.
        </p>
      )}
      {signedIn && (
        <VoyPanel
          code={code}
          welcome={welcome}
          autoJoin={autoJoin}
          openWelcome={openWelcome}
          full={full}
          intentParam={intentParam}
          joinAction={joinAction}
          acceptAndJoinAction={acceptAndJoinAction}
        />
      )}
      {!signedIn && (typeof voyGate === 'function' ? voyGate(full) : voyGate)}
    </>
  )
}

/**
 * El plantel: el organizador ve pedidos y banco; el resto, solo quiénes van (y solo con sesión).
 * El orden del organizador es siempre el mismo: primero los pedidos (lo que espera una respuesta),
 * después `afterRequests` (compartir y publicar) y recién ahí quiénes van y el banco.
 */
export function PeopleBlock({
  signedIn,
  isOrganizer,
  requested,
  confirmed,
  bench,
  rowActions,
  afterRequests,
}: {
  signedIn: boolean
  isOrganizer: boolean
  requested: RivalRosterEntry[]
  confirmed: RivalRosterEntry[]
  bench: RivalRosterEntry[]
  rowActions: RowActionProps | undefined
  afterRequests?: ReactNode
}) {
  if (!signedIn) return null
  if (!isOrganizer) {
    return <PeopleSection title="Quiénes van" entries={confirmed} detail={false} />
  }
  return (
    <>
      <PeopleSection title="Pedidos" entries={requested} detail actions={rowActions} />
      {afterRequests}
      <PeopleSection title="Quiénes van" entries={confirmed} detail actions={rowActions} />
      <PeopleSection title="El banco" entries={bench} detail actions={rowActions} />
    </>
  )
}

/** Con el partido terminado: repetirlo (organizador) o volver a partidos abiertos (invitado). */
export function EndedLinks({
  ended,
  signedIn,
  isOrganizer,
  matchId,
  repeatDay,
}: {
  ended: boolean
  signedIn: boolean
  isOrganizer: boolean
  matchId: string
  repeatDay: string
}) {
  if (!ended) return null
  return (
    <>
      {signedIn && isOrganizer && (
        <Link href={`/rival/nuevo?desde=${matchId}`} className={RIVAL_ACTION}>
          <PlusIcon className="size-4" aria-hidden />
          Armar el del {repeatDay} que viene
        </Link>
      )}
      {!isOrganizer && (
        <Link href="/rival" className={RIVAL_ACTION}>
          Ver partidos abiertos
        </Link>
      )}
    </>
  )
}
