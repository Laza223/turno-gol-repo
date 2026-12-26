import Link from 'next/link'
import { matchTypeLabel } from '@/modules/rival/rival-display'
import type { RivalReportReason } from '@/modules/rival/rival.schema'
import type { RivalMyMatch, RivalRosterEntry } from '@/modules/rival/rival.types'
import type { ActionResult } from '@/shared/types/action-result'
import { CanceledCard, MatchHeader } from '../../MatchBits'
import { RIVAL_ACTION } from '../../rival-classes'
import { RivalScreen } from '../../RivalScreen'
import { LeaveMatch } from '../../p/[code]/LeaveMatch'
import { MyStatusNote, myStatusLine, PeopleSection } from '../../p/[code]/People'
import { ReportEntry } from '../../p/[code]/ReportButton'
import { ShirtGrid } from '../../p/[code]/ShirtGrid'

/** La línea de estado del participante, según su `myStatus` (spec §5.7, §6). */
function statusLine(m: RivalMyMatch): string | null {
  switch (m.myStatus) {
    case 'confirmed':
      return m.myRole === 'rival_captain'
        ? 'Listo, tu equipo es el rival de este partido.'
        : myStatusLine('confirmed')
    case 'left':
      return 'Te bajaste de este partido.'
    case 'removed':
      return 'Ya no estás en este partido.'
    default:
      return m.myStatus ? myStatusLine(m.myStatus) : null
  }
}

/**
 * La vista de quien participa de un partido sin organizarlo (`/rival/partido/[id]`): pidió sumarse,
 * lo aceptaron, está en el banco, se bajó o lo sacaron. Su estado va arriba del cupo. El único verde
 * posible es "Escribile por WhatsApp" (aceptado desde partidos abiertos); sin él, la salida es "Ver
 * partidos abiertos".
 */
export function ParticipantMatchView({
  match,
  roster,
  contactLink,
  now,
  leaveAction,
  reportMatchAction,
  reportPlayerAction,
}: {
  match: RivalMyMatch
  roster: RivalRosterEntry[]
  /** `wa.me` al organizador; solo para el aceptado desde el tablón (lo arma el servidor). */
  contactLink: string | null
  now: Date
  leaveAction: (matchId: string) => Promise<ActionResult>
  reportMatchAction: (matchId: string, reason: RivalReportReason) => Promise<ActionResult>
  reportPlayerAction: (
    matchId: string,
    reportedPlayerId: string,
    reason: RivalReportReason,
  ) => Promise<ActionResult>
}) {
  const canceled = match.status === 'canceled'
  const ended = !canceled && match.startsAt.getTime() <= now.getTime()
  const open = !canceled && !ended
  const status = match.myStatus
  const inside = status === 'confirmed' || status === 'bench'
  const canLeave = open && (inside || status === 'requested')
  const showContact = open && status === 'confirmed' && match.myOrigin === 'board' && contactLink
  const out = status === 'declined' || status === 'left' || status === 'removed'
  const line = statusLine(match)
  const confirmed = roster.filter((r) => r.status === 'confirmed')
  // A quién puede denunciar: las personas que ve en "Quiénes van", menos él mismo.
  const reportable = inside
    ? confirmed.filter((r) => !r.isMe).map((r) => ({ playerId: r.playerId, name: r.shortName }))
    : []

  return (
    <RivalScreen>
      <div className="grid gap-3.5">
        <MatchHeader
          tenantName={match.tenantName}
          startsAt={match.startsAt}
          format={match.format}
          level={match.level}
          hasStamp={match.hasStamp}
          ended={ended}
          now={now}
        />

        {canceled ? (
          <CanceledCard signedIn />
        ) : (
          <section className="rv-panel glass-painted rv-rise">
            {open && line && <MyStatusNote line={line} inside={status === 'confirmed'} />}
            {/* Buscando rival el equipo completo no significa "Se juega": el titular es "Buscan rival". */}
            <ShirtGrid
              capacity={match.capacity}
              confirmed={match.confirmedCount}
              ended={ended}
              headline={match.seeking === 'rival' ? matchTypeLabel(match) : undefined}
            />
          </section>
        )}
      </div>

      {!canceled && (
        <>
          {/* El único verde, justo debajo del cupo: no queda detrás de la lista de personas. */}
          {showContact && (
            <div className="grid gap-2">
              <p className="rv-small">
                Coordiná con el organizador. Al escribirle, va a ver tu número.
              </p>
              <a
                href={contactLink}
                target="_blank"
                rel="noopener noreferrer"
                className={RIVAL_ACTION}
              >
                Escribile por WhatsApp
              </a>
            </div>
          )}

          {inside && <PeopleSection title="Quiénes van" entries={confirmed} detail={false} />}

          {canLeave && (
            <LeaveMatch
              matchId={match.id}
              leaveAction={leaveAction}
              requested={status === 'requested'}
            />
          )}

          {(out || ended) && (
            <Link href="/rival" className={RIVAL_ACTION}>
              Ver partidos abiertos
            </Link>
          )}
        </>
      )}

      <ReportEntry
        matchId={match.id}
        people={reportable}
        reportMatchAction={reportMatchAction}
        reportPlayerAction={reportPlayerAction}
      />
    </RivalScreen>
  )
}
