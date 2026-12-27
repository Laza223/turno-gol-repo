'use client'

import Link from 'next/link'
import { unstable_rethrow, useRouter } from 'next/navigation'
import { startTransition, useState, useTransition, type ReactNode } from 'react'
import { fijoHeading } from '@/modules/rival/fijo-display'
import {
  afterRows,
  clubMatches,
  fijoPointsLine,
  homeMatchBadge,
  homeMatchState,
  hoyHeadline,
  mainCard,
  myPlaceLine,
  quotaSide,
  weekdayDay,
} from '@/modules/rival/hoy-display'
import type { ClubHomeRow } from '@/modules/rival/club-match.types'
import type { Home, HomeBoardMatch, HomeFijo, HomeMatch } from '@/modules/rival/hoy.types'
import { fijoNameFor, matchdayDayTime, matchdayTitle } from '@/modules/rival/matchday-display'
import type { MatchdayRole } from '@/modules/rival/matchday.schema'
import { hoySearches } from '@/modules/rival/search-display'
import type { SearchListItem } from '@/modules/rival/search.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { RequestVenueAction } from '../hoy-actions'
import type {
  AcceptCardAction,
  AcceptCardAndJoinAction,
  JoinMatchdayAction,
  SetProfileAction,
  SkipProfileAction,
} from '../matchday-actions'
import { ProfileSheet } from '../cancha/[code]/matchday/ProfileSheet'
import { SearchRows } from '../search/SearchRows'
import { NicknameSheet } from '../stadium/NicknameSheet'
import { RivalLogo } from '../stadium/RivalLogo'
import { VenueRequestSheet } from './VenueRequestSheet'

type Props = {
  home: Home
  board: HomeBoardMatch[]
  /** Lo de mi club: partidos que vienen y resultados para cargar o confirmar. */
  club?: ClubHomeRow[]
  /** Avisos "Se busca" (entrega 6). Sin avisos, el bloque no existe. */
  searches?: SearchListItem[]
  /** Los avisos a los que me postulé y siguen esperando respuesta. */
  applied?: SearchListItem[]
  now: Date
  myName: string
  joinAction: JoinMatchdayAction
  acceptCardAndJoinAction: AcceptCardAndJoinAction
  acceptCardAction: AcceptCardAction
  setProfileAction: SetProfileAction
  skipProfileAction: SkipProfileAction
  requestVenueAction: RequestVenueAction
}

/** Hoy (maquetas 2A a 2E): lo pendiente, el próximo partido, lo que sigue y mis equipos. */
export function HoyView(props: Props) {
  const { home, now } = props
  const club = props.club ?? []
  const main = mainCard(home, props.board, club)
  const after = afterRows(home, props.board, main)
  const clubAfter = clubMatches(club).filter((r) => main.kind !== 'club' || r !== main.club)
  const pending = home.pendingResult
  const applied = props.applied ?? []
  const appliedTo = applied.map((a) => a.href)
  // Lo que ya está en "Te postulaste" no se repite abajo.
  const wanted = hoySearches(
    (props.searches ?? []).filter((s) => !appliedTo.includes(s.href)),
    now,
  )

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <RivalLogo />
        <div className="flex items-center gap-2">
          <Link href="/mis-reservas" className="rs-ghost">
            Reservas
          </Link>
          <Link href="/rival/armar" className="rs-ghost rs-ghost--green">
            + Armar
          </Link>
        </div>
      </header>
      <h1 className="sr-only">Hoy</h1>

      {home.canceled.map((m) => (
        <section key={m.code} className="rs-pending rs-pending--bad" aria-label="Partido cancelado">
          <div>
            <b>Se canceló el partido</b>
            <span>
              {matchdayDayTime(m.startsAt)} · {fijoNameFor(m) ?? m.tenantName}
            </span>
          </div>
          <Link href={`/rival/p/${m.code}`}>Ver</Link>
        </section>
      ))}

      {pending ? (
        <section className="rs-pending" aria-label="Falta el resultado">
          <div>
            <b>Falta el resultado</b>
            <span>
              {matchdayDayTime(pending.startsAt).split(' · ')[0]} ·{' '}
              {fijoNameFor(pending) ?? pending.tenantName}
            </span>
          </div>
          <Link href={`/rival/p/${pending.code}`}>Cargar</Link>
        </section>
      ) : null}

      {club
        .filter((r) => r.kind === 'load' || r.kind === 'confirm')
        .map((r) => (
          <section key={r.code} className="rs-pending" aria-label="Partido de club">
            <div>
              <b>
                {r.kind === 'load'
                  ? 'Cargá el resultado del club'
                  : 'Confirmá el resultado del club'}
              </b>
              <span className="block">
                {r.away ? `${r.home.name} vs ${r.away.name}` : r.home.name}
              </span>
              <span className="block">{matchdayDayTime(r.startsAt).split(' · ')[0]}</span>
            </div>
            <Link href={`/rival/p/${r.code}`}>{r.kind === 'load' ? 'Cargar' : 'Confirmar'}</Link>
          </section>
        ))}

      {main.kind === 'match' ? <MatchCard match={main.match} {...props} /> : null}
      {main.kind === 'booking' ? (
        <Hero
          label={
            <span className="rs-state">
              <span className="rs-dot" aria-hidden="true" />
              Turno reservado
            </span>
          }
          title={hoyHeadline(main.booking.startsAt, now)}
          where={`${main.booking.tenantName} · ${main.booking.courtName} · Fútbol ${main.booking.format}`}
          text="Ya tenés la cancha. Armá el partido y pasá el link para que se anoten."
        >
          <Link href={`/rival/armar?reserva=${main.booking.bookingId}`} className="rs-cta w-full">
            Armar partido
          </Link>
        </Hero>
      ) : null}
      {main.kind === 'fijo' ? (
        <Hero
          label={<span className="rs-badge">{fijoHeading(main.fijo).title}</span>}
          title={`Falta armar el ${weekdayDay(main.startsAt)}`}
          where={`${main.fijo.tenantName} · ${main.fijo.localTime}`}
          text="Armá la fecha y pasale el link al grupo."
        >
          <Link href={`/rival/armar?fijo=${main.fijo.id}`} className="rs-cta w-full">
            Armar próximo partido
          </Link>
        </Hero>
      ) : null}
      {main.kind === 'club' ? <ClubCard row={main.club} now={now} /> : null}
      {main.kind === 'board' ? (
        <Hero
          label={<span className="rs-badge">Partido abierto</span>}
          title={hoyHeadline(main.startsAt, now)}
          where={main.board.tenantName}
        >
          <p className="rs-hero-mine">
            {main.board.pending ? 'Pedido enviado: falta que te acepten' : 'Vas'}
          </p>
          <Link href={`/rival/partido/${main.board.id}`} className="rs-cta w-full">
            Ver partido
          </Link>
        </Hero>
      ) : null}
      {main.kind === 'empty' ? <EmptyHome {...props} /> : null}

      {applied.length > 0 ? (
        <section aria-labelledby="hoy-applied">
          <h2 id="hoy-applied" className="rs-section">
            Te postulaste
          </h2>
          <SearchRows items={applied} now={now} withDay />
        </section>
      ) : null}

      {wanted ? (
        <section aria-labelledby="hoy-wanted">
          <h2 id="hoy-wanted" className="rs-section">
            {wanted.title}
          </h2>
          <SearchRows items={wanted.items} now={now} withDay={wanted.title === 'Se busca'} />
          <Link href="/rival/avisos" className="rs-hero-more">
            Ver todos los avisos
          </Link>
        </section>
      ) : null}

      {after.length > 0 ? (
        <section aria-labelledby="hoy-after">
          <h2 id="hoy-after" className="rs-section">
            Después
          </h2>
          <ul>
            {after.map((row) => (
              <li key={row.href}>
                <Link href={row.href} className="rs-fijo-card">
                  <span>
                    <b>{matchdayDayTime(row.startsAt)}</b>
                    <small>{row.detail}</small>
                    <em data-pending={row.pending}>{row.note}</em>
                  </span>
                  <i aria-hidden="true">›</i>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {clubAfter.length > 0 ? (
        <section aria-labelledby="hoy-club">
          <h2 id="hoy-club" className="rs-section">
            Partidos de club
          </h2>
          <ul>
            {clubAfter.map((r) => (
              <li key={r.code}>
                <Link href={`/rival/p/${r.code}`} className="rs-fijo-card">
                  <span>
                    <b>{clubTeams(r)}</b>
                    <small>{`${matchdayDayTime(r.startsAt)} · ${r.tenantName}`}</small>
                    <ClubTurnState row={r} />
                  </span>
                  <i aria-hidden="true">›</i>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {home.fijos.length > 0 ? (
        <section aria-labelledby="hoy-teams">
          <h2 id="hoy-teams" className="rs-section">
            Mis equipos
          </h2>
          <ul>
            {home.fijos.map((f) => (
              <li key={f.id}>
                <TeamRow fijo={f} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  )
}

const clubTeams = (r: ClubHomeRow) =>
  r.away ? `${r.home.name} vs ${r.away.name}` : `${r.home.name} · Falta rival`

function StateDot({ label, tone }: { label: string; tone: 'red' | 'amber' | 'ok' }) {
  return (
    <span className="rs-state" data-tone={tone}>
      <span className={tone === 'ok' ? 'rs-dot' : `rs-dot rs-dot--${tone}`} aria-hidden="true" />
      {label}
    </span>
  )
}

function ClubTurnState({ row }: { row: ClubHomeRow }) {
  if (row.kind === 'playing') return <StateDot label="Se está jugando" tone="ok" />
  return row.bookingState === 'lost' ? <StateDot label="Turno cancelado" tone="red" /> : null
}

/** El partido de mi club, cuando es lo más próximo que tengo. */
function ClubCard({ row, now }: { row: ClubHomeRow; now: Date }) {
  const lost = row.bookingState === 'lost'
  return (
    <Hero
      label={
        <>
          <span className="rs-badge">Partido de club</span>
          {lost ? null : <ClubTurnState row={row} />}
        </>
      }
      title={hoyHeadline(row.startsAt, now)}
      lost={lost}
      where={`${clubTeams(row)} · ${row.tenantName}`}
    >
      <Link href={`/rival/p/${row.code}`} className="rs-cta w-full">
        Ver partido
      </Link>
    </Hero>
  )
}

function TeamRow({ fijo }: { fijo: HomeFijo }) {
  const { title, subtitle } = fijoHeading(fijo)
  const ranked = fijo.rank !== null && fijo.dates > 0
  return (
    <Link href={`/rival/fijos/${fijo.id}`} className="rs-fijo-card">
      <span className="rs-team">
        {ranked ? <strong className="rs-rank">{fijo.rank}.º</strong> : null}
        <span>
          <b>{title}</b>
          <small>{ranked ? fijoPointsLine(fijo) : subtitle}</small>
        </span>
      </span>
      <i aria-hidden="true">›</i>
    </Link>
  )
}

/** La tarjeta principal: el fondo con el ícono, el título grande y lo que toca hacer. */
function Hero({
  label,
  title,
  lost = false,
  where,
  text,
  children,
}: {
  label: ReactNode
  title: string
  /** El complejo canceló el turno: eso es lo que se lee primero, con el horario tachado. */
  lost?: boolean
  where: string
  text?: string
  children: ReactNode
}) {
  return (
    <section className="rs-hero" aria-label={lost ? `Turno cancelado, ${title}` : title}>
      <p className="rs-hero-label">{label}</p>
      {lost ? (
        <h2 className="rs-hero-title rs-hero-title--lost">
          Turno cancelado <s>{title}</s>
        </h2>
      ) : (
        <h2 className="rs-hero-title">{title}</h2>
      )}
      <p className="rs-hero-where">{where}</p>
      {text ? <p className="rs-hero-text">{text}</p> : null}
      {children}
    </section>
  )
}

/** El "Voy" desde Hoy: apodo la primera vez y la pregunta de perfil, como en La cancha. */
function useHoyJoin(code: string, props: Props) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startAction] = useTransition()
  const [askCard, setAskCard] = useState<MatchdayRole | null>(null)
  const [profileRole, setProfileRole] = useState<MatchdayRole | null>(null)

  function join(role: MatchdayRole) {
    setError(null)
    startAction(async () => {
      try {
        const res = await props.joinAction(code, role)
        if (res.success) {
          if (res.askProfile) startTransition(() => setProfileRole(role))
          router.refresh()
          return
        }
        startTransition(() => {
          if ('code' in res && res.code === 'welcome_required') setAskCard(role)
          else setError(res.error)
        })
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  async function acceptAndJoin(nickname: string): Promise<{ error: string } | null> {
    const role = askCard ?? 'field'
    const res = await props.acceptCardAndJoinAction(code, role, nickname)
    if (!res.success) return { error: res.error }
    setAskCard(null)
    if (res.askProfile) setProfileRole(role)
    router.refresh()
    return null
  }

  return {
    error,
    pending,
    join,
    acceptAndJoin,
    askingCard: askCard !== null,
    closeCard: () => setAskCard(null),
    profileRole,
    closeProfile: () => setProfileRole(null),
  }
}

/** La etiqueta del partido y, si el complejo tocó el turno, qué pasó. */
function MatchLabel({ match }: { match: HomeMatch }) {
  const state = homeMatchState(match)
  return (
    <>
      <span className="rs-badge">{homeMatchBadge(match)}</span>
      {/* El turno cancelado ya es el título. */}
      {state && match.bookingState !== 'lost' ? <StateDot {...state} /> : null}
    </>
  )
}

function MatchQuota({ match }: { match: HomeMatch }) {
  if (match.bookingState === 'lost') return null
  const side = quotaSide(match)
  return (
    <>
      <p className="rs-hero-quota">
        <span>
          <strong>{match.startersCount}</strong> de {match.maxStarters} van
        </span>
        {match.playing ? null : <em data-tone={side.tone}>{side.text}</em>}
      </p>
      <div className="rs-meter" aria-hidden="true">
        {Array.from({ length: match.maxStarters }, (_, i) => (
          <i key={i} data-on={i < match.startersCount} />
        ))}
      </div>
    </>
  )
}

/** "Voy" y "Voy al arco" para quien todavía no contestó; si no, solo entrar al partido. */
function MatchButtons({
  match,
  pending,
  onJoin,
}: {
  match: HomeMatch
  pending: boolean
  onJoin: (role: MatchdayRole) => void
}) {
  const href = `/rival/p/${match.code}`
  const full = match.startersCount >= match.maxStarters
  if (match.myStatus !== null || match.bookingState === 'lost' || match.playing) {
    const mine = match.bookingState === 'lost' ? null : myPlaceLine(match)
    return (
      <>
        {/* Reemplaza a los botones: es la respuesta a "Voy", ahora y cuando vuelve a entrar. */}
        {mine ? (
          <p className="rs-hero-mine" role="status">
            {mine}
          </p>
        ) : null}
        <Link href={href} className="rs-cta w-full">
          Ver partido
        </Link>
      </>
    )
  }
  return (
    <>
      <div className="flex gap-2">
        <button
          type="button"
          className="rs-cta flex-1"
          disabled={pending}
          aria-busy={pending}
          onClick={() => onJoin('field')}
        >
          {pending ? 'Anotándote…' : full ? 'Voy al banco' : 'Voy'}
        </button>
        {!full && !match.rotatingGoal && match.goalkeepersCount < 2 ? (
          <button
            type="button"
            className="rs-ghost flex-none whitespace-nowrap"
            disabled={pending}
            onClick={() => onJoin('goalkeeper')}
          >
            Voy al arco
          </button>
        ) : null}
      </div>
      <Link href={href} className="rs-hero-more">
        Ver partido
      </Link>
    </>
  )
}

/** El partido más próximo, con el "Voy" a un toque. */
function MatchCard({ match, ...props }: Props & { match: HomeMatch }) {
  const joining = useHoyJoin(match.code, props)
  const full = match.startersCount >= match.maxStarters

  return (
    <>
      <Hero
        label={<MatchLabel match={match} />}
        title={hoyHeadline(match.startsAt, props.now)}
        lost={match.bookingState === 'lost'}
        where={`${matchdayTitle(match)} · Fútbol ${match.format}`}
      >
        <MatchQuota match={match} />
        <MatchButtons match={match} pending={joining.pending} onJoin={joining.join} />
        {joining.error ? (
          <p role="alert" className="rs-error">
            {joining.error}
          </p>
        ) : null}
      </Hero>
      <NicknameSheet
        open={joining.askingCard}
        onOpenChange={(o) => {
          if (!o) joining.closeCard()
        }}
        defaultNickname={props.myName}
        submitLabel={full ? 'Listo, voy al banco' : 'Listo, voy'}
        onSubmit={joining.acceptAndJoin}
      />
      {joining.profileRole ? (
        <ProfileSheet
          skip={{ role: joining.profileRole, action: props.skipProfileAction }}
          onClose={joining.closeProfile}
          setProfileAction={props.setProfileAction}
        />
      ) : null}
    </>
  )
}

/** Sin partido, sin reserva y sin Fijo (maqueta 2E). */
function EmptyHome(props: Props) {
  const [venueOpen, setVenueOpen] = useState(false)
  return (
    <>
      <div className="rs-empty">
        <h2>Todavía no tenés partidos</h2>
        <p>
          Armá el partido y pasá el link: cada uno toca «Voy» y sabés cuántos son. Armarlo no
          reserva la cancha.
        </p>
        <div className="grid gap-2">
          <Link href="/rival/armar" className="rs-cta">
            Armar partido
          </Link>
          <Link href="/explorar" className="rs-ghost">
            Reservar cancha
          </Link>
        </div>
      </div>
      <p className="rs-venue">
        ¿Tu complejo no está en TurnoGol?
        <button type="button" className="rs-text-btn" onClick={() => setVenueOpen(true)}>
          Decinos cuál es
        </button>
      </p>
      {venueOpen ? (
        <VenueRequestSheet
          nickname={props.myName}
          onClose={() => setVenueOpen(false)}
          requestAction={props.requestVenueAction}
          acceptCardAction={props.acceptCardAction}
        />
      ) : null}
    </>
  )
}
