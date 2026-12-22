import type { ReactNode } from 'react'
import { CARD_HEIGHT, CARD_WIDTH } from './model'
import type { PlayerCardModel } from './player-card-model'

/**
 * Tu Carta en 9:16 (Sprint 4, láminas de la tanda 1): la misma Carta de la pantalla (`carta.css`,
 * 304 × 400) agrandada. Todo texto llega saneado (`buildPlayerCardModel`).
 */

/** 1.36 de la maqueta (540 px de ancho) por 2. */
const K = 2.72
const px = (n: number) => Math.round(n * K)

const TEXT = '#f8fafc'
const TEXT_SECONDARY = '#a9b5cf'
const GOLD = '#ffc53d'
const DISPLAY = { fontFamily: 'Archivo', fontStyle: 'italic', fontWeight: 900 } as const
const W = px(304)
const H = px(400)

/** La foto o la inicial, en su marco inclinado. */
function Picture({ model }: { model: PlayerCardModel }): ReactNode {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: px(132),
        height: px(142),
        marginLeft: 'auto',
        borderRadius: px(20),
        border: `${px(1.5)}px solid rgba(255,255,255,0.22)`,
        background: '#0b1326',
        overflow: 'hidden',
        transform: 'skewX(-6deg)',
      }}
    >
      {model.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next
        <img
          src={model.photo}
          alt=""
          width={px(160)}
          height={px(160)}
          style={{ transform: 'skewX(6deg)', flexShrink: 0 }}
        />
      ) : (
        <div style={{ display: 'flex', ...DISPLAY, fontSize: px(58), color: TEXT_SECONDARY }}>
          {model.initial}
        </div>
      )}
    </div>
  )
}

function Club({ club }: { club: PlayerCardModel['club'] }): ReactNode {
  const h = px(32)
  const w = Math.round((h * 100) / 120)
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: px(9),
        height: h,
        marginTop: px(9),
        fontSize: px(15),
        color: TEXT_SECONDARY,
      }}
    >
      {club ? (
        <div style={{ display: 'flex', position: 'relative', width: w, height: h, flexShrink: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next */}
          <img src={club.crest} alt="" width={w} height={h} />
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: w,
              height: h,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              ...DISPLAY,
              fontSize: px(club.initials.length > 2 ? 9 : 11),
              color: '#fff',
              textShadow: '0 0 6px #050a17, 0 0 2px #050a17',
            }}
          >
            {club.initials}
          </div>
        </div>
      ) : null}
      <div
        style={{
          display: 'block',
          maxWidth: px(club ? 190 : 264),
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}
      >
        {club ? club.name : 'Agente libre'}
      </div>
      {/* Aparte: si el nombre se corta, el número queda. */}
      {club ? (
        <div style={{ display: 'flex', marginLeft: px(-5) }}>{`· ${club.number}`}</div>
      ) : null}
    </div>
  )
}

export function PlayerCardPlate({
  model,
  logoSrc,
  iconSrc,
}: {
  model: PlayerCardModel
  logoSrc: string
  iconSrc: string
}): ReactNode {
  const markH = px(270)
  return (
    <div
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: 'radial-gradient(ellipse 920px 840px at 50% 42%, #0b3a30 0%, #050a17 74%)',
        color: TEXT,
        fontFamily: 'Inter',
        paddingTop: 200,
      }}
    >
      <div style={{ display: 'flex', fontSize: 38, color: TEXT_SECONDARY }}>Últimos 12 meses</div>
      <div
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          width: W,
          height: H,
          marginTop: 64,
          borderRadius: px(26),
          border: `${px(1.5)}px solid rgba(25,255,156,0.34)`,
          backgroundImage:
            'linear-gradient(112deg, #16233f 0%, #16233f 54%, rgba(22,35,63,0) 54%), linear-gradient(165deg, #0f5145 0%, #0a2030 70%)',
          overflow: 'hidden',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next */}
        <img
          src={iconSrc}
          alt=""
          width={Math.round((markH * 540) / 340)}
          height={markH}
          style={{ position: 'absolute', top: px(-14), right: px(-70), opacity: 0.16 }}
        />
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            padding: `${px(20)}px ${px(20)}px 0`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', height: px(142) }}>
            {model.position ? (
              <div style={{ display: 'flex', ...DISPLAY, fontSize: px(40), lineHeight: 0.9 }}>
                {model.position}
              </div>
            ) : null}
            <Picture model={model} />
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              height: px(42),
              marginTop: px(16),
              ...DISPLAY,
              fontSize: px(42 * model.nicknameScale),
              letterSpacing: '-0.02em',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
            }}
          >
            {model.nickname}
          </div>
          <Club club={model.club} />
        </div>
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: px(92),
            display: 'flex',
            padding: `0 ${px(8)}px`,
            background: 'rgba(3,8,20,0.62)',
            borderTop: '3px solid rgba(255,255,255,0.12)',
          }}
        >
          {model.stats.map((s) => (
            <div
              key={s.label}
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                color: s.gold ? GOLD : TEXT,
              }}
            >
              <div style={{ display: 'flex', ...DISPLAY, fontSize: px(31), lineHeight: 1 }}>
                {String(s.value)}
              </div>
              <div
                style={{
                  display: 'flex',
                  marginTop: px(7),
                  fontSize: px(12),
                  color: s.gold ? GOLD : TEXT_SECONDARY,
                }}
              >
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next */}
      <img src={logoSrc} alt="" width={460} height={92} style={{ marginTop: 110 }} />
      <div style={{ display: 'flex', marginTop: 16, fontSize: 38, color: TEXT_SECONDARY }}>
        turnogol.app
      </div>
    </div>
  )
}
