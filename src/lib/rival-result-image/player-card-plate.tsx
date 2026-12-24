import type { ReactNode } from 'react'
import { CARD_HEIGHT, CARD_WIDTH } from './model'
import type { PlayerCardArt, PlayerCardModel } from './player-card-model'

/**
 * Tu Carta en 9:16: el mismo frente de la pantalla (`carta.css`, 300 × 410) agrandado. Todo texto
 * llega saneado (`buildPlayerCardModel`) y los dibujos, ya cargados.
 */

const K = 2.9
const px = (n: number) => Math.round(n * K)

const TEXT = '#f8fafc'
const TEXT_SECONDARY = '#a9b5cf'
const DISPLAY = { fontFamily: 'Archivo', fontStyle: 'italic', fontWeight: 900 } as const
const W = px(300)
const H = px(410)

/** Un dibujo del tamaño de la Carta. */
function Layer({ src }: { src: string }): ReactNode {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next
    <img src={src} alt="" width={W} height={H} style={{ position: 'absolute', top: 0, left: 0 }} />
  )
}

/** La foto, la cara dibujada o la inicial, en la ventana del marco. */
function Picture({ model, face }: { model: PlayerCardModel; face: string | null }): ReactNode {
  const side = px(240)
  const cut = px(24)
  return (
    <div
      style={{
        position: 'absolute',
        left: px(30),
        top: px(42),
        width: side,
        height: side,
        display: 'flex',
        justifyContent: 'center',
        overflow: 'hidden',
        clipPath: `polygon(${cut}px 0px, ${side - cut}px 0px, ${side}px ${cut}px, ${side}px ${side}px, 0px ${side}px, 0px ${cut}px)`,
      }}
    >
      {model.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next
        <img src={model.photo} alt="" width={side} height={side} />
      ) : face ? (
        // eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next
        <img src={face} alt="" width={px(184)} height={px(221)} />
      ) : (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            height: px(178),
            ...DISPLAY,
            fontSize: px(104),
            color: 'rgba(255,255,255,0.86)',
          }}
        >
          {model.initial}
        </div>
      )}
    </div>
  )
}

function Club({ club }: { club: PlayerCardModel['club'] }): ReactNode {
  const h = px(26)
  const w = Math.round((h * 100) / 120)
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: px(8),
        height: h,
        marginTop: px(6),
        fontSize: px(14),
        color: TEXT,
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
              fontSize: px(club.initials.length > 2 ? 7.5 : 9),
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
          maxWidth: px(club ? 160 : 224),
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}
      >
        {club ? club.name : 'Agente libre'}
      </div>
      {/* Aparte: si el nombre se corta, el número queda. */}
      {club ? (
        <div style={{ display: 'flex', marginLeft: px(-4) }}>{`· ${club.number}`}</div>
      ) : null}
    </div>
  )
}

/** El degradado que apoya el texto: mismo corte de esquinas que el marco. */
function Fade(): ReactNode {
  const w = px(240)
  const h = px(196)
  const c = px(24)
  return (
    <div
      style={{
        position: 'absolute',
        left: px(30),
        top: px(176),
        width: w,
        height: h,
        display: 'flex',
        backgroundImage: 'linear-gradient(180deg, rgba(8,19,41,0) 0%, #081329 36%)',
        clipPath: `polygon(0px 0px, ${w}px 0px, ${w}px ${h - c}px, ${w - c}px ${h}px, ${c}px ${h}px, 0px ${h - c}px)`,
      }}
    />
  )
}

function Ribbon({ ribbon }: { ribbon: NonNullable<PlayerCardModel['ribbon']> }): ReactNode {
  const w = px(176)
  const h = px(36)
  const c = px(12)
  return (
    <div
      style={{
        position: 'absolute',
        left: Math.round((W - w) / 2),
        bottom: px(-5),
        width: w,
        height: h,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundImage: `linear-gradient(180deg, ${ribbon.from}, ${ribbon.to})`,
        clipPath: `polygon(${c}px 0px, ${w}px 0px, ${w - c}px ${h}px, 0px ${h}px)`,
        ...DISPLAY,
        fontSize: px(19),
        letterSpacing: '-0.02em',
        textTransform: 'uppercase',
        color: '#0a1122',
      }}
    >
      {ribbon.text}
    </div>
  )
}

export function PlayerCardPlate({
  model,
  art,
  logoSrc,
}: {
  model: PlayerCardModel
  art: PlayerCardArt
  logoSrc: string
}): ReactNode {
  return (
    <div
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: 'radial-gradient(ellipse 920px 840px at 50% 42%, #16305f 0%, #050a17 74%)',
        color: TEXT,
        fontFamily: 'Inter',
        paddingTop: 190,
      }}
    >
      <div style={{ position: 'relative', display: 'flex', width: W, height: H }}>
        <Layer src={art.front} />
        <Picture model={model} face={art.face} />
        <Fade />
        <Layer src={art.frame} />
        <div
          style={{
            position: 'absolute',
            left: px(38),
            top: px(214),
            width: px(224),
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              height: px(36),
              ...DISPLAY,
              fontSize: px(36 * model.nicknameScale),
              letterSpacing: '-0.02em',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
            }}
          >
            {model.nickname}
          </div>
          {model.position ? (
            <div
              style={{
                display: 'flex',
                marginTop: px(3),
                height: px(18),
                fontSize: px(14),
                color: TEXT_SECONDARY,
              }}
            >
              {model.position}
            </div>
          ) : null}
          <Club club={model.club} />
          <div style={{ display: 'flex', gap: px(9), marginTop: px(8) }}>
            {art.badges.map((src) => (
              // eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next
              <img key={src} src={src} alt="" width={px(44)} height={px(44)} />
            ))}
          </div>
        </div>
        {model.ribbon ? <Ribbon ribbon={model.ribbon} /> : null}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next */}
      <img src={logoSrc} alt="" width={460} height={92} style={{ marginTop: 130 }} />
      <div style={{ display: 'flex', marginTop: 16, fontSize: 38, color: TEXT_SECONDARY }}>
        turnogol.app
      </div>
    </div>
  )
}
