'use client'

import { WhatsappLogoIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { CLUB_OFFICIAL_AT, daysLeftLabel, formingDeadline } from '@/modules/rival/club-display'
import type { ClubLook } from '@/modules/rival/club-visual'
import { ClubAtmosphere, ClubCrest, ClubKit, ClubMeter, Kicker } from './ClubArt'

/**
 * Los tres festejos a pantalla completa (maquetas m1, m2 y m3): club fundado, fichaje y club
 * oficial. Se cierran con el botón de abajo; el foco arranca ahí.
 */

type Moment =
  | { kind: 'founded'; number: number; createdAt: Date; shareHref: string | null }
  | { kind: 'signed'; number: number; nickname: string; members: number }
  | { kind: 'official'; members: number }

export function ClubMoment({
  name,
  look,
  moment,
  now,
  onClose,
  closeHref,
}: {
  name: string
  look: ClubLook
  moment: Moment
  now: Date
  /** Cerrar sin navegar (el festejo está encima de Mi Club). */
  onClose?: () => void
  /** O ir a Mi Club. */
  closeHref?: string
}) {
  const closeRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    closeRef.current?.focus()
  }, [])
  const gold = moment.kind === 'official'
  const close = closeHref ? (
    <Link
      href={closeHref}
      ref={(el) => {
        closeRef.current = el
      }}
      className={moment.kind === 'founded' ? 'rc-link' : 'rs-cta w-full'}
      style={gold ? { background: 'var(--rs-gold)', color: '#241800' } : undefined}
    >
      Ver el club
    </Link>
  ) : (
    <button
      type="button"
      ref={(el) => {
        closeRef.current = el
      }}
      onClick={onClose}
      className={moment.kind === 'founded' ? 'rc-link' : 'rs-cta w-full'}
      style={gold ? { background: 'var(--rs-gold)', color: '#241800' } : undefined}
    >
      Ver el club
    </button>
  )

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rc-moment-title"
      className="fixed inset-0 z-50 overflow-y-auto"
      style={{ background: 'var(--rs-base)' }}
    >
      <main className="rs-screen rc-screen">
        <ClubAtmosphere look={look} tone={gold ? 'gold' : 'club'} />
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
              className={`${gold ? 'rc-glow-gold' : 'rc-glow'} rc-pop`}
            />
          )}
        </div>

        {moment.kind === 'founded' ? (
          <>
            <Kicker>Club fundado</Kicker>
            <h1 id="rc-moment-title" className="rc-mega">
              {name}
            </h1>
            <p className="rc-me-line">
              <b>Vos, capitán</b> · con la {moment.number}
            </p>
            <div className="rc-pcard">
              <p className="rc-count">
                <span>
                  <b>1</b> de {CLUB_OFFICIAL_AT} fichados
                </span>
                <span data-tone="amber">
                  {daysLeftLabel(formingDeadline(moment.createdAt), now)}
                </span>
              </p>
              <ClubMeter total={CLUB_OFFICIAL_AT} on={1} />
            </div>
            <p className="rc-fine rc-center">
              Con {CLUB_OFFICIAL_AT} fichados el club es oficial. Si no llegan en 14 días, el nombre
              queda libre.
            </p>
          </>
        ) : null}

        {moment.kind === 'signed' ? (
          <>
            <Kicker>Fichaje</Kicker>
            <h1 id="rc-moment-title" className="rc-mega rc-mega--m">
              Sos el {moment.number} de <em>{name}</em>
            </h1>
            {moment.members < CLUB_OFFICIAL_AT ? (
              <div className="rc-pcard">
                <p className="rc-count">
                  <span>
                    <b>{moment.members}</b> de {CLUB_OFFICIAL_AT} fichados
                  </span>
                  <span data-tone="pitch">
                    {CLUB_OFFICIAL_AT - moment.members === 1
                      ? 'Falta 1 para ser oficial'
                      : `Faltan ${CLUB_OFFICIAL_AT - moment.members} para ser oficial`}
                  </span>
                </p>
                <ClubMeter total={CLUB_OFFICIAL_AT} on={moment.members} />
              </div>
            ) : null}
          </>
        ) : null}

        {moment.kind === 'official' ? (
          <>
            <Kicker tone="gold">★ Club oficial</Kicker>
            <h1 id="rc-moment-title" className="rc-mega rc-mega--m">
              {name} <em data-tone="gold">ya es oficial</em>
            </h1>
            <div className="rc-pcard">
              <p className="rc-count">
                <span>
                  <b>{Math.min(moment.members, CLUB_OFFICIAL_AT)}</b> de {CLUB_OFFICIAL_AT} fichados
                </span>
                <span data-tone="gold">Completo</span>
              </p>
              <ClubMeter total={CLUB_OFFICIAL_AT} on={CLUB_OFFICIAL_AT} tone="gold" />
            </div>
            <p className="rc-lead mt-4">
              Llegaron a {CLUB_OFFICIAL_AT}. El nombre ya es del club y pueden seguir fichando hasta
              25.
            </p>
          </>
        ) : null}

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
          {close}
        </div>
      </main>
    </div>
  )
}
