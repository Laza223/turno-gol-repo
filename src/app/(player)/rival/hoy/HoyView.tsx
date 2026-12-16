'use client'

import Link from 'next/link'
import { unstable_rethrow, useRouter } from 'next/navigation'
import { startTransition, useState, useTransition, type ReactNode } from 'react'
import { fijoHeading } from '@/modules/rival/fijo-display'
import {
  afterRows,
  fijoPointsLine,
  homeMatchBadge,
  hoyHeadline,
  mainCard,
  quotaSide,
  weekdayDay,
} from '@/modules/rival/hoy-display'
import type { Home, HomeBoardMatch, HomeFijo, HomeMatch } from '@/modules/rival/hoy.types'
import { initialOf, matchdayDayTime, matchdayTitle } from '@/modules/rival/matchday-display'
import type { MatchdayRole } from '@/modules/rival/matchday.schema'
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
import { NicknameSheet } from '../stadium/NicknameSheet'
import { RivalLogo } from '../stadium/RivalLogo'
import { VenueRequestSheet } from './VenueRequestSheet'

type Props = {
  home: Home
  board: HomeBoardMatch[]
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
  const main = mainCard(home)
  const after = afterRows(home, props.board)
  const pending = home.pendingResult

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <RivalLogo />
        <Link href="/configuracion" className="rs-avatar" aria-label="Tu cuenta">
          {initialOf(props.myName)}
        </Link>
      </header>
      <h1 className="sr-only">Hoy</h1>

      {pending ? (
        <section className="rs-pending" aria-label="Falta el resultado">
          <div>
            <b>Falta el resultado</b>
            <span>
              {matchdayDayTime(pending.startsAt).split(' · ')[0]} ·{' '}
              {pending.fijoName ?? pending.tenantName}
            </span>
          </div>
          <Link href={`/rival/p/${pending.code}`}>Cargar</Link>
        </section>
      ) : null}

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
          title={`Falta armar el ${weekdayDay(main.fijo.unarmedAt)}`}
          where={`${main.fijo.tenantName} · ${main.fijo.localTime}`}
          text="Armá la fecha y pasale el link al grupo."
        >
          <Link href={`/rival/armar?fijo=${main.fijo.id}`} className="rs-cta w-full">
            Armar próximo partido
          </Link>
        </Hero>
      ) : null}
      {main.kind === 'empty' ? <EmptyHome {...props} /> : null}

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
  where,
  text,
  children,
}: {
  label: ReactNode
  title: string
  where: string
  text?: string
  children: ReactNode
}) {
  return (
    <section className="rs-hero" aria-label={title}>
      <p className="rs-hero-label">{label}</p>
      <h2 className="rs-hero-title">{title}</h2>
      <p className="rs-hero-where">{where}</p>
      {text ? <p className="rs-hero-text">{text}</p> : null}
      {children}
    </section>
  )
}

/** El partido más próximo, con el "Voy" a un toque. */
function MatchCard({ match, ...props }: Props & { match: HomeMatch }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startAction] = useTransition()
  const [askCard, setAskCard] = useState<MatchdayRole | null>(null)
  const [profileRole, setProfileRole] = useState<MatchdayRole | null>(null)

  const href = `/rival/p/${match.code}`
  const lost = match.bookingState === 'lost'
  const full = match.startersCount >= match.maxStarters
  const canJoin = match.myStatus === null && !lost
  const showGk = !full && match.goalkeepersCount < 2
  const side = lost ? null : quotaSide(match)

  function join(role: MatchdayRole) {
    setError(null)
    startAction(async () => {
      try {
        const res = await props.joinAction(match.code, role)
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
    const res = await props.acceptCardAndJoinAction(match.code, role, nickname)
    if (!res.success) return { error: res.error }
    setAskCard(null)
    if (res.askProfile) setProfileRole(role)
    router.refresh()
    return null
  }

  return (
    <>
      <Hero
        label={
          <>
            <span className="rs-badge">{homeMatchBadge(match)}</span>
            {lost || match.moved ? (
              <span className="rs-state">
                <span
                  className={lost ? 'rs-dot rs-dot--red' : 'rs-dot rs-dot--amber'}
                  aria-hidden="true"
                />
                {lost ? 'Turno cancelado' : 'Turno cambiado'}
              </span>
            ) : null}
          </>
        }
        title={hoyHeadline(match.startsAt, props.now)}
        where={`${matchdayTitle(match)} · Fútbol ${match.format}`}
      >
        <p className="rs-hero-quota">
          <span>
            <strong>{match.startersCount}</strong> de {match.maxStarters} van
          </span>
          {side ? <em data-tone={side.tone}>{side.text}</em> : null}
        </p>
        <div className="rs-meter" aria-hidden="true">
          {Array.from({ length: match.maxStarters }, (_, i) => (
            <i key={i} data-on={i < match.startersCount} />
          ))}
        </div>
        {canJoin ? (
          <>
            <div className="flex gap-2">
              <button
                type="button"
                className="rs-cta flex-[3]"
                disabled={pending}
                aria-busy={pending}
                onClick={() => join('field')}
              >
                {full ? 'Voy al banco' : 'Voy'}
              </button>
              {showGk ? (
                <button
                  type="button"
                  className="rs-ghost flex-1"
                  disabled={pending}
                  onClick={() => join('goalkeeper')}
                >
                  Arquero
                </button>
              ) : null}
            </div>
            <Link href={href} className="rs-hero-more">
              Ver partido
            </Link>
          </>
        ) : (
          <Link href={href} className="rs-cta w-full">
            Ver partido
          </Link>
        )}
        {error ? (
          <p role="alert" className="rs-error">
            {error}
          </p>
        ) : null}
      </Hero>
      <NicknameSheet
        open={askCard !== null}
        onOpenChange={(o) => {
          if (!o) setAskCard(null)
        }}
        defaultNickname={props.myName}
        submitLabel={full ? 'Listo, voy al banco' : 'Listo, voy'}
        onSubmit={acceptAndJoin}
      />
      {profileRole ? (
        <ProfileSheet
          role={profileRole}
          onClose={() => setProfileRole(null)}
          setProfileAction={props.setProfileAction}
          skipProfileAction={props.skipProfileAction}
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
        <h2>¿Cuándo sale el próximo?</h2>
        <p>Armá el partido y pasá el link. Cada uno toca «Voy» y sabés cuántos son.</p>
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
          Pedí tu cancha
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
