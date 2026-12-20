import type { ReactNode } from 'react'
import { CARD_HEIGHT, CARD_WIDTH } from './model'

/**
 * La tarjeta 9:16 de un resultado OFICIAL de club (decisión del dueño 2026-12-19). Solo se dibuja
 * con el resultado confirmado por los dos clubes y el turno vigente (lo exige la ruta).
 *
 * "Solo marcador" (arranca así): escudos, nombres de los clubes, marcador y sello dorado. Ninguna
 * persona. "Con destacados" suma los goleadores (3 por club y "+N", nunca goles en contra) y la
 * Figura por apodo, sin número de camiseta. Todo texto llega saneado (`buildClubCardModel`).
 */

export type ClubCardSide = {
  name: string
  initials: string
  /** El escudo sin siglas como `data:image/svg+xml;base64,…` (viewBox 100×120). */
  crest: string
  score: number
  /** Solo en "Con destacados": "Nico 2", ya saneados. */
  scorers: string[]
  more: number
}

export type ClubCardModel = {
  venue: string
  when: string
  home: ClubCardSide
  away: ClubCardSide
  /** `false` = "Solo marcador": ni goleadores ni Figura. */
  highlights: boolean
  figura: string | null
}

const BG = '#050a17'
const HALO = '#221a05'
const LINE = 'rgba(255,255,255,0.14)'
const TEXT = '#f8fafc'
const TEXT_SECONDARY = '#a9b5cf'
const TEXT_DIM = '#dbe4f5'
const GOLD = '#ffc53d'
const GOLD_TEXT = '#ffe7a8'
const GOLD_BG = 'rgba(255,197,61,0.12)'
const DISPLAY = { fontFamily: 'Archivo', fontStyle: 'italic', fontWeight: 900 } as const

// Con destacados el escudo y el marcador se achican: así goleadores y Figura entran sobre la firma.
const crestSize = (highlights: boolean) => {
  const h = highlights ? 220 : 300
  return { h, w: (h * 100) / 120 }
}

function Star({ size }: { size: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path
        fill={GOLD}
        d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"
      />
    </svg>
  )
}

function Crest({ side, small }: { side: ClubCardSide; small: boolean }): ReactNode {
  const { h: CREST_H, w: CREST_W } = crestSize(small)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 400 }}>
      <div style={{ display: 'flex', position: 'relative', width: CREST_W, height: CREST_H }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next */}
        <img src={side.crest} alt="" width={CREST_W} height={CREST_H} />
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: CREST_W,
            height: CREST_H,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            ...DISPLAY,
            fontSize: (side.initials.length > 2 ? 84 : 100) * (small ? 0.75 : 1),
            color: '#fff',
            textShadow: '0 0 12px #050a17, 0 0 4px #050a17',
          }}
        >
          {side.initials}
        </div>
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: 28,
          maxWidth: 400,
          textAlign: 'center',
          justifyContent: 'center',
          ...DISPLAY,
          fontSize: 44,
          lineHeight: 1.1,
          textTransform: 'uppercase',
        }}
      >
        {side.name}
      </div>
    </div>
  )
}

function scorersLine(s: ClubCardSide): string {
  return (s.more > 0 ? [...s.scorers, `+${s.more}`] : s.scorers).join(' · ')
}

export function ClubResultCardPlate({
  model,
  logoSrc,
}: {
  model: ClubCardModel
  logoSrc?: string
}): ReactNode {
  const lines = model.highlights
    ? [
        { key: 'home', label: model.home.name, text: scorersLine(model.home) },
        { key: 'away', label: model.away.name, text: scorersLine(model.away) },
      ].filter((l) => l.text.length > 0)
    : []
  return (
    <div
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: `radial-gradient(ellipse 900px 760px at 50% 40%, ${HALO} 0%, ${BG} 72%)`,
        color: TEXT,
        fontFamily: 'Inter',
        paddingTop: model.highlights ? 200 : 330,
        paddingBottom: 230,
      }}
    >
      {/* Sello dorado de lo oficial. */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          padding: '18px 40px',
          borderRadius: 999,
          border: `3px solid ${GOLD}`,
          background: GOLD_BG,
          color: GOLD_TEXT,
          ...DISPLAY,
          fontSize: 36,
          letterSpacing: 1,
          textTransform: 'uppercase',
        }}
      >
        <Star size={38} />
        <div style={{ display: 'flex' }}>Resultado oficial</div>
      </div>
      <div style={{ display: 'flex', marginTop: 34, fontSize: 36, color: TEXT_SECONDARY }}>
        {model.when}
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: 10,
          maxWidth: CARD_WIDTH - 160,
          fontSize: 32,
          color: TEXT_SECONDARY,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}
      >
        {model.venue}
      </div>

      <div
        style={{
          display: 'flex',
          width: CARD_WIDTH - 120,
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginTop: model.highlights ? 50 : 80,
        }}
      >
        <Crest side={model.home} small={model.highlights} />
        <Crest side={model.away} small={model.highlights} />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 48,
          marginTop: model.highlights ? 24 : 40,
          ...DISPLAY,
          fontSize: model.highlights ? 180 : 230,
          lineHeight: 1,
          height: model.highlights ? 180 : 230,
        }}
      >
        <div style={{ display: 'flex' }}>{String(model.home.score)}</div>
        <div style={{ display: 'flex', width: 64, height: 22, background: TEXT_SECONDARY }} />
        <div style={{ display: 'flex' }}>{String(model.away.score)}</div>
      </div>

      {model.highlights ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 18,
            marginTop: 40,
            width: CARD_WIDTH - 160,
            borderTop: `2px solid ${LINE}`,
            paddingTop: 40,
          }}
        >
          {lines.map((l) => (
            <div
              key={l.key}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                fontSize: 38,
                color: TEXT_DIM,
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  ...DISPLAY,
                  fontSize: 26,
                  letterSpacing: 2,
                  color: TEXT_SECONDARY,
                  textTransform: 'uppercase',
                }}
              >
                {l.label}
              </div>
              <div style={{ display: 'flex' }}>{l.text}</div>
            </div>
          ))}
          {model.figura ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 18,
                marginTop: 20,
                padding: '18px 40px',
                borderRadius: 999,
                border: `3px solid ${GOLD}`,
                background: GOLD_BG,
                color: GOLD_TEXT,
                ...DISPLAY,
                fontSize: 44,
                textTransform: 'uppercase',
              }}
            >
              <Star size={42} />
              <div style={{ display: 'flex' }}>{`Figura · ${model.figura}`}</div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Firma al pie, en el flujo: nunca queda encima de los destacados. */}
      <div style={{ display: 'flex', flexGrow: 1 }} />
      <div
        style={{
          width: CARD_WIDTH,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
        }}
      >
        {logoSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- satori, no el router de Next
          <img src={logoSrc} alt="" width={640} height={128} />
        ) : (
          <div style={{ display: 'flex', ...DISPLAY, fontSize: 72, color: TEXT }}>RIVAL</div>
        )}
        <div style={{ display: 'flex', fontSize: 32, color: TEXT_SECONDARY }}>turnogol.app</div>
      </div>
    </div>
  )
}
