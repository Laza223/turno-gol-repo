'use client'

import { SlidersHorizontalIcon, WhatsappLogoIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { useDismissibleHint } from '@/hooks/use-dismissible-hint'
import { cn } from '@/lib/utils'
import {
  CLUB_FORMING_DAYS,
  CLUB_OFFICIAL_AT,
  CLUB_ROLE_LABEL,
  clubDayMonth,
  clubShareHref,
  daysUntil,
  formingMeterNote,
} from '@/modules/rival/club-display'
import type { ClubHistoryRow, ClubHomeRow } from '@/modules/rival/club-match.types'
import { matchdayDayTime } from '@/modules/rival/matchday-display'
import type { ClubMember, MyClub, MyClubState } from '@/modules/rival/club.types'
import { DEFAULT_CLUB_LOOK, type ClubLook } from '@/modules/rival/club-visual'
import type {
  CheckClubNameAction,
  LeaveClubAction,
  PauseClubInviteAction,
  RemoveClubMemberAction,
  RenameClubAction,
  RotateClubInviteAction,
  SetClubNumberAction,
  SetClubRoleAction,
} from '../club-actions'
import { ProfileAvatar } from '../stadium/ProfileAvatar'
import { RivalLogo } from '../stadium/RivalLogo'
import { ClubAtmosphere, ClubCrest, ClubKit, ClubMeter, Kicker, LockedCrest } from './ClubArt'
import { ClubMoment } from './ClubMoment'
import {
  ClubLeaveSheet,
  ClubLinkSheet,
  ClubMemberSheet,
  ClubNameSheet,
  ClubNumberSheet,
  ClubSettingsSheet,
  type ClubSettingsStep,
} from './ClubSheets'
import { NameReportSheet, type SafetyActions } from '../safety/PersonSheets'

type ClubActions = {
  checkNameAction: CheckClubNameAction
  renameAction: RenameClubAction
  setNumberAction: SetClubNumberAction
  setRoleAction: SetClubRoleAction
  removeAction: RemoveClubMemberAction
  leaveAction: LeaveClubAction
  rotateAction: RotateClubInviteAction
  pauseAction: PauseClubInviteAction
}

type Props = {
  state: MyClubState
  roster: ClubMember[]
  now: Date
  myName: string
  /** Está en la lista de RIVAL: puede fundar. */
  canFound: boolean
  /** El link para fichar completo (solo el capitán). */
  inviteUrl: string | null
  /** Resultados oficiales del club (los últimos 12 meses). */
  history?: ClubHistoryRow[]
  /** Los partidos del club que vienen y los resultados para cargar o confirmar. */
  matches?: ClubHomeRow[]
  /** Puede armar un partido de club (capitán o subcapitán, oficial con 5 o más, en la lista). */
  canArmMatch?: boolean
  /** Bloquear y denunciar (Sprint 4). */
  safety?: SafetyActions | undefined
  actions: ClubActions
}

/** El switch de arriba de Equipos: Mis Fijos | Mi Club. */
export function TeamsSwitch({ current }: { current: 'fijos' | 'club' }) {
  return (
    <nav className="rc-switch" aria-label="Equipos">
      <Link href="/rival/equipos?ver=fijos" aria-current={current === 'fijos' ? 'page' : undefined}>
        Mis Fijos
      </Link>
      <Link href="/rival/club" aria-current={current === 'club' ? 'page' : undefined}>
        Mi Club
      </Link>
    </nav>
  )
}

function TopBar({ myName }: { myName: string }) {
  return (
    <header className="rs-top">
      <RivalLogo />
      <ProfileAvatar name={myName} />
    </header>
  )
}

/** Mi Club (maquetas 3A, 3E, 3G y g6). */
export function ClubView(props: Props) {
  const { club } = props.state
  return club ? <ClubHome {...props} club={club} /> : <NoClub {...props} />
}

const SAMPLE_LOOK: ClubLook = { ...DEFAULT_CLUB_LOOK, initials: 'DP' }

function NoClub({ state, now, myName, canFound }: Props) {
  // Esperas: irse de un club oficial (7 días) o de uno fundado (30). Las dos frenan fundar.
  const waits = [state.transferUntil, state.foundUntil].filter((d): d is Date => d !== null)
  const until = waits.length ? new Date(Math.max(...waits.map((d) => d.getTime()))) : null
  const days = until ? daysUntil(until, now) : 0
  const canJoin = state.transferUntil === null

  if (until && (canFound || !canJoin)) {
    // Sin la lista no se funda: la única espera que importa es la del pase.
    const shown = canFound ? until : (state.transferUntil ?? until)
    const shownDays = canFound ? days : daysUntil(shown, now)
    return (
      <main className="rs-screen rc-screen">
        <ClubAtmosphere tone="neutral" />
        <TopBar myName={myName} />
        <TeamsSwitch current="club" />
        <div className="rc-hero rc-hero--short">
          <LockedCrest size={170} />
        </div>
        <Kicker tone="amber">{canFound ? 'Fundar · en espera' : 'Pase en espera'}</Kicker>
        <h1 className="rc-mega rc-mega--m">
          {canFound
            ? `Podés fundar otro el ${clubDayMonth(shown)}`
            : `Tu pase se habilita el ${clubDayMonth(shown)}`}
        </h1>
        <div className="rc-big-count">
          <b>{shownDays}</b>
          <span>
            {shownDays === 1 ? 'día' : 'días'}
            {canFound ? null : <small>Saliste de un club oficial.</small>}
          </span>
        </div>
        <p className="rc-fine rc-center">
          {canJoin
            ? 'Mientras tanto podés fichar en otro club. Pedile el link al capitán.'
            : canFound
              ? `Para fichar en otro club, desde el ${clubDayMonth(state.transferUntil ?? until)}.`
              : 'Ese día pedile el link al capitán y fichás con tu número.'}
        </p>
      </main>
    )
  }

  return (
    <main className="rs-screen rc-screen">
      <ClubAtmosphere look={SAMPLE_LOOK} />
      <TopBar myName={myName} />
      <TeamsSwitch current="club" />
      <div className="rc-hero">
        <ClubCrest look={SAMPLE_LOOK} size={170} className="rc-glow" />
        <ClubKit look={SAMPLE_LOOK} number={10} size={150} className="rc-glow" />
      </div>
      <h1 className="rc-mega rc-mega--m">Fundá tu club</h1>
      <p className="rc-lead">
        Un club es para jugarle a otros clubes. Tu grupo de siempre sigue en Mis Fijos.
      </p>
      <p className="rc-lead">
        Nombre, escudo, camiseta y tu número. Después juntá {CLUB_OFFICIAL_AT} fichados en{' '}
        {CLUB_FORMING_DAYS} días: ahí el club es oficial. Si no llegan, se cierra.
      </p>
      {canFound ? (
        <Link href="/rival/club/fundar" className="rs-cta mt-5 w-full">
          Fundar club
        </Link>
      ) : null}
      <p className="rc-fine rc-center">¿Ya hay uno? Pedile el link al capitán.</p>
    </main>
  )
}

/** El festejo de club oficial, una sola vez, en los 7 días siguientes a llegar a 5. */
function useOfficialMoment(club: MyClub, now: Date): [boolean, () => void] {
  const { dismissed, dismiss } = useDismissibleHint(`rival-club-official-${club.id}`)
  const recent =
    club.activatedAt !== null && now.getTime() - club.activatedAt.getTime() <= 7 * 86_400_000
  return [recent && !dismissed, dismiss]
}

function ClubHome({
  club,
  roster,
  now,
  myName,
  inviteUrl,
  actions,
  history = [],
  matches = [],
  canArmMatch = false,
  safety,
}: Props & { club: MyClub }) {
  const [naming, setNaming] = useState(false)
  const [step, setStep] = useState<ClubSettingsStep | null>(null)
  const [member, setMember] = useState<ClubMember | null>(null)
  const [moment, closeMoment] = useOfficialMoment(club, now)
  const captain = club.myRole === 'captain'
  const me = roster.find((m) => m.isMe) ?? null
  const official = club.state === 'official'
  const settingsRef = useRef<HTMLButtonElement | null>(null)
  // Las hojas hijas se abren desde Ajustes, que ya no está: el foco vuelve al botón de Ajustes.
  const close = () => {
    setStep(null)
    requestAnimationFrame(() => settingsRef.current?.focus())
  }
  const back = () => setStep('main')

  if (moment) {
    return (
      <ClubMoment
        name={club.name}
        look={club.look}
        moment={{ kind: 'official', members: club.members }}
        now={now}
        onClose={closeMoment}
      />
    )
  }

  return (
    <main className="rs-screen rc-screen">
      <ClubAtmosphere look={club.look} tone={official ? 'club' : 'dim'} />
      <TopBar myName={myName} />
      <TeamsSwitch current="club" />
      <div className="rc-clubhead">
        <ClubCrest look={club.look} size={96} className="rc-glow" />
        <div>
          <h1>{club.name}</h1>
          <p data-tone={official ? 'gold' : undefined}>
            {official ? `★ Club oficial · ${club.members} jugadores` : 'En formación'}
            {club.homeTenantName ? (
              <>
                <br />
                <span style={{ color: 'var(--rs-secondary)' }}>
                  Locales en {club.homeTenantName}
                </span>
              </>
            ) : null}
          </p>
        </div>
        <button
          type="button"
          className="rs-icon-btn self-start"
          ref={settingsRef}
          aria-label="Ajustes del club"
          onClick={() => setStep('main')}
        >
          <SlidersHorizontalIcon aria-hidden="true" />
        </button>
      </div>

      {official ? null : (
        <div className="rc-pcard">
          <p className="rc-count">
            <span>
              <b>{club.members}</b> de {CLUB_OFFICIAL_AT} fichados
            </span>
            <span data-tone={club.members === CLUB_OFFICIAL_AT - 1 ? 'pitch' : 'amber'}>
              {formingMeterNote(club.members, club.createdAt, now)}
            </span>
          </p>
          <ClubMeter total={CLUB_OFFICIAL_AT} on={club.members} />
        </div>
      )}

      {matches.length > 0 ? <ClubMatches rows={matches} /> : null}

      {captain && inviteUrl && !club.invite?.paused ? (
        <a
          href={clubShareHref(club.name, inviteUrl)}
          target="_blank"
          rel="noopener noreferrer"
          // Ya oficial lo principal es armar un partido.
          className={cn('mt-4 w-full', official ? 'rs-ghost' : 'rs-cta')}
        >
          <WhatsappLogoIcon className="size-6" aria-hidden="true" />
          Pasar link para fichar
        </a>
      ) : null}

      {captain && club.invite?.paused ? (
        <button type="button" className="rs-ghost mt-4 w-full" onClick={() => setStep('link')}>
          El link para fichar está pausado · Activarlo
        </button>
      ) : null}

      {canArmMatch ? (
        <Link href="/rival/armar?club=1" className="rs-cta mt-4 w-full">
          Armar partido del club
        </Link>
      ) : null}

      {history.length > 0 ? <OfficialHistory rows={history} /> : null}

      <h2 className="rs-section">Plantel</h2>
      <ul>
        {roster.map((m) => {
          const tags = [m.isMe ? 'Vos' : null, CLUB_ROLE_LABEL[m.role] || null].filter(Boolean)
          return (
            <li key={m.memberId} className="rs-member">
              <span className="rc-num" aria-label={`Número ${m.number}`}>
                {m.number}
              </span>
              <b>
                {m.nickname}
                {tags.length > 0 ? <small>{tags.join(' · ')}</small> : null}
              </b>
              {(captain || safety) && !m.isMe ? (
                <button
                  type="button"
                  className="rs-icon-btn"
                  aria-label={`Opciones de ${m.nickname}`}
                  onClick={() => setMember(m)}
                >
                  <span aria-hidden="true">···</span>
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
      <p className="rs-hint">
        {captain
          ? 'Para sumar a alguien, pasale el link para fichar. Con ese link elige su número y queda en el plantel.'
          : 'Para sumar a alguien, pedile el link para fichar al capitán.'}
      </p>
      {safety && !captain ? (
        <p className="mt-2 text-center">
          <button type="button" className="rs-link" onClick={() => setNaming(true)}>
            Denunciar el nombre del club
          </button>
        </p>
      ) : null}
      {naming && safety ? (
        <NameReportSheet
          options={[
            {
              label: 'Denunciar el nombre',
              name: club.name,
              target: { kind: 'club', ref: club.id, code: null },
            },
          ]}
          safety={safety}
          onClose={() => setNaming(false)}
        />
      ) : null}

      {step === 'main' ? <ClubSettingsSheet club={club} onClose={close} onStep={setStep} /> : null}
      {step === 'name' ? (
        <ClubNameSheet
          club={club}
          now={now}
          onBack={back}
          onClose={close}
          renameAction={actions.renameAction}
          checkAction={actions.checkNameAction}
        />
      ) : null}
      {step === 'link' && inviteUrl ? (
        <ClubLinkSheet
          club={club}
          url={inviteUrl}
          onBack={back}
          onClose={close}
          rotateAction={actions.rotateAction}
          pauseAction={actions.pauseAction}
        />
      ) : null}
      {step === 'number' ? (
        <ClubNumberSheet
          club={club}
          roster={roster}
          nickname={me?.nickname ?? myName}
          onBack={back}
          onClose={close}
          setNumberAction={actions.setNumberAction}
        />
      ) : null}
      {step === 'leave' ? (
        <ClubLeaveSheet
          club={club}
          roster={roster}
          onBack={back}
          onClose={close}
          leaveAction={actions.leaveAction}
        />
      ) : null}
      {member ? (
        <ClubMemberSheet
          club={club}
          member={member}
          me={me}
          onClose={() => setMember(null)}
          setRoleAction={actions.setRoleAction}
          removeAction={actions.removeAction}
          safety={safety}
        />
      ) : null}
    </main>
  )
}

const CLUB_ROW_NOTE: Record<ClubHomeRow['kind'], string | null> = {
  match: null,
  playing: 'Se está jugando',
  load: 'Falta cargar el resultado',
  confirm: 'Confirmá el resultado',
}

/** Lo que viene y lo que falta cerrar: para quien no está en la lista de RIVAL, no hay otro lugar. */
function ClubMatches({ rows }: { rows: ClubHomeRow[] }) {
  return (
    <ul className="mt-4" aria-label="Partidos del club">
      {rows.map((r) => {
        const lost = r.bookingState === 'lost'
        const note = lost ? 'Turno cancelado' : CLUB_ROW_NOTE[r.kind]
        return (
          <li key={r.code}>
            <Link href={`/rival/p/${r.code}`} className="rs-fijo-card">
              <span>
                <b>{matchdayDayTime(r.startsAt)}</b>
                <small>
                  {r.away ? `${r.home.name} vs ${r.away.name}` : 'Falta rival'} · {r.tenantName}
                </small>
                {note ? <em data-pending={lost || r.kind !== 'playing'}>{note}</em> : null}
              </span>
              <i aria-hidden="true">›</i>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

const HISTORY_DATE = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'short',
  timeZone: 'America/Argentina/Buenos_Aires',
})

/** Historial oficial (maqueta 3H): solo resultados confirmados por los dos clubes con turno. */
function OfficialHistory({ rows }: { rows: ClubHistoryRow[] }) {
  return (
    <>
      <h2 className="rs-section">Historial oficial</h2>
      <ul>
        {rows.map((r) => (
          <li key={r.code}>
            <Link href={`/rival/p/${r.code}`} className="rs-member">
              <ClubCrest look={r.rival.look} size={36} />
              <b>
                {r.rival.name}
                <small>{HISTORY_DATE.format(r.startsAt)}</small>
              </b>
              <span className="rc-score" aria-label={`${r.myScore} a ${r.rivalScore}`}>
                {`${r.myScore}-${r.rivalScore}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
