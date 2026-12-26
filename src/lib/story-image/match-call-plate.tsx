/* eslint-disable @next/next/no-img-element -- satori dibuja <img>; acá no hay next/image */
import type { CSSProperties, ReactNode } from 'react'
import { fit } from './plate'

/** Lo que dibujan las imágenes de "Se busca" desde el panel. Todo ya escrito y saneado. */
export type MatchCallPlateModel = {
  tenantName: string
  /** "RIVAL", "ARQUERO", "3 JUGADORES". */
  need: string
  /** "21:00". */
  time: string
  /** "Hoy sábado 26/12" o "Domingo 27/12". */
  day: string
  /** "Fútbol 5". */
  format: string
  /** `turnogol.app/<slug>`: la página del complejo, donde también sale el aviso. */
  host: string
}

// Hex a propósito: satori no lee variables CSS. Los de la placa "Noche de cancha".
const NIGHT = '#06100d'
const NIGHT_CLEAR = 'rgba(6,16,13,0)'
const CREAM = '#fffceb'
const LIME = '#e4ff4c'

const display: CSSProperties = {
  fontFamily: 'Archivo, sans-serif',
  fontWeight: 900,
  fontStyle: 'italic',
  lineHeight: 1,
}

function At({
  x,
  y,
  children,
  style,
}: {
  x: number
  y: number
  children?: ReactNode
  style?: CSSProperties
}) {
  return (
    <div style={{ position: 'absolute', left: x, top: y, display: 'flex', ...style }}>
      {children}
    </div>
  )
}

/** El recorte de la foto (la bota y la pelota), fundido con el fondo a la izquierda y abajo. */
function Photo({ src, height, width }: { src: string; height: number; width: number }) {
  return (
    <At x={width - 640} y={0} style={{ width: 640, height, overflow: 'hidden' }}>
      <img
        src={src}
        alt=""
        width={1080}
        height={1920}
        style={{ position: 'absolute', left: -440, top: 0 }}
      />
      <At
        x={0}
        y={0}
        style={{
          width: 640,
          height,
          backgroundImage: `linear-gradient(90deg, ${NIGHT} 0%, ${NIGHT} 20%, ${NIGHT_CLEAR} 40%, ${NIGHT_CLEAR} 100%)`,
        }}
      />
      <At
        x={0}
        y={height - 420}
        style={{
          width: 640,
          height: 420,
          backgroundImage: `linear-gradient(180deg, ${NIGHT_CLEAR}, ${NIGHT} 88%)`,
        }}
      />
    </At>
  )
}

/** Tamaño del título para que ocupe unos 920 px, medido sobre el render de cada texto. */
function needSize(need: string): number {
  if (need.length <= 5) return 285 // RIVAL
  if (need.length <= 7) return 170 // ARQUERO
  if (need.length <= 9) return 148 // 1 JUGADOR
  return need.length <= 11 ? 122 : 113 // N JUGADORES
}

const frame: CSSProperties = {
  display: 'flex',
  position: 'relative',
  overflow: 'hidden',
  backgroundColor: NIGHT,
  color: CREAM,
  fontFamily: 'Inter, sans-serif',
  fontWeight: 600,
}

/** 1080×1920, para el estado de WhatsApp o la historia de Instagram. */
export function MatchCallStory({
  model,
  background,
}: {
  model: MatchCallPlateModel
  background: string
}) {
  return (
    <div style={{ ...frame, width: 1080, height: 1920 }}>
      <Photo src={background} width={1080} height={1060} />
      <At
        x={76}
        y={262}
        style={{
          ...display,
          width: 430,
          maxHeight: 170,
          overflow: 'hidden',
          lineHeight: 1.05,
          fontSize: fit(model.tenantName, 430 * 1.65, 50, 28),
          wordBreak: 'break-word',
        }}
      >
        {model.tenantName}
      </At>
      <At x={72} y={780} style={{ ...display, fontSize: 146, letterSpacing: -3, color: LIME }}>
        SE BUSCA
      </At>
      <At
        x={72}
        y={926}
        style={{
          ...display,
          height: 320,
          alignItems: 'center',
          whiteSpace: 'nowrap',
          fontSize: needSize(model.need),
          letterSpacing: -5,
        }}
      >
        {model.need}
      </At>
      <At
        x={76}
        y={1262}
        style={{ width: 928, height: 3, backgroundColor: 'rgba(246,255,226,.36)' }}
      />
      <At x={72} y={1296} style={{ ...display, fontSize: 146, letterSpacing: -3 }}>
        {model.time}
      </At>
      <At x={548} y={1306} style={{ flexDirection: 'column', fontSize: 47, lineHeight: 1.3 }}>
        <div style={{ whiteSpace: 'nowrap', fontSize: fit(model.day, 480, 47, 34) }}>
          {model.day}
        </div>
        <div style={{ color: '#dbe5d4' }}>{model.format}</div>
      </At>
      <At
        x={72}
        y={1492}
        style={{ width: 640, height: 88, backgroundColor: LIME, transform: 'skewX(-8deg)' }}
      />
      <At
        x={104}
        y={1492}
        style={{ ...display, height: 88, alignItems: 'center', fontSize: 47, color: '#071109' }}
      >
        ANOTATE EN EL LINK
      </At>
      <At x={76} y={1606} style={{ fontSize: fit(model.host, 928, 44, 24) }}>
        {model.host}
      </At>
    </div>
  )
}

/** 1200×630, la vista previa del link. */
export function MatchCallPreview({
  model,
  background,
}: {
  model: MatchCallPlateModel
  background: string
}) {
  return (
    <div style={{ ...frame, width: 1200, height: 630 }}>
      <Photo src={background} width={1200} height={630} />
      <At x={64} y={60} style={{ ...display, fontSize: 92, letterSpacing: -2, color: LIME }}>
        SE BUSCA
      </At>
      <At
        x={64}
        y={160}
        style={{
          ...display,
          height: 200,
          alignItems: 'center',
          whiteSpace: 'nowrap',
          fontSize: Math.round(needSize(model.need) * 0.72),
          letterSpacing: -4,
        }}
      >
        {model.need}
      </At>
      <At x={66} y={396} style={{ fontSize: 50 }}>{`${model.day}, ${model.time}`}</At>
      <At x={66} y={470} style={{ width: 760, fontSize: fit(model.tenantName, 760, 44, 30) }}>
        {model.tenantName}
      </At>
    </div>
  )
}
