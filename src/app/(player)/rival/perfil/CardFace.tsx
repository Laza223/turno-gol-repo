'use client'

import { useState, type CSSProperties } from 'react'
import {
  cardStats,
  nicknameScale,
  POSITION_LABEL,
  POSITION_SHORT,
} from '@/modules/rival/card-display'
import type { PlayerCard } from '@/modules/rival/card.types'
import { initialOf } from '@/modules/rival/matchday-display'
import { ClubCrest } from '../club/ClubArt'
import './carta.css'

/** La Carta en pantalla (maquetas 1A a 1C). Sin división: no se muestra en ningún lado. */
export function CardFace({
  card,
}: {
  card: Pick<
    PlayerCard,
    'nickname' | 'position' | 'photoUrl' | 'club' | 'played' | 'wins' | 'figuras' | 'weeks'
  >
}) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null)
  const photo = card.photoUrl === failedPhoto ? null : card.photoUrl
  const stats = cardStats(card)
  return (
    <section className="rk-card" aria-label="Tu Carta">
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático de public/ */}
      <img src="/brand-assets/rival/rival-icon.svg" alt="" className="rk-mark" />
      <div className="rk-in">
        <div className="rk-head">
          {card.position ? (
            <p className="rk-pos">
              <span aria-hidden="true">{POSITION_SHORT[card.position]}</span>
              <span className="sr-only">{POSITION_LABEL[card.position]}</span>
            </p>
          ) : null}
          <div className="rk-pic">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- foto propia en R2, 512 px
              <img
                src={photo}
                alt=""
                onError={() => setFailedPhoto(photo)}
                // Si falló antes de que React se enganche, `onError` ya no llega.
                ref={(img) => {
                  if (img?.complete && img.naturalWidth === 0) setFailedPhoto(photo)
                }}
              />
            ) : (
              <span aria-hidden="true">{initialOf(card.nickname)}</span>
            )}
          </div>
        </div>
        <p
          className="rk-name"
          style={{ '--rk-scale': nicknameScale(card.nickname) } as CSSProperties}
        >
          {card.nickname}
        </p>
        <p className="rk-club">
          {card.club ? (
            <>
              <ClubCrest look={card.club.look} size={32} />
              <span>{card.club.name}</span>
              {/* Aparte: si el nombre se corta, el número queda. */}
              <em>{`· ${card.club.number}`}</em>
            </>
          ) : (
            <span>Agente libre</span>
          )}
        </p>
      </div>
      {stats.length > 0 ? (
        <dl className="rk-foot">
          {stats.map((s) => (
            <div key={s.label} data-gold={s.gold ? '' : undefined}>
              <dt>{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="rk-foot">
          <p>Se llena con los partidos que juegues con turno reservado.</p>
        </div>
      )}
    </section>
  )
}
