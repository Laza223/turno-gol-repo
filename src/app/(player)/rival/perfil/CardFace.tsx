'use client'

import { useState, type CSSProperties } from 'react'
import { BADGE_INFO, cardArt, FRAME_INFO } from '@/modules/rival/card-awards'
import { cardStats, nicknameScale, POSITION_LABEL } from '@/modules/rival/card-display'
import type { PlayerCard } from '@/modules/rival/card.types'
import { initialOf } from '@/modules/rival/matchday-display'
import { ClubCrest } from '../club/ClubArt'
import './carta.css'

export type CardFaceData = Omit<PlayerCard, 'termsVersion' | 'questionnaireDone'>

/** Dibujo fijo de `public/`: decorativo salvo que lleve `alt`. */
export function Art({
  src,
  alt = '',
  className,
}: {
  src: string
  alt?: string
  className?: string
}) {
  // eslint-disable-next-line @next/next/no-img-element -- SVG estático: next/image no lo optimiza
  return <img src={src} alt={alt} className={className} draggable={false} />
}

/** La cara dibujada, la foto o la inicial, en ese orden. */
function Picture({ card }: { card: CardFaceData }) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null)
  const photo = card.photoUrl === failedPhoto ? null : card.photoUrl
  if (card.album.face) return <Art src={cardArt.face(card.album.face)} className="rk-face" />
  if (!photo) {
    return (
      <span className="rk-initial" aria-hidden="true">
        {initialOf(card.nickname)}
      </span>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- foto propia en R2, 512 px
    <img
      src={photo}
      alt=""
      className="rk-photo"
      onError={() => setFailedPhoto(photo)}
      // Si falló antes de que React se enganche, `onError` ya no llega.
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailedPhoto(photo)
      }}
    />
  )
}

function Ribbon({ card, text }: { card: CardFaceData; text: string }) {
  const [from, to] = FRAME_INFO[card.album.frame ?? 'debut'].ribbon
  return (
    <p className="rk-ribbon" style={{ background: `linear-gradient(180deg, ${from}, ${to})` }}>
      {text}
    </p>
  )
}

/** El frente (maqueta 1A). Sin división: no se muestra en ningún lado. */
export function CardFront({ card }: { card: CardFaceData }) {
  const { frame, pinned } = card.album
  return (
    <div className="rk-side">
      <Art src={cardArt.front} className="rk-layer" />
      <div className="rk-window">
        <Picture card={card} />
      </div>
      <div className="rk-fade" aria-hidden="true" />
      <Art src={cardArt.frame(frame ?? 'debut')} className="rk-layer" />
      <div className="rk-text">
        <p
          className="rk-name"
          style={{ '--rk-scale': nicknameScale(card.nickname) } as CSSProperties}
        >
          {card.nickname}
        </p>
        {card.position ? <p className="rk-pos">{POSITION_LABEL[card.position]}</p> : null}
        <p className="rk-club">
          {card.club ? (
            <>
              <ClubCrest look={card.club.look} size={26} />
              <span>{card.club.name}</span>
              {/* Aparte: si el nombre se corta, el número queda. */}
              <em>{`· ${card.club.number}`}</em>
            </>
          ) : (
            <span>Agente libre</span>
          )}
        </p>
        {pinned.length > 0 ? (
          <ul className="rk-pins" aria-label="Tus logros en la Carta">
            {pinned.map((b) => (
              <li key={b}>
                <Art src={cardArt.badge(b)} alt={BADGE_INFO[b].name} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {frame ? <Ribbon card={card} text={FRAME_INFO[frame].name} /> : null}
    </div>
  )
}

/** El dorso (maqueta 2A): los últimos 12 meses. */
function CardBack({ card }: { card: CardFaceData }) {
  const stats = cardStats(card)
  return (
    <div className="rk-side rk-side--back">
      <Art src={cardArt.back} className="rk-layer" />
      <Art src={cardArt.frame(card.album.frame ?? 'debut')} className="rk-layer" />
      {stats.length > 0 ? (
        <dl className="rk-nums">
          {stats.map((s) => (
            <div key={s.label} data-gold={s.gold ? '' : undefined}>
              <dt>{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="rk-nums rk-empty">
          Se llena con los partidos que juegues con turno reservado.
        </p>
      )}
      <Ribbon card={card} text="Tus números" />
    </div>
  )
}

/** La Carta: se da vuelta al tocarla. El lado que no se ve queda fuera del foco y de los lectores. */
export function CardFlip({
  card,
  flipped,
  onFlip,
}: {
  card: CardFaceData
  flipped: boolean
  onFlip: () => void
}) {
  return (
    <section className="rk-card" aria-label="Tu Carta" data-flipped={flipped}>
      <div className="rk-turn">
        <div inert={flipped}>
          <CardFront card={card} />
        </div>
        <div inert={!flipped}>
          <CardBack card={card} />
        </div>
      </div>
      <button
        type="button"
        className="rk-hit"
        aria-label={flipped ? 'Ver el frente de tu Carta' : 'Ver tus números'}
        onClick={onFlip}
      />
    </section>
  )
}
