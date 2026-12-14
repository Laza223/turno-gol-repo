import type { ReactNode } from 'react'
import { CARD_HEIGHT, CARD_WIDTH, type ResultCardHighlights, type ResultCardModel } from './model'

// La tarjeta sola, sin nada de Node: `render.tsx` la rasteriza con satori en el servidor. Sin una
// sola imagen (ni fotos ni logos): la marca es texto y la estrella de la Figura es un SVG.

// Zonas seguras de las historias (maqueta T1): nada se lee en los 180 px de arriba ni en los 220
// de abajo. El fondo sale a sangre.
const SAFE_TOP = 180
const SAFE_BOTTOM = 220

// Excepción documentada a DESIGN.md ("nada de hex inline"): satori no lee variables CSS ni tokens.
// Son los de Dark Stadium (Blueprint 4B y `stadium.css`), en UN solo lugar.
const BG = '#0a0c0b'
const HALO = '#0d2116'
const LINE = 'rgba(255,255,255,0.10)'
const PILL_BG = 'rgba(18,22,20,0.85)'
const PILL_BORDER = '#333c38'
const TEXT = '#f3f5f4'
const TEXT_SECONDARY = '#9aa39e'
const TEXT_DIM = '#d7e3dc'
const PITCH = '#22e568'
const UNVERIFIED = '#66706b'
const BIB = '#38bdf8'
const GOLD = '#f5b82e'
const GOLD_TEXT = '#fde7b0'
const GOLD_BG = 'rgba(245,184,46,0.12)'

const DISPLAY = 'Barlow Condensed'
const BODY = 'Inter'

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

function Dot({ color }: { color: string }): ReactNode {
  return (
    <div style={{ width: 22, height: 22, borderRadius: 11, background: color, flexShrink: 0 }} />
  )
}

function Ring({ color }: { color: string }): ReactNode {
  return (
    <div
      style={{
        width: 30,
        height: 30,
        borderRadius: 15,
        border: `6px solid ${color}`,
        flexShrink: 0,
      }}
    />
  )
}

/** "Nico 2 · Fede 1 · +2": los goleadores de un lado, de más a menos. */
function scorersLine(names: string[], more: number): string {
  return (more > 0 ? [...names, `+${more}`] : names).join(' · ')
}

function Highlights({ h }: { h: ResultCardHighlights }): ReactNode {
  // Cada lado en su renglón con su anillo: el "+2" de un lado no se lee como del otro.
  const lines = [
    { color: TEXT, text: scorersLine(h.whiteScorers, h.whiteMore) },
    { color: BIB, text: scorersLine(h.bibScorers, h.bibMore) },
  ].filter((l) => l.text.length > 0)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 40 }}>
      {lines.length > 0 ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 16,
            fontSize: 40,
            color: TEXT_DIM,
            textAlign: 'center',
          }}
        >
          <div
            style={{
              display: 'flex',
              fontFamily: DISPLAY,
              fontSize: 30,
              letterSpacing: 6,
              color: TEXT_SECONDARY,
              textTransform: 'uppercase',
            }}
          >
            Goles
          </div>
          {lines.map((line) => (
            <div key={line.color} style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <Ring color={line.color} />
              <div style={{ display: 'flex' }}>{line.text}</div>
            </div>
          ))}
        </div>
      ) : null}
      {h.figura ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            padding: '20px 44px',
            borderRadius: 999,
            border: `3px solid ${GOLD}`,
            background: GOLD_BG,
            color: GOLD_TEXT,
            fontFamily: DISPLAY,
            fontSize: 56,
            letterSpacing: 4,
            textTransform: 'uppercase',
          }}
        >
          <Star size={46} />
          <div style={{ display: 'flex' }}>{`Figura · ${h.figura}`}</div>
        </div>
      ) : null}
    </div>
  )
}

// Recuadro de la cancha (maquetas T1–T2): arranca bajo la píldora y termina sobre la firma.
const BOX_TOP = 342
const BOX_LEFT = 92
const BOX_WIDTH = CARD_WIDTH - BOX_LEFT * 2
const BOX_HEIGHT = 1136
const MIDLINE = 548 // dentro del recuadro, a la altura del marcador
const CIRCLE = 244
// La píldora va siempre a la misma distancia arriba del recuadro.
const PILL_GAP = BOX_TOP - (SAFE_TOP + 50)

/**
 * Sin goleadores ni Figura (T2, "Solo marcador") el recuadro se achica y baja: el marcador queda
 * en el centro de la tarjeta y no sobra un hueco abajo (decisión del dueño, 2026-12-14).
 */
function cardLayout(model: Pick<ResultCardModel, 'highlights'>): {
  boxTop: number
  boxHeight: number
} {
  if (model.highlights) return { boxTop: BOX_TOP, boxHeight: BOX_HEIGHT }
  const boxHeight = 760
  // El marcador (el centro de su caja) cae a 417 px del borde de arriba del recuadro.
  return { boxTop: CARD_HEIGHT / 2 - SCORE_CENTER, boxHeight }
}
const SCORE_CENTER = 417

export function ResultCardPlate({ model }: { model: ResultCardModel }): ReactNode {
  const seal = model.verified ? 'Cargado por el equipo' : 'Sin cancha verificada'
  const sealColor = model.verified ? TEXT_SECONDARY : UNVERIFIED
  const { boxTop, boxHeight } = cardLayout(model)
  return (
    <div
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        display: 'flex',
        position: 'relative',
        background: `radial-gradient(ellipse 900px 760px at 50% 44%, ${HALO} 0%, ${BG} 72%)`,
        color: TEXT,
        fontFamily: BODY,
      }}
    >
      {/* Píldora de la cancha, apenas debajo de la zona segura de arriba. */}
      <div
        style={{
          position: 'absolute',
          top: boxTop - PILL_GAP,
          left: 0,
          width: CARD_WIDTH,
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            padding: '18px 36px',
            borderRadius: 999,
            border: `2px solid ${PILL_BORDER}`,
            background: PILL_BG,
            fontFamily: DISPLAY,
            fontSize: 38,
            letterSpacing: 3,
            textTransform: 'uppercase',
            color: TEXT,
          }}
        >
          <Dot color={model.verified ? PITCH : UNVERIFIED} />
          <div style={{ display: 'flex' }}>{model.venue}</div>
        </div>
      </div>

      {/* La cancha: recuadro, línea de mitad y círculo central. */}
      <div
        style={{
          position: 'absolute',
          top: boxTop,
          left: BOX_LEFT,
          width: BOX_WIDTH,
          height: boxHeight,
          borderRadius: 24,
          border: `2px solid ${LINE}`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: MIDLINE,
            left: 0,
            width: BOX_WIDTH - 4,
            height: 2,
            background: LINE,
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: MIDLINE - CIRCLE / 2,
            left: (BOX_WIDTH - CIRCLE) / 2,
            width: CIRCLE,
            height: CIRCLE,
            borderRadius: CIRCLE / 2,
            border: `2px solid ${LINE}`,
          }}
        />

        <div style={{ display: 'flex', marginTop: 64, fontSize: 38, color: TEXT_SECONDARY }}>
          {model.when}
        </div>

        <div
          style={{
            display: 'flex',
            width: BOX_WIDTH - 56,
            height: 52,
            marginTop: 130,
            justifyContent: 'space-between',
            alignItems: 'center',
            fontFamily: DISPLAY,
            fontSize: 42,
            letterSpacing: 5,
            textTransform: 'uppercase',
            color: TEXT_SECONDARY,
          }}
        >
          {model.split ? (
            <div style={{ display: 'flex', flexGrow: 1, alignItems: 'center', gap: 16 }}>
              <Ring color={TEXT} />
              <div style={{ display: 'flex' }}>Sin pechera</div>
            </div>
          ) : null}
          {model.split ? (
            <div
              style={{
                display: 'flex',
                flexGrow: 1,
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: 16,
              }}
            >
              <div style={{ display: 'flex' }}>Con pechera</div>
              <Ring color={BIB} />
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 72,
            fontFamily: DISPLAY,
            fontSize: 290,
            lineHeight: 1,
            height: 250,
          }}
        >
          <div style={{ display: 'flex' }}>{String(model.whiteScore)}</div>
          <div style={{ display: 'flex', width: 64, height: 22, background: TEXT_SECONDARY }} />
          <div style={{ display: 'flex', color: model.split ? BIB : TEXT }}>
            {String(model.bibScore)}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 40,
            marginTop: 132,
          }}
        >
          {model.highlights ? <Highlights h={model.highlights} /> : null}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 18,
              fontFamily: DISPLAY,
              fontSize: 36,
              letterSpacing: 6,
              textTransform: 'uppercase',
              color: sealColor,
            }}
          >
            <Dot color={sealColor} />
            <div style={{ display: 'flex' }}>{seal}</div>
          </div>
        </div>
      </div>

      {/* Firma, sobre la zona segura de abajo. Sin precios ni imágenes. */}
      <div
        style={{
          position: 'absolute',
          bottom: SAFE_BOTTOM + 40,
          left: 0,
          width: CARD_WIDTH,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 20 }}>
          <div
            style={{
              display: 'flex',
              fontFamily: DISPLAY,
              fontSize: 72,
              letterSpacing: 4,
              lineHeight: 1,
              color: TEXT,
            }}
          >
            RIVAL
          </div>
          <div style={{ display: 'flex', fontSize: 34, color: TEXT_SECONDARY }}>
            powered by TurnoGol
          </div>
        </div>
        <div style={{ display: 'flex', fontSize: 32, color: TEXT_SECONDARY }}>turnogol.app</div>
      </div>
    </div>
  )
}
