import type { ReactNode } from 'react'
import { weekdayOf } from '@/modules/rival/rival-display'
import { artDateOf } from '@/shared/time/art-date'
import type { RivalReportReason } from '@/modules/rival/rival.schema'
import type { RivalPublicMatch, RivalRosterEntry } from '@/modules/rival/rival.types'
import type { ActionResult } from '@/shared/types/action-result'
import type { RivalFormResult } from '../../actions'
import { MatchHeader } from '../../MatchBits'
import { RivalScreen } from '../../RivalScreen'
import { DropIntentParam } from './DropIntentParam'
import { LeaveMatch } from './LeaveMatch'
import { deriveMatchView } from './match-view-state'
import {
  CreatedBanner,
  EndedLinks,
  JoinBlock,
  OrganizerPart,
  PeopleBlock,
  StatusCard,
} from './MatchViewSections'
import type { RowActionProps } from './People'
import { ReportEntry } from './ReportButton'
import type { VoyWelcome } from './VoyPanel'

type Props = {
  /** Código del link (`/rival/p/[code]`): "Voy" suma por él. */
  code: string
  match: RivalPublicMatch
  /** `true` si hay un jugador con sesión mirando. */
  signedIn: boolean
  /** Lo que `getRoster` deja ver a este jugador (vacío sin sesión). */
  roster: RivalRosterEntry[]
  shareUrl: string
  /** Recién creado (`?creado=`): suma el aviso del organizador arriba. El orden de la vista no cambia. */
  justCreated: boolean
  now: Date
  /** `wa.me/?text=…` de "Avisar al grupo", armado en el servidor. */
  shareHref: string
  /** Lo que le falta a la bienvenida del jugador con sesión; `null` si no le falta nada. */
  welcome: VoyWelcome | null
  /** Vuelta del login con intento válido y nada pendiente: "Voy" se envía solo. */
  autoJoin: boolean
  /** Vuelta del login con intento válido y algo pendiente: la tarjeta sale abierta. */
  openWelcome: boolean
  intentParam: string
  /** El "Voy" sin sesión (la variante RIVAL del login); lo arma la page. Con función recibe si el partido está lleno. */
  voyGate?: ReactNode | ((full: boolean) => ReactNode)
  /** Prefill del WhatsApp del form de publicar (de `players.phone`). */
  whatsappPrefill: string | null
  cancelAction: (matchId: string) => Promise<ActionResult>
  publishAction: (prev: RivalFormResult, formData: FormData) => Promise<RivalFormResult>
  unpublishAction: (matchId: string) => Promise<ActionResult>
  decideAction: (participantId: string, decision: 'accept' | 'decline') => Promise<ActionResult>
  removeAction: (participantId: string) => Promise<ActionResult>
  reportMatchAction: (matchId: string, reason: RivalReportReason) => Promise<ActionResult>
  reportPlayerAction: (
    matchId: string,
    reportedPlayerId: string,
    reason: RivalReportReason,
  ) => Promise<ActionResult>
  joinAction: (code: string) => Promise<RivalFormResult>
  acceptAndJoinAction: (prev: RivalFormResult, formData: FormData) => Promise<RivalFormResult>
  leaveAction: (matchId: string) => Promise<ActionResult>
}

/**
 * La vista del partido por link (`/rival/p/[code]`), según quién mira (spec §5.2, §5.3, §6):
 * sin sesión no hay personas; con sesión, nombre corto y foto de los confirmados; el organizador
 * ve además el banco, los pedidos y la ficha. Un solo verde por vista, y es el paso que sigue: "Voy"
 * para el invitado, "Avisar al grupo" para el organizador. El orden del organizador es fijo: cupo,
 * pedidos, compartir y publicar, quiénes van, banco y, al final, cancelar. La denuncia es una sola
 * entrada al pie.
 */
export function MatchView({
  code,
  match,
  signedIn,
  roster,
  shareUrl,
  justCreated,
  now,
  shareHref,
  welcome,
  autoJoin,
  openWelcome,
  intentParam,
  voyGate,
  cancelAction,
  joinAction,
  acceptAndJoinAction,
  leaveAction,
  whatsappPrefill,
  publishAction,
  unpublishAction,
  decideAction,
  removeAction,
  reportMatchAction,
  reportPlayerAction,
}: Props) {
  const {
    canceled,
    ended,
    open,
    me,
    confirmed,
    bench,
    requested,
    canJoin,
    canLeave,
    full,
    showCreated,
    created,
  } = deriveMatchView({ match, roster, now, justCreated })
  // En las filas solo decide el organizador (aceptar, rechazar, sacar), y solo con el partido abierto.
  const rowActions: RowActionProps | undefined =
    match.isOrganizer && open ? { match, roster, decideAction, removeAction } : undefined
  // A quién puede denunciar quien mira: las personas que esta vista le muestra, menos él mismo.
  const shown = match.isOrganizer ? [...requested, ...confirmed, ...bench] : confirmed
  const reportable = shown
    .filter((r) => !r.isMe)
    .map((r) => ({ playerId: r.playerId, name: r.shortName }))
  const repeatDay = weekdayOf(artDateOf(match.startsAt))
  const organizerPart = (part: 'main' | 'cancel') => (
    <OrganizerPart
      part={part}
      open={open}
      match={match}
      roster={roster}
      shareUrl={shareUrl}
      shareHref={shareHref}
      whatsappPrefill={whatsappPrefill}
      cancelAction={cancelAction}
      publishAction={publishAction}
      unpublishAction={unpublishAction}
    />
  )

  return (
    <RivalScreen>
      <DropIntentParam param={intentParam} />
      <div className="grid gap-3.5">
        {showCreated && <CreatedBanner title={created.title} line={created.line} />}
        <MatchHeader
          tenantName={match.tenantName}
          startsAt={match.startsAt}
          format={match.format}
          level={match.level}
          hasStamp={match.hasStamp}
          ended={ended}
          now={now}
        />
        <StatusCard
          match={match}
          canceled={canceled}
          ended={ended}
          open={open}
          signedIn={signedIn}
          me={me}
        />
      </div>

      {!canceled && (
        <>
          <JoinBlock
            canJoin={canJoin}
            signedIn={signedIn}
            full={full}
            voyGate={voyGate}
            code={code}
            welcome={welcome}
            autoJoin={autoJoin}
            openWelcome={openWelcome}
            intentParam={intentParam}
            joinAction={joinAction}
            acceptAndJoinAction={acceptAndJoinAction}
          />
          <PeopleBlock
            signedIn={signedIn}
            isOrganizer={match.isOrganizer}
            requested={requested}
            confirmed={confirmed}
            bench={bench}
            rowActions={rowActions}
            afterRequests={organizerPart('main')}
          />

          {organizerPart('cancel')}

          {canLeave && (
            <LeaveMatch
              matchId={match.id}
              leaveAction={leaveAction}
              requested={me?.status === 'requested'}
            />
          )}

          <EndedLinks
            ended={ended}
            signedIn={signedIn}
            isOrganizer={match.isOrganizer}
            matchId={match.id}
            repeatDay={repeatDay}
          />

          {signedIn && (
            <ReportEntry
              matchId={match.id}
              people={reportable}
              reportMatchAction={match.isOrganizer ? undefined : reportMatchAction}
              reportPlayerAction={reportPlayerAction}
            />
          )}
        </>
      )}
    </RivalScreen>
  )
}
