'use client'

import Link from 'next/link'
import { unstable_rethrow, useRouter } from 'next/navigation'
import { startTransition, useState, useTransition } from 'react'
import {
  CLUB_MAX_MEMBERS,
  CLUB_OFFICIAL_AT,
  clubDayMonth,
  daysUntil,
  firstFreeNumber,
} from '@/modules/rival/club-display'
import type { ClubInvite, JoinResult } from '@/modules/rival/club.types'
import type { ClubLook } from '@/modules/rival/club-visual'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { JoinClubAction } from '../../club-actions'
import {
  ClubAtmosphere,
  ClubCrest,
  ClubKit,
  ClubMeter,
  Kicker,
  LockedCrest,
} from '../../club/ClubArt'
import { ClubMoment } from '../../club/ClubMoment'
import { NumberPicker } from '../../club/ClubPickers'
import type { AcceptCardAction } from '../../matchday-actions'
import { NicknameSheet } from '../../stadium/NicknameSheet'
import { BackLink } from '../../stadium/BackLink'
import { RivalLogo } from '../../stadium/RivalLogo'

export type FicharViewState =
  /** `gate`: el botón que abre el ingreso de RIVAL (crea la cuenta y vuelve a este link). */
  | { kind: 'login'; gate: React.ReactNode }
  | { kind: 'broken' }
  | {
      kind: 'other'
      invite: ClubInvite
      other: { name: string; look: ClubLook; official: boolean }
    }
  | { kind: 'wait'; invite: ClubInvite; until: Date }
  | { kind: 'full'; invite: ClubInvite }
  | {
      kind: 'pick'
      invite: ClubInvite
      token: string
      needsCard: boolean
      nickname: string
      joinAction: JoinClubAction
      acceptAction: AcceptCardAction
    }

function leftAgo(days: number): string {
  if (days <= 0) return 'Saliste hoy de un club oficial.'
  return `Saliste de un club oficial hace ${days} ${days === 1 ? 'día' : 'días'}.`
}

/** Los 7 días del pase, en segmentos. */
const TRANSFER_DAYS = 7

function Shell({
  look,
  tone,
  children,
  cta,
}: {
  look?: ClubLook | null
  tone?: 'club' | 'dim' | 'neutral'
  children: React.ReactNode
  cta: React.ReactNode
}) {
  return (
    <main className="rs-screen rc-screen">
      <ClubAtmosphere look={look ?? null} tone={tone ?? (look ? 'club' : 'neutral')} />
      <header className="rs-top">
        <div className="flex items-center gap-2">
          <BackLink />
          <RivalLogo />
        </div>
      </header>
      {children}
      <div className="rs-dock">{cta}</div>
    </main>
  )
}

/** El link para fichar (maquetas i1 a i6) y los festejos de después (m2 y m3). */
export function FicharView({ view, now }: { view: FicharViewState; now: Date }) {
  if (view.kind === 'login') {
    return (
      <Shell cta={view.gate}>
        <div className="rc-hero rc-hero--short">
          <LockedCrest size={180} />
        </div>
        <Kicker tone="neutral">Fichaje</Kicker>
        <h1 className="rc-mega rc-mega--m">Te pasaron un link para fichar</h1>
        <p className="rc-lead">
          Entrá para ver qué club es y elegir tu número. Si no tenés cuenta, se crea ahí.
        </p>
        <p className="rc-fine rc-center">RIVAL es para mayores de 18.</p>
      </Shell>
    )
  }

  if (view.kind === 'broken') {
    return (
      <Shell
        cta={
          <Link href="/rival" className="rs-cta">
            Ir a RIVAL
          </Link>
        }
      >
        <div className="rc-hero rc-hero--short">
          <LockedCrest size={180} />
        </div>
        <Kicker tone="neutral">Link vencido</Kicker>
        <h1 className="rc-mega rc-mega--m">Este link ya no anda</h1>
        <p className="rc-lead">
          Puede que el capitán lo haya pausado o cambiado. Pedile el de ahora.
        </p>
      </Shell>
    )
  }

  if (view.kind === 'other') {
    const { invite, other } = view
    return (
      <Shell
        look={invite.look}
        tone="dim"
        cta={
          <Link href="/rival/club" className="rs-cta">
            Ver mi club
          </Link>
        }
      >
        <div className="rc-duo">
          <figure>
            <ClubCrest look={other.look} size={130} className="rc-glow" />
            <figcaption>
              <b>{other.name}</b>
              Tu club
            </figcaption>
          </figure>
          <span className="rc-arrow" aria-hidden="true">
            →
          </span>
          <figure data-off="true">
            <ClubCrest look={invite.look} size={110} />
            <figcaption>
              <b>{invite.name}</b>
            </figcaption>
          </figure>
        </div>
        <Kicker tone="amber">Un club a la vez</Kicker>
        <h1 className="rc-mega rc-mega--s">Ya jugás en {other.name}</h1>
        <p className="rc-lead">
          Para fichar en {invite.name}, primero tenés que salir de {other.name}.
          {other.official ? (
            <>
              {' '}
              Como es oficial, después esperás <b>7 días</b>.
            </>
          ) : null}
        </p>
      </Shell>
    )
  }

  if (view.kind === 'wait') {
    const { invite, until } = view
    const days = daysUntil(until, now)
    return (
      <Shell
        look={invite.look}
        tone="dim"
        cta={
          <Link href="/rival/equipos" className="rs-cta">
            Ver mis equipos
          </Link>
        }
      >
        <div className="rc-hero rc-hero--short">
          <ClubCrest look={invite.look} size={150} className="rc-glow" />
        </div>
        <Kicker tone="amber">Pase en espera</Kicker>
        <h1 className="rc-mega rc-mega--s">Tu pase se habilita el {clubDayMonth(until)}</h1>
        <div className="rc-big-count">
          <b>{days}</b>
          <span>
            {days === 1 ? 'día' : 'días'}
            <small>{leftAgo(TRANSFER_DAYS - days)}</small>
          </span>
        </div>
        <ClubMeter total={TRANSFER_DAYS} on={TRANSFER_DAYS - days} tone="amber" />
        <p className="rc-fine rc-center">
          Guardá este link. Ese día entrás y fichás con tu número.
        </p>
      </Shell>
    )
  }

  if (view.kind === 'full') {
    const { invite } = view
    return (
      <Shell
        look={invite.look}
        cta={
          <Link href="/rival" className="rs-cta">
            Ir a RIVAL
          </Link>
        }
      >
        <div className="rc-hero rc-hero--short">
          <ClubCrest look={invite.look} size={160} className="rc-glow" />
        </div>
        <Kicker tone="neutral">
          {CLUB_MAX_MEMBERS} de {CLUB_MAX_MEMBERS}
        </Kicker>
        <h1 className="rc-mega rc-mega--m">Plantel completo</h1>
        <p className="rc-lead">
          {invite.name} ya tiene {CLUB_MAX_MEMBERS} jugadores, el máximo de un club. Si se libera un
          lugar, el link vuelve a andar.
        </p>
      </Shell>
    )
  }

  return <PickNumber {...view} now={now} />
}

function PickNumber({
  invite,
  token,
  needsCard,
  nickname: initialNick,
  joinAction,
  acceptAction,
  now,
}: Extract<FicharViewState, { kind: 'pick' }> & { now: Date }) {
  const router = useRouter()
  const [number, setNumber] = useState<number | null>(() => firstFreeNumber(invite.takenNumbers))
  const [nickname, setNickname] = useState(initialNick)
  const [nickOpen, setNickOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const [done, setDone] = useState<(JoinResult & { number: number }) | null>(null)

  async function join(): Promise<string | null> {
    if (number === null) return 'Elegí tu número.'
    const res = await joinAction(token, number)
    if (!res.success) return res.error
    startTransition(() =>
      setDone({ clubId: res.clubId, activated: res.activated, members: res.members, number }),
    )
    return null
  }

  function submit() {
    setError(null)
    if (needsCard) {
      setNickOpen(true)
      return
    }
    start(async () => {
      try {
        const err = await join()
        if (err) startTransition(() => setError(err))
      } catch (e) {
        unstable_rethrow(e)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  if (done) {
    return (
      <ClubMoment
        name={invite.name}
        look={invite.look}
        moment={
          done.activated
            ? { kind: 'official', members: done.members }
            : { kind: 'signed', number: done.number, nickname, members: done.members }
        }
        now={now}
        onClose={() => {
          if (done.activated) {
            // El festejo de oficial ya se vio acá: Mi Club no lo repite.
            try {
              localStorage.setItem(`rival-club-official-${done.clubId}`, '1')
            } catch {
              // Sin almacenamiento: Mi Club lo vuelve a mostrar una vez, nada más.
            }
          }
          router.push('/rival/club')
          router.refresh()
        }}
      />
    )
  }

  const state =
    invite.state === 'official'
      ? `★ Club oficial · ${invite.members} jugadores`
      : `En formación · ${invite.members} de ${CLUB_OFFICIAL_AT}`

  return (
    <Shell
      look={invite.look}
      cta={
        <button
          type="button"
          className="rs-cta"
          disabled={number === null || pending}
          aria-busy={pending}
          onClick={submit}
        >
          {pending ? 'Fichando…' : number === null ? 'Elegí tu número' : `Fichar con el ${number}`}
        </button>
      }
    >
      <div className="rc-hero rc-hero--short">
        <ClubCrest look={invite.look} size={150} className="rc-glow" />
        <ClubKit
          look={invite.look}
          number={number}
          nickname={nickname}
          size={130}
          className="rc-glow"
        />
      </div>
      <Kicker tone="neutral">{state}</Kicker>
      <h1 className="rc-mega rc-mega--s">
        Te quieren en <em>{invite.name}</em>
      </h1>
      <NumberPicker value={number} onChange={setNumber} taken={invite.takenNumbers} />
      <p className="rc-fine rc-center">
        Se juega en un solo club a la vez. Si después te vas de un club oficial, esperás 7 días para
        fichar en otro. Tus Fijos no cambian.
      </p>
      {error ? (
        <p role="alert" className="rs-error">
          {error}
        </p>
      ) : null}
      <NicknameSheet
        open={nickOpen}
        onOpenChange={setNickOpen}
        defaultNickname={nickname}
        title="¿Cómo te dicen en la cancha?"
        description="Así te ven los del club."
        submitLabel={number === null ? 'Fichar' : `Fichar con el ${number}`}
        onSubmit={async (nick) => {
          const accepted = await acceptAction(nick)
          if (!accepted.success) return { error: accepted.error }
          setNickname(nick)
          const err = await join()
          if (err) return { error: err }
          setNickOpen(false)
          return null
        }}
      />
    </Shell>
  )
}
