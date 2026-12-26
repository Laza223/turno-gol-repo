'use client'

import { WhatsappLogoIcon } from '@phosphor-icons/react/ssr'
import { useEffect, useRef } from 'react'
import {
  CLUB_FORMING_DAYS,
  CLUB_OFFICIAL_AT,
  daysLeftLabel,
  formingDeadline,
} from '@/modules/rival/club-display'
import type { ClubLook } from '@/modules/rival/club-visual'
import { ClubAtmosphere, ClubCrest, ClubKit, ClubMeter, Kicker } from './ClubArt'

/**
 * Los tres festejos a pantalla completa (maquetas m1, m2 y m3): club fundado, fichaje y club
 * oficial. Es un `<dialog>` nativo abierto con `showModal()`: atrapa el foco, Esc cierra (igual que
 * "Ver el club") y el resto de la página queda inerte.
 */

type Moment =
  | { kind: 'founded'; number: number; createdAt: Date; shareHref: string | null }
  | { kind: 'signed'; number: number; nickname: string; members: number }
  | { kind: 'official'; members: number }

const TITLE_ID = 'rc-moment-title'

export function ClubMoment({
  name,
  look,
  moment,
  now,
  onClose,
}: {
  name: string
  look: ClubLook
  moment: Moment
  now: Date
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement | null>(null)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    closeRef.current?.focus()
    return () => dialog?.close()
  }, [])
  const gold = moment.kind === 'official'

  return (
    <dialog
      ref={ref}
      aria-labelledby={TITLE_ID}
      className="fixed inset-0 z-50 m-0 h-full max-h-none w-full max-w-none overflow-y-auto border-0 p-0"
      style={{ background: 'var(--rs-base)', color: 'var(--rs-text)' }}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      {/* Con dos botones el pie es más alto que el de siempre: sin este lugar tapaba el aviso. */}
      <main
        className="rs-screen rc-screen"
        style={moment.kind === 'founded' ? { paddingBottom: 168 } : undefined}
      >
        <ClubAtmosphere look={look} tone={gold ? 'gold' : 'club'} />
        <MomentHero look={look} moment={moment} />
        {moment.kind === 'founded' ? (
          <Founded name={name} moment={moment} now={now} />
        ) : moment.kind === 'signed' ? (
          <Signed name={name} moment={moment} />
        ) : (
          <Official name={name} members={moment.members} />
        )}
        <div className="rs-dock" style={{ bottom: 0, flexDirection: 'column' }}>
          {moment.kind === 'founded' && moment.shareHref ? (
            <a
              href={moment.shareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-cta w-full"
            >
              <WhatsappLogoIcon className="size-6" aria-hidden="true" />
              Pasar link para fichar
            </a>
          ) : null}
          <button
            type="button"
            ref={closeRef}
            onClick={onClose}
            className={moment.kind === 'founded' ? 'rc-link' : 'rs-cta w-full'}
            style={gold ? { background: 'var(--rs-gold)', color: '#241800' } : undefined}
          >
            Ver el club
          </button>
        </div>
      </main>
    </dialog>
  )
}

function MomentHero({ look, moment }: { look: ClubLook; moment: Moment }) {
  return (
    <div className="rc-hero pt-8">
      {moment.kind === 'signed' ? (
        <ClubKit
          look={look}
          number={moment.number}
          nickname={moment.nickname}
          size={230}
          className="rc-glow rc-pop"
        />
      ) : (
        <ClubCrest
          look={look}
          size={220}
          className={`${moment.kind === 'official' ? 'rc-glow-gold' : 'rc-glow'} rc-pop`}
        />
      )}
    </div>
  )
}

function Founded({
  name,
  moment,
  now,
}: {
  name: string
  moment: Extract<Moment, { kind: 'founded' }>
  now: Date
}) {
  return (
    <>
      <Kicker>Club fundado</Kicker>
      <h1 id={TITLE_ID} className="rc-mega">
        {name}
      </h1>
      <p className="rc-me-line">
        <b>Vos, capitán</b> · con la {moment.number}
      </p>
      <p className="rc-lead mt-4">
        Juntá {CLUB_OFFICIAL_AT} fichados en {CLUB_FORMING_DAYS} días o el club se cierra.
      </p>
      <div className="rc-pcard">
        <p className="rc-count">
          <span>
            <b>1</b> de {CLUB_OFFICIAL_AT} fichados
          </span>
          <span data-tone="amber">{daysLeftLabel(formingDeadline(moment.createdAt), now)}</span>
        </p>
        <ClubMeter total={CLUB_OFFICIAL_AT} on={1} />
      </div>
      <p className="rc-fine rc-center">
        Con {CLUB_OFFICIAL_AT} el club es oficial y puede jugarle a otro. Si se cierra, el nombre
        queda libre.
      </p>
    </>
  )
}

function missingLabel(members: number): string {
  const missing = CLUB_OFFICIAL_AT - members
  return missing === 1 ? 'Falta 1 para ser oficial' : `Faltan ${missing} para ser oficial`
}

function Signed({ name, moment }: { name: string; moment: Extract<Moment, { kind: 'signed' }> }) {
  return (
    <>
      <Kicker>Fichaje</Kicker>
      <h1 id={TITLE_ID} className="rc-mega rc-mega--m">
        Sos el {moment.number} de <em>{name}</em>
      </h1>
      {moment.members < CLUB_OFFICIAL_AT ? (
        <div className="rc-pcard">
          <p className="rc-count">
            <span>
              <b>{moment.members}</b> de {CLUB_OFFICIAL_AT} fichados
            </span>
            <span data-tone="pitch">{missingLabel(moment.members)}</span>
          </p>
          <ClubMeter total={CLUB_OFFICIAL_AT} on={moment.members} />
        </div>
      ) : null}
    </>
  )
}

function Official({ name, members }: { name: string; members: number }) {
  return (
    <>
      <Kicker tone="gold">★ Club oficial</Kicker>
      <h1 id={TITLE_ID} className="rc-mega rc-mega--m">
        {name} <em data-tone="gold">ya es oficial</em>
      </h1>
      <div className="rc-pcard">
        <p className="rc-count">
          <span>
            <b>{Math.min(members, CLUB_OFFICIAL_AT)}</b> de {CLUB_OFFICIAL_AT} fichados
          </span>
          <span data-tone="gold">Completo</span>
        </p>
        <ClubMeter total={CLUB_OFFICIAL_AT} on={CLUB_OFFICIAL_AT} tone="gold" />
      </div>
      <p className="rc-lead mt-4">
        Llegaron a {CLUB_OFFICIAL_AT}. Ya pueden jugarle a otro club por un resultado oficial.
      </p>
    </>
  )
}
