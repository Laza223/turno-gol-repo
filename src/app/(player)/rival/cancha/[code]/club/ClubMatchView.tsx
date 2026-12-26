'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useId, useState, type ReactNode } from 'react'
import { buildGroupShareHref } from '@/lib/booking/group-share'
import { cn } from '@/lib/utils'
import {
  clubChallengeMessage,
  clubChallengeUrl,
  clubDeadlineLabel,
  clubMatchInviteMessage,
  clubMatchState,
  clubResultMessage,
} from '@/modules/rival/club-match-display'
import type {
  ClubBadge,
  ClubMatchOfferStatus,
  ClubMatchPlayer,
  ClubMatchView as View,
  ClubSide,
} from '@/modules/rival/club-match.types'
import { CLUB_ROLE_LABEL } from '@/modules/rival/club-display'
import { matchdayHeadline, matchdayWhere } from '@/modules/rival/matchday-display'
import { resultOpensAt } from '@/modules/rival/post-match'
import type { MatchdayLinkInfo, MatchdayPublic } from '@/modules/rival/matchday.types'
import type {
  AcceptClubMatchAction,
  CancelClubMatchAction,
  ConfirmClubResultAction,
  JoinClubMatchAction,
  LeaveClubMatchAction,
  ProposeClubResultAction,
} from '../../../club-match-actions'
import type { LinkGridBookingAction } from '../../../matchday-actions'
import { ClubCrest } from '../../../club/ClubArt'
import { BackLink } from '../../../stadium/BackLink'
import { RivalLogo } from '../../../stadium/RivalLogo'
import { MessagePreview } from '../../../stadium/MessagePreview'
import { StadiumSheet } from '../../../stadium/StadiumSheet'
import { SheetError, useSheetAction } from '../../../stadium/sheet-action'
import { LeaveSheet } from '../matchday/GuestSheets'
import { LinkSheet } from '../matchday/LinkSheets'
import { CancelSheet } from '../matchday/MatchdaySheets'
import { ResultShareSheet } from '../matchday/ResultShareSheet'
import {
  DotsButton,
  NameReportSheet,
  PersonMenuSheet,
  type SafetyActions,
} from '../../../safety/PersonSheets'
import './club-match.css'

export type ClubMatchActions = {
  acceptAction: AcceptClubMatchAction
  joinAction: JoinClubMatchAction
  leaveAction: LeaveClubMatchAction
  cancelAction: CancelClubMatchAction
  proposeAction: ProposeClubResultAction
  confirmAction: ConfirmClubResultAction
  linkAction: LinkGridBookingAction
}

/** El botón "Voy por …" con un nombre largo: el completo va en el versus y en la lista. */
function shortName(name: string): string {
  return name.length > 16 ? `${name.slice(0, 15).trimEnd()}…` : name
}

function Versus({
  home,
  away,
  score,
  gold,
  cap,
  counts,
}: {
  /** "4 de 7" bajo cada club: solo antes de la hora. */
  counts: boolean
  home: ClubBadge & { signed: number }
  away: (ClubBadge & { signed: number }) | null
  score: { home: number; away: number } | null
  gold: boolean
  cap: number
}) {
  return (
    <section className="cm-versus" data-gold={gold ? '' : undefined} aria-label="Los dos clubes">
      <div className="cm-side">
        <ClubCrest look={home.look} size={92} />
        <b>{home.name}</b>
        {counts && !score ? <small>{`${home.signed} de ${cap}`}</small> : null}
      </div>
      <p className={cn('cm-mid', score && 'cm-mid--score')}>
        {score ? (
          <>
            <span className="sr-only">{`${home.name} ${score.home}, ${away?.name ?? ''} ${score.away}`}</span>
            <span aria-hidden="true">{`${score.home}–${score.away}`}</span>
          </>
        ) : (
          'VS'
        )}
      </p>
      <div className="cm-side">
        {away ? (
          <>
            <ClubCrest look={away.look} size={92} />
            <b>{away.name}</b>
            {counts && !score ? <small>{`${away.signed} de ${cap}`}</small> : null}
          </>
        ) : (
          <>
            <span className="cm-missing" aria-hidden="true">
              ?
            </span>
            <b>Falta rival</b>
          </>
        )}
      </div>
    </section>
  )
}

function PlayerRow({
  p,
  figura,
  onOptions,
}: {
  p: ClubMatchPlayer
  figura: boolean
  onOptions: ((p: ClubMatchPlayer) => void) | null
}) {
  const tags = [
    p.isMe ? 'Vos' : null,
    p.clubRole && p.clubRole !== 'player' ? CLUB_ROLE_LABEL[p.clubRole] : null,
    p.role === 'goalkeeper' ? 'Arquero' : null,
  ].filter(Boolean)
  return (
    <li className={onOptions && !p.isMe ? 'cm-player cm-player--menu' : 'cm-player'}>
      <span className="cm-num">{p.number ?? '–'}</span>
      <span>
        {p.nickname}
        {tags.length > 0 ? <small>{tags.join(' · ')}</small> : null}
      </span>
      <span className="cm-tag">
        {figura ? '★ Figura ' : ''}
        {p.goals > 0 ? `${p.goals} ${p.goals === 1 ? 'gol' : 'goles'}` : ''}
      </span>
      {onOptions && !p.isMe ? <DotsButton name={p.nickname} onClick={() => onOptions(p)} /> : null}
    </li>
  )
}

function SideList({
  title,
  players,
  figuraId,
  onOptions,
}: {
  title: string
  players: ClubMatchPlayer[]
  figuraId: string | null
  onOptions: ((p: ClubMatchPlayer) => void) | null
}) {
  if (players.length === 0) return null
  return (
    <section className="cm-list">
      <h2>{title}</h2>
      <ul>
        {players.map((p) => (
          <PlayerRow key={p.entryId} p={p} figura={p.entryId === figuraId} onOptions={onOptions} />
        ))}
      </ul>
    </section>
  )
}

/** Un contador − n + para el marcador y los goles. */
function Stepper({
  label,
  value,
  onChange,
  max = 99,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  max?: number
}) {
  return (
    <div className="rs-stepper" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`${label}: uno menos`}
        disabled={value <= 0}
        onClick={() => onChange(Math.max(0, value - 1))}
      >
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button
        type="button"
        aria-label={`${label}: uno más`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </div>
  )
}

type Goals = Record<string, number>

/** Los goles de mi club: arranca con lo que ya estaba cargado. */
function initialGoals(roster: ClubMatchPlayer[], side: ClubSide): Goals {
  return Object.fromEntries(
    roster.filter((p) => p.side === side && p.goals > 0).map((p) => [p.entryId, p.goals]),
  )
}

function GoalsEditor({
  mine,
  goals,
  onGoals,
  limit,
}: {
  mine: ClubMatchPlayer[]
  goals: Goals
  onGoals: (g: Goals) => void
  limit: number
}) {
  const total = Object.values(goals).reduce((a, b) => a + b, 0)
  return (
    <div>
      <h3>Goles de tu club (opcional)</h3>
      <p className="rs-note text-left">
        {limit === 0
          ? 'Primero cargá cuántos hizo tu club.'
          : limit - total > 0
            ? limit - total === 1
              ? 'Queda 1 gol por repartir.'
              : `Quedan ${limit - total} goles por repartir.`
            : 'Ya repartiste todos los goles de tu club.'}
      </p>
      <ul>
        {mine.map((p) => (
          <li key={p.entryId} className="rs-row">
            <span className="text-[var(--rs-text)]">
              {`${p.number ?? ''} ${p.nickname}`.trim()}
            </span>
            <Stepper
              label={`Goles de ${p.nickname}`}
              value={goals[p.entryId] ?? 0}
              max={Math.max(goals[p.entryId] ?? 0, (goals[p.entryId] ?? 0) + (limit - total))}
              onChange={(n) => onGoals({ ...goals, [p.entryId]: n })}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

const goalsPayload = (goals: Goals) =>
  Object.entries(goals)
    .filter(([, n]) => n > 0)
    .map(([entryId, count]) => ({ entryId, count }))

/** Cargar o corregir el marcador (maqueta 3M). */
function ProposeSheet({
  code,
  view,
  roster,
  side,
  onClose,
  onSaved,
  proposeAction,
}: {
  code: string
  view: View
  roster: ClubMatchPlayer[]
  side: ClubSide
  onClose: () => void
  onSaved: (noAgreement: boolean, score: { home: number; away: number }) => void
  proposeAction: ProposeClubResultAction
}) {
  const id = useId()
  const [home, setHome] = useState(view.result?.home ?? 0)
  const [away, setAway] = useState(view.result?.away ?? 0)
  const [goals, setGoals] = useState<Goals>(() => initialGoals(roster, side))
  const [figura, setFigura] = useState<string | null>(view.result?.figuraEntryId ?? null)
  const act = useSheetAction()
  /** Guardar 0 a 0 sin tocar nada pregunta antes: quien cargó no lo puede corregir. */
  const [askZero, setAskZero] = useState(false)
  const zero = home === 0 && away === 0
  const mine = roster.filter((p) => p.side === side)
  const myScore = side === 'home' ? home : away
  const total = Object.values(goals).reduce((a, b) => a + b, 0)
  const other = side === 'home' ? view.away?.name : view.home.name

  function save() {
    if (zero && !askZero) {
      setAskZero(true)
      return
    }
    act.run(
      () =>
        proposeAction(code, {
          home,
          away,
          goals: goalsPayload(goals),
          figuraEntryId: figura,
        }),
      (res) => onSaved(res.noAgreement, { home, away }),
    )
  }

  return (
    <StadiumSheet
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title="Resultado"
      description={`El capitán o el subcapitán de ${other ?? 'el otro club'} lo tiene que confirmar para que sea oficial.`}
    >
      <div className="cm-sheet-body">
        {(
          [
            ['home', view.home, home, setHome],
            ['away', view.away, away, setAway],
          ] as const
        ).map(([key, badge, value, set]) =>
          badge ? (
            <div key={key} className="cm-score-row">
              <ClubCrest look={badge.look} size={48} />
              <b>{badge.name}</b>
              <Stepper label={`Goles de ${badge.name}`} value={value} onChange={set} />
            </div>
          ) : null,
        )}
        <GoalsEditor mine={mine} goals={goals} onGoals={setGoals} limit={myScore} />
        {total > myScore ? (
          <p className="rs-error" role="alert">
            Hay más goles que en el marcador de tu club.
          </p>
        ) : null}
        <div>
          <h3 id={`${id}-fig`}>Figura (opcional)</h3>
          <div className="rs-chips" role="group" aria-labelledby={`${id}-fig`}>
            {roster.map((p) => (
              <button
                key={p.entryId}
                type="button"
                className="rs-pill cm-figura"
                aria-label={`${p.nickname}, de ${p.side === 'home' ? view.home.name : (view.away?.name ?? '')}`}
                aria-pressed={figura === p.entryId}
                onClick={() => setFigura(figura === p.entryId ? null : p.entryId)}
              >
                {figura === p.entryId ? '★ ' : ''}
                {p.nickname}
              </button>
            ))}
          </div>
        </div>
        <SheetError error={act.error} />
        {zero && askZero ? (
          <p role="alert" className="rs-amber">
            ¿Terminó 0 a 0? Si no, poné el marcador: después solo lo puede corregir el otro club.
          </p>
        ) : null}
        <div className="cm-sheet-cta">
          <button
            type="button"
            className="rs-cta"
            disabled={act.pending || total > myScore}
            aria-busy={act.pending}
            onClick={save}
          >
            {act.pending
              ? 'Guardando…'
              : zero && askZero
                ? 'Sí, terminó 0 a 0'
                : 'Guardar resultado'}
          </button>
        </div>
      </div>
    </StadiumSheet>
  )
}

/** El segundo paso de "Sí, salió así": confirma y, si quiere, suma los goles de su club. */
function ConfirmSheet({
  code,
  view,
  roster,
  side,
  onClose,
  confirmAction,
}: {
  code: string
  view: View
  roster: ClubMatchPlayer[]
  side: ClubSide
  onClose: () => void
  confirmAction: ConfirmClubResultAction
}) {
  const router = useRouter()
  const r = view.result
  const [goals, setGoals] = useState<Goals>(() => initialGoals(roster, side))
  const act = useSheetAction()
  // Quien confirma es capitán o subcapitán: la base le devuelve el marcador propuesto.
  if (!r || r.home === null || r.away === null) return null
  const { home: rHome, away: rAway } = r
  const myScore = side === 'home' ? rHome : rAway
  const total = Object.values(goals).reduce((a, b) => a + b, 0)
  return (
    <StadiumSheet
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title={`Falta un toque: ${rHome} a ${rAway}`}
      description="Tocá «Confirmar resultado» para que sea oficial. Quién hizo los goles de tu club es opcional."
    >
      <div className="cm-sheet-body">
        <GoalsEditor
          mine={roster.filter((p) => p.side === side)}
          goals={goals}
          onGoals={setGoals}
          limit={myScore}
        />
        <SheetError error={act.error} />
        <div className="cm-sheet-cta">
          <button
            type="button"
            className="rs-cta"
            disabled={act.pending || total > myScore}
            aria-busy={act.pending}
            onClick={() =>
              act.run(
                () => confirmAction(code, { home: rHome, away: rAway, goals: goalsPayload(goals) }),
                () => {
                  onClose()
                  router.refresh()
                },
              )
            }
          >
            {act.pending ? 'Confirmando…' : 'Confirmar resultado'}
          </button>
        </div>
      </div>
    </StadiumSheet>
  )
}

function ShareLinkSheet({
  title,
  description,
  message,
  url,
  onClose,
}: {
  title: string
  description: string
  message: string
  url: string
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  return (
    <StadiumSheet
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title={title}
      description={description}
    >
      <MessagePreview message={message} />
      <div className="rs-stack">
        <a
          className="rs-cta rs-cta--wa"
          href={buildGroupShareHref(message)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Mandar por WhatsApp
        </a>
        <button
          type="button"
          className="rs-ghost"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url)
              setCopied(true)
            } catch {
              setCopied(false)
            }
          }}
        >
          {copied ? 'Link copiado' : 'Copiar link'}
        </button>
        <p className="sr-only" role="status">
          {copied ? 'Link copiado' : ''}
        </p>
      </div>
    </StadiumSheet>
  )
}

const OFFER_COPY: Record<Exclude<ClubMatchOfferStatus, 'ok' | 'own'>, string> = {
  taken: 'Otro club ya aceptó este partido.',
  closed: 'Este partido ya no se puede aceptar.',
  no_club: 'Para aceptar este partido tenés que estar en un club oficial.',
  not_captain: 'Este link lo acepta el capitán o el subcapitán de tu club. Pasáselo.',
  not_ready: 'Tu club necesita 5 jugadores o más para jugar contra otro club.',
}

function Amber({ children }: { children: ReactNode }) {
  return <div className="rs-amber">{children}</div>
}

type Sheet =
  | 'share'
  | 'challenge'
  | 'propose'
  | 'confirm'
  | 'cancel'
  | 'link'
  | 'card'
  | 'notify'
  | 'leave'

function StateBadges({ label, tone }: { label: string; tone: 'ok' | 'amber' | 'red' | 'gold' }) {
  return (
    <div className="rs-badges">
      <span className="rs-badge">Partido de club</span>
      <span className={cn('rs-state', tone === 'gold' && 'cm-state--gold')}>
        {tone === 'gold' ? (
          <span aria-hidden="true">★ </span>
        ) : (
          <span
            className={cn(
              'rs-dot',
              tone === 'amber' && 'rs-dot--amber',
              tone === 'red' && 'rs-dot--red',
            )}
            aria-hidden="true"
          />
        )}
        {label}
      </span>
    </div>
  )
}

/** Entró con el link del desafío: aceptar, o por qué no puede y qué hacer. */
function OfferCard({
  homeName,
  offer,
  captainHref,
  error,
  pending,
  onAccept,
}: {
  homeName: string
  offer: { status: ClubMatchOfferStatus; myClubName: string | null }
  /** El desafío, para mandárselo al capitán. */
  captainHref: string
  error: string | null
  pending: boolean
  onAccept: () => void
}) {
  if (offer.status === 'own') return null
  if (offer.status !== 'ok') {
    return (
      <Amber>
        {OFFER_COPY[offer.status]}
        {offer.status === 'not_captain' ? (
          <a
            href={captainHref}
            target="_blank"
            rel="noopener noreferrer"
            className="rs-ghost mt-2 w-full"
          >
            Pasárselo a mi capitán
          </a>
        ) : null}
        {offer.status === 'no_club' || offer.status === 'not_ready' ? (
          <Link href="/rival/club" className="rs-ghost mt-2 w-full">
            Ir a Mi Club
          </Link>
        ) : null}
      </Amber>
    )
  }
  return (
    <div className="rs-card">
      <h2>{`${homeName} desafía a ${offer.myClubName ?? 'tu club'}`}</h2>
      <p className="rs-note text-left">
        Si aceptan, el resultado que confirmen los dos clubes queda oficial.
      </p>
      <SheetError error={error} />
      <button
        type="button"
        className="rs-cta mt-3 w-full"
        disabled={pending}
        aria-busy={pending}
        onClick={onAccept}
      >
        {pending ? 'Aceptando…' : 'Aceptar el partido'}
      </button>
    </div>
  )
}

/** Cargar, confirmar, esperar, sin acuerdo u oficial. */
function ResultNotices({
  view,
  roster,
  hasCard,
  started,
  ended,
  open,
  iRun,
  now,
  onSheet,
}: {
  view: View
  roster: ClubMatchPlayer[]
  hasCard: boolean
  started: boolean
  /** Terminó el turno: desde acá se carga el resultado (migr. 143). */
  ended: boolean
  open: boolean
  iRun: boolean
  now: Date
  onSheet: (s: Sheet) => void
}) {
  const r = view.result
  const mySide = view.mySide
  const otherName = mySide === 'home' ? view.away?.name : view.home.name
  // El aviso con "Avisarle por WhatsApp" es para quien cargó (capitán o subcapitán).
  const proposedByMe = iRun && r?.status === 'pending' && r.proposedBy === mySide
  // El resto ve solo que falta la confirmación, sin el marcador propuesto.
  const waiting = r?.status === 'pending' && !view.canConfirm && !proposedByMe
  const confirmer = r?.proposedBy === 'home' ? view.away?.name : view.home.name
  const deadline = clubDeadlineLabel(view.resultUntil)
  return (
    <>
      {view.canConfirm && r ? <ConfirmCard view={view} roster={roster} onSheet={onSheet} /> : null}

      {proposedByMe && r ? (
        <Amber>
          {`Falta que ${otherName ?? 'el otro club'} lo confirme. Si no lo confirman antes del ${deadline}, no cuenta. ¿Te equivocaste? Pediles que toquen «Corregir marcador».`}
          <button type="button" className="rs-link block" onClick={() => onSheet('notify')}>
            Avisarle por WhatsApp
          </button>
        </Amber>
      ) : null}

      {waiting ? (
        <Amber>{`Falta que ${confirmer ?? 'el otro club'} confirme el resultado.`}</Amber>
      ) : null}

      {r?.status === 'no_agreement' ? (
        <div className="rs-amber">
          <b className="block">Los capitanes no coinciden</b>
          {`El partido queda jugado, sin resultado oficial. Si se ponen de acuerdo antes del ${deadline}, cualquiera de los dos puede cargarlo de nuevo.`}
          {view.canPropose ? (
            <button type="button" className="rs-link block" onClick={() => onSheet('propose')}>
              Cargar de nuevo
            </button>
          ) : null}
        </div>
      ) : null}

      {iRun && open && started && !ended && !r ? (
        <Amber>Se está jugando. El resultado se carga cuando termina el partido.</Amber>
      ) : null}

      {view.canPropose && !r ? (
        <>
          <Amber>Ya se jugó. Cargá el resultado: el otro club lo confirma y queda oficial.</Amber>
          <button type="button" className="rs-cta mt-3 w-full" onClick={() => onSheet('propose')}>
            Cargar resultado
          </button>
        </>
      ) : null}

      {/* Sin el mínimo de cuentas no hay resultado oficial: se avisa a quien lo carga. */}
      {iRun &&
      ended &&
      open &&
      !r &&
      !view.canPropose &&
      now.getTime() < view.resultUntil.getTime() ? (
        <MinPlayersNotice view={view} />
      ) : null}

      {view.official ? (
        <div className="cm-stack mt-4">
          <button type="button" className="rs-cta" onClick={() => onSheet('card')}>
            Compartir en WhatsApp o Instagram
          </button>
          <Link href="/rival/club" className="rs-ghost text-center">
            Ver historial oficial
          </Link>
          {hasCard ? (
            <Link href="/rival/perfil" className="rs-ghost text-center">
              Ver tu Carta
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

/** El pie para anotarse o bajarse. */
function JoinDock({
  view,
  mySide,
  imIn,
  full,
  hasGk,
  error,
  pending,
  onJoin,
  onLeave,
}: {
  view: View
  mySide: ClubSide
  imIn: boolean
  full: boolean
  hasGk: boolean
  error: string | null
  pending: boolean
  onJoin: (role: 'field' | 'goalkeeper') => void
  onLeave: () => void
}) {
  return (
    <div className="rs-dock">
      {error ? (
        <p role="alert" className="rs-error absolute -top-6 left-4">
          {error}
        </p>
      ) : null}
      {imIn ? (
        <button type="button" className="rs-ghost" disabled={pending} onClick={onLeave}>
          Me bajo
        </button>
      ) : full ? (
        <p className="rs-note">Tu club ya completó sus lugares.</p>
      ) : (
        <>
          <button
            type="button"
            className="rs-cta rs-grow"
            disabled={pending}
            aria-busy={pending}
            onClick={() => onJoin('field')}
          >
            {`Voy por ${shortName(mySide === 'home' ? view.home.name : (view.away?.name ?? ''))}`}
          </button>
          {hasGk ? null : (
            <button
              type="button"
              className="rs-ghost"
              disabled={pending}
              onClick={() => onJoin('goalkeeper')}
            >
              Voy al arco
            </button>
          )}
        </>
      )}
    </div>
  )
}

function ConfirmCard({
  view,
  roster,
  onSheet,
}: {
  view: View
  roster: ClubMatchPlayer[]
  onSheet: (s: Sheet) => void
}) {
  const r = view.result
  if (!r) return null
  const loader = r.proposedBy === 'home' ? view.home.name : (view.away?.name ?? '')
  const figura = r.figuraEntryId
    ? (roster.find((p) => p.entryId === r.figuraEntryId)?.nickname ?? 'Jugador')
    : null
  return (
    <section className="rs-card" aria-labelledby="cm-confirm">
      <h2 id="cm-confirm" className="rs-h1 !text-[28px]">
        ¿Salió así?
      </h2>
      <p className="rs-note text-left">
        {`Lo cargó ${loader}.`}
        {figura ? ` La Figura es ${figura}.` : ''}
      </p>
      <div className="cm-stack mt-3">
        <button type="button" className="rs-cta" onClick={() => onSheet('confirm')}>
          Sí, salió así
        </button>
        <button type="button" className="rs-ghost" onClick={() => onSheet('propose')}>
          Corregir marcador
        </button>
      </div>
      <p className="rs-note text-left">
        Al confirmar queda como resultado oficial de los dos clubes y no se puede cambiar. Tenés
        tiempo hasta el {clubDeadlineLabel(view.resultUntil)}.
        {r.round >= 2 ? ' Si lo corregís y tampoco coinciden, no cuenta.' : ''}
      </p>
    </section>
  )
}

/** Con pocos anotados el resultado no cuenta: se dice antes de la hora, que es cuando se arregla. */
function MinPlayersNotice({ view }: { view: View }) {
  const short =
    view.away !== null && (view.home.signed < view.minPlayers || view.away.signed < view.minPlayers)
  if (!short) return null
  return (
    <Amber>
      {`Para que el resultado cuente, cada club necesita al menos ${view.minPlayers} jugadores anotados con su cuenta.`}
    </Amber>
  )
}

/** Partido cancelado, turno caído o sin turno vinculado. */
function BookingNotices({
  match,
  canLink,
  onLink,
}: {
  match: MatchdayPublic
  canLink: boolean
  onLink: () => void
}) {
  if (match.status === 'canceled') return <Amber>Este partido se canceló.</Amber>
  if (match.status !== 'open') return null
  if (match.bookingState === 'lost') {
    return (
      <Amber>
        El complejo canceló el turno de este partido. Sin turno no hay resultado oficial.
      </Amber>
    )
  }
  if (match.bookingState !== 'unlinked') return null
  return (
    <Amber>
      Sin turno reservado. Para que el resultado sea oficial, el partido necesita el turno reservado
      en el complejo.
      {canLink ? (
        <button type="button" className="rs-link block" onClick={onLink}>
          Buscar nuestro turno
        </button>
      ) : null}
    </Amber>
  )
}

/** Las hojas de la pantalla (una abierta a la vez). */
function ClubMatchSheets({
  sheet,
  setSheet,
  match,
  view,
  roster,
  shareUrl,
  challengeUrl,
  inviteMessage,
  justCreated,
  lastScore,
  setLastScore,
  linkInfo,
  actions,
}: {
  sheet: Sheet | null
  setSheet: (s: Sheet | null) => void
  match: MatchdayPublic
  view: View
  roster: ClubMatchPlayer[]
  shareUrl: string
  challengeUrl: string | null
  inviteMessage: string
  justCreated: boolean
  lastScore: { home: number; away: number } | null
  setLastScore: (s: { home: number; away: number } | null) => void
  linkInfo: MatchdayLinkInfo | null
  actions: ClubMatchActions
}) {
  const router = useRouter()
  const r = view.result
  const mySide = view.mySide
  return (
    <>
      {sheet === 'share' ? (
        <ShareLinkSheet
          title={justCreated ? '¡Partido armado!' : 'Llamar a los míos'}
          description="Pasáselo a los de tu club: se anotan con un toque."
          message={inviteMessage}
          url={shareUrl}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'challenge' && challengeUrl ? (
        <ShareLinkSheet
          title="Pasar link al otro capitán"
          description="Este link es solo para el capitán o el subcapitán del club rival."
          message={clubChallengeMessage(
            { startsAt: match.startsAt, tenantName: match.tenantName, home: view.home.name },
            challengeUrl,
          )}
          url={challengeUrl}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'notify' && view.away && (r || lastScore) ? (
        <ShareLinkSheet
          title="Avisarle al otro capitán"
          description="Que lo confirme para que quede oficial."
          message={clubResultMessage(
            {
              home: view.home.name,
              away: view.away.name,
              homeScore: lastScore?.home ?? r?.home ?? 0,
              awayScore: lastScore?.away ?? r?.away ?? 0,
            },
            shareUrl,
          )}
          url={shareUrl}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'propose' && mySide ? (
        <ProposeSheet
          code={match.code}
          view={view}
          roster={roster}
          side={mySide}
          onClose={() => setSheet(null)}
          proposeAction={actions.proposeAction}
          onSaved={(noAgreement, s) => {
            setLastScore(s)
            setSheet(noAgreement ? null : 'notify')
            router.refresh()
          }}
        />
      ) : null}
      {sheet === 'confirm' && mySide ? (
        <ConfirmSheet
          code={match.code}
          view={view}
          roster={roster}
          side={mySide}
          onClose={() => setSheet(null)}
          confirmAction={actions.confirmAction}
        />
      ) : null}
      <CancelSheet
        open={sheet === 'cancel'}
        onOpenChange={(o) => setSheet(o ? 'cancel' : null)}
        hasBooking={match.bookingState === 'verified'}
        onConfirm={async () => {
          const res = await actions.cancelAction(match.code)
          if (!res.success) return { error: res.error }
          setSheet(null)
          router.refresh()
          return null
        }}
      />
      {sheet === 'link' && linkInfo ? (
        <LinkSheet
          match={match}
          byName={linkInfo.byName}
          onOpenChange={(o) => setSheet(o ? 'link' : null)}
          linkAction={actions.linkAction}
          onLinked={() => {
            setSheet(null)
            router.refresh()
          }}
        />
      ) : null}
      {sheet === 'card' ? (
        <ResultShareSheet
          code={match.code}
          hasHighlights={roster.some((p) => p.goals > 0) || r?.figuraEntryId != null}
          onOpenChange={(o) => setSheet(o ? 'card' : null)}
        />
      ) : null}
    </>
  )
}

export function ClubMatchView({
  match,
  view,
  roster,
  now,
  shareUrl,
  offer,
  linkInfo,
  justCreated,
  actions,
  hasCard = false,
  searchSlot,
  safety,
}: {
  /** Bloquear y denunciar (Sprint 4). Sin sesión, no hay menús. */
  safety?: SafetyActions | undefined
  match: MatchdayPublic
  view: View
  roster: ClubMatchPlayer[]
  now: Date
  shareUrl: string
  /** Se entró con el link del desafío. */
  offer: { token: string; status: ClubMatchOfferStatus; myClubName: string | null } | null
  linkInfo: MatchdayLinkInfo | null
  justCreated: boolean
  actions: ClubMatchActions
  /** "Se busca" rival (entrega 6): solo para el local. */
  /** Aceptó las reglas de RIVAL: tiene Carta para ver. */
  hasCard?: boolean
  searchSlot?: ReactNode
}) {
  const router = useRouter()
  const [sheet, setSheet] = useState<Sheet | null>(justCreated ? 'share' : null)
  const [lastScore, setLastScore] = useState<{ home: number; away: number } | null>(null)
  const act = useSheetAction()
  const [picked, setPicked] = useState<ClubMatchPlayer | null>(null)
  const [naming, setNaming] = useState(false)

  const started = match.startsAt.getTime() <= now.getTime()
  const ended = now.getTime() >= (view.resultFrom ?? resultOpensAt(match)).getTime()
  const open = match.status === 'open' && match.bookingState !== 'lost'
  const state = clubMatchState(view, match, now)
  const r = view.result
  const mySide = view.mySide
  const imIn = view.myEntryId !== null
  const iRun = view.myClubRole === 'captain' || view.myClubRole === 'vice'
  const iRunHome = iRun && mySide === 'home'
  const homeList = roster.filter((p) => p.side === 'home')
  const awayList = roster.filter((p) => p.side === 'away')
  const mySigned = mySide === 'home' ? view.home.signed : (view.away?.signed ?? 0)
  const full = mySigned >= view.cap
  const hasGk = roster.some((p) => p.side === mySide && p.role === 'goalkeeper')
  const showScore = view.official || r?.status === 'pending'
  const score =
    showScore && r && r.home !== null && r.away !== null ? { home: r.home, away: r.away } : null

  const join = (role: 'field' | 'goalkeeper') =>
    act.run(
      () => actions.joinAction(match.code, role),
      () => router.refresh(),
    )

  const inviteMessage = clubMatchInviteMessage(
    {
      startsAt: match.startsAt,
      tenantName: match.tenantName,
      home: view.home.name,
      away: view.away?.name ?? null,
    },
    shareUrl,
  )
  const challengeUrl = view.rivalToken ? clubChallengeUrl(shareUrl, view.rivalToken) : null
  // Los nombres de club ajenos que se pueden denunciar.
  const clubNames = (
    [
      ['home', view.home.name],
      ['away', view.away?.name ?? null],
    ] as const
  ).flatMap(([side, name]) =>
    name === null || side === mySide
      ? []
      : [
          {
            label: `Denunciar el nombre ${name}`,
            name,
            target: { kind: `club_${side}` as const, ref: null, code: match.code },
          },
        ],
  )

  return (
    <main className="rs-screen pb-40">
      <header className="rs-top">
        <div className="flex items-center gap-2">
          <BackLink />
          <RivalLogo />
        </div>
        {(imIn || mySide) && open && !started ? (
          <button type="button" className="rs-ghost" onClick={() => setSheet('share')}>
            Llamar a los míos <span aria-hidden="true">↗</span>
          </button>
        ) : null}
      </header>

      <StateBadges label={state.label} tone={state.tone} />
      <h1 className="rs-h1">{matchdayHeadline(match.startsAt, now)}</h1>
      <p className="rs-when">{matchdayWhere(match)}</p>

      <Versus
        home={view.home}
        away={view.away}
        score={score}
        gold={view.official}
        cap={view.cap}
        counts={!started}
      />

      {/* Falta rival: el desafío lo pasa el dirigente local (maqueta 3L). */}
      {challengeUrl && open && !started ? (
        <>
          <button
            type="button"
            className="rs-cta mt-4 w-full"
            onClick={() => setSheet('challenge')}
          >
            Pasar link al otro capitán
          </button>
          <p className="rs-note text-left">
            Lo acepta el capitán o el subcapitán de un club con 5 jugadores o más.
          </p>
        </>
      ) : null}

      {searchSlot}

      {/* Entró con el link del desafío. */}
      {offer && !view.away ? (
        <OfferCard
          homeName={view.home.name}
          offer={offer}
          captainHref={buildGroupShareHref(
            clubChallengeMessage(
              { startsAt: match.startsAt, tenantName: match.tenantName, home: view.home.name },
              clubChallengeUrl(shareUrl, offer.token),
            ),
          )}
          error={act.error}
          pending={act.pending}
          onAccept={() =>
            act.run(
              () => actions.acceptAction(match.code, offer.token),
              () => router.refresh(),
            )
          }
        />
      ) : null}

      <BookingNotices
        match={match}
        canLink={linkInfo?.canLink === true}
        onLink={() => setSheet('link')}
      />

      {mySide && open && !started ? <MinPlayersNotice view={view} /> : null}

      <ResultNotices
        hasCard={hasCard}
        view={view}
        roster={roster}
        started={started}
        ended={ended}
        open={open}
        iRun={iRun}
        now={now}
        onSheet={setSheet}
      />

      <SideList
        title={`Van por ${view.home.name}`}
        players={homeList}
        figuraId={r?.figuraEntryId ?? null}
        onOptions={safety ? setPicked : null}
      />
      {view.away ? (
        <SideList
          title={`Van por ${view.away.name}`}
          players={awayList}
          figuraId={r?.figuraEntryId ?? null}
          onOptions={safety ? setPicked : null}
        />
      ) : null}

      {safety && clubNames.length > 0 ? (
        <p className="mt-4 text-center">
          <button type="button" className="rs-link" onClick={() => setNaming(true)}>
            Denunciar un nombre de club
          </button>
        </p>
      ) : null}
      {picked && safety ? (
        <PersonMenuSheet
          person={{ kind: 'entry', ref: picked.entryId, code: match.code }}
          name={picked.nickname}
          safety={safety}
          onClose={() => setPicked(null)}
        />
      ) : null}
      {naming && safety ? (
        <NameReportSheet options={clubNames} safety={safety} onClose={() => setNaming(false)} />
      ) : null}

      {iRunHome && open && !started && !r ? (
        <button
          type="button"
          className="rs-link rs-link--danger mt-6"
          onClick={() => setSheet('cancel')}
        >
          Cancelar partido
        </button>
      ) : null}

      {/* Anotarse: solo los de los dos clubes, antes de la hora. */}
      {mySide && open && !started ? (
        <JoinDock
          view={view}
          mySide={mySide}
          imIn={imIn}
          full={full}
          hasGk={hasGk}
          error={offer ? null : act.error}
          pending={act.pending}
          onJoin={join}
          onLeave={() => setSheet('leave')}
        />
      ) : null}
      <LeaveSheet
        open={sheet === 'leave'}
        onOpenChange={(o) => setSheet(o ? 'leave' : null)}
        guestNames={[]}
        hasBench={false}
        onConfirm={() =>
          act.run(
            () => actions.leaveAction(match.code),
            () => router.refresh(),
          )
        }
      />

      <ClubMatchSheets
        sheet={sheet}
        setSheet={setSheet}
        match={match}
        view={view}
        roster={roster}
        shareUrl={shareUrl}
        challengeUrl={challengeUrl}
        inviteMessage={inviteMessage}
        justCreated={justCreated}
        lastScore={lastScore}
        setLastScore={setLastScore}
        linkInfo={linkInfo}
        actions={actions}
      />
    </main>
  )
}
