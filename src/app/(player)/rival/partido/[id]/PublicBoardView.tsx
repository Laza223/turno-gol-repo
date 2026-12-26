import { FixedCta } from '@/app/(public)/[slug]/reservar/components/ConfirmBookingButton'
import { matchTypeLabel, missingLabel } from '@/modules/rival/rival-display'
import type { RivalReportReason } from '@/modules/rival/rival.schema'
import type { RivalBoardItem } from '@/modules/rival/rival.types'
import type { ActionResult } from '@/shared/types/action-result'
import type { RivalFormResult } from '../../actions'
import { MatchHeader } from '../../MatchBits'
import { RIVAL_ACTION } from '../../rival-classes'
import { RivalScreen } from '../../RivalScreen'
import { RivalEntryGate } from '../../RivalEntryGate'
import type { SendRivalMagicLink, StartGoogleLoginFromRival } from '../../p/[code]/login-actions'
import { ReportEntry } from '../../p/[code]/ReportButton'
import { ShirtGrid } from '../../p/[code]/ShirtGrid'
import { RequestPanel, type RequestWelcome } from './RequestPanel'

/** Quién mira: sin sesión (el verde abre el ingreso) o un jugador, con lo que le falta de la bienvenida. */
export type BoardViewer = { kind: 'anon' } | { kind: 'player'; welcome: RequestWelcome | null }

/**
 * La vista pública de un partido publicado (`/rival/partido/[id]`), sin personas (spec §6): la
 * cabecera, el cupo, el tipo y una línea que dice qué pasa al pedir (el organizador decide y el
 * contacto es por WhatsApp recién si acepta). Un solo verde: "Quiero sumarme" ("Anotar a mi equipo"
 * si el partido busca rival: quien pide es el capitán de otro equipo). Sin sesión abre el ingreso
 * RIVAL (crea la cuenta) y vuelve a este partido sin pedir solo: el pedido sigue pidiendo el toque.
 */
export function PublicBoardView({
  match,
  viewer,
  now,
  requestAction,
  acceptAndRequestAction,
  reportMatchAction,
  sendMagicLink,
  startGoogle,
  inAppBrowser = false,
}: {
  match: RivalBoardItem
  viewer: BoardViewer
  now: Date
  requestAction: (matchId: string) => Promise<RivalFormResult>
  acceptAndRequestAction: (prev: RivalFormResult, formData: FormData) => Promise<RivalFormResult>
  reportMatchAction: (matchId: string, reason: RivalReportReason) => Promise<ActionResult>
  /** Las actions del ingreso entran por prop: `login-actions` es `'use server'` (ver `RivalEntryGate`). */
  sendMagicLink: SendRivalMagicLink
  startGoogle: StartGoogleLoginFromRival
  /** Lo resuelve la page con el User-Agent (ver `LoginGate`). */
  inAppBrowser?: boolean
}) {
  const type = matchTypeLabel(match)
  const seeksRival = match.seeking === 'rival'
  const label = seeksRival ? 'Anotar a mi equipo' : 'Quiero sumarme'
  // "Faltan 3" ya es el titular de la grilla: el tipo aparte solo suma cuando dice otra cosa.
  const showType = seeksRival || type !== missingLabel(match.capacity - match.confirmedCount)
  return (
    <RivalScreen>
      <div className="grid gap-3.5">
        <MatchHeader
          tenantName={match.tenantName}
          startsAt={match.startsAt}
          format={match.format}
          level={match.level}
          hasStamp={match.hasStamp}
          now={now}
        />

        <section className="rv-panel glass-painted rv-rise">
          {showType && <p className="rv-h2">{type}</p>}
          {/* Buscando rival el equipo completo no significa "Se juega": el titular es solo "Buscan rival". */}
          <ShirtGrid
            capacity={match.capacity}
            confirmed={match.confirmedCount}
            headline={seeksRival ? null : undefined}
          />
          <p className="rv-small">
            {seeksRival
              ? 'Este equipo ya está completo y busca contra quién jugar. Anotás al tuyo y el organizador decide. Si te acepta, te avisamos por mail y coordinan por WhatsApp.'
              : 'Pedís tu lugar y el organizador decide. Si te acepta, te avisamos por mail y coordinan por WhatsApp.'}
          </p>
        </section>
      </div>

      {viewer.kind === 'anon' ? (
        <FixedCta>
          <RivalEntryGate
            next={`/rival/partido/${match.id}`}
            label={label}
            purpose={seeksRival ? 'pedir_equipo' : 'pedir'}
            sendMagicLink={sendMagicLink}
            startGoogle={startGoogle}
            inAppBrowser={inAppBrowser}
            className={RIVAL_ACTION}
          />
        </FixedCta>
      ) : (
        <>
          <RequestPanel
            matchId={match.id}
            label={label}
            seeksRival={seeksRival}
            welcome={viewer.welcome}
            requestAction={requestAction}
            acceptAndRequestAction={acceptAndRequestAction}
          />
          <ReportEntry matchId={match.id} reportMatchAction={reportMatchAction} />
        </>
      )}
    </RivalScreen>
  )
}
