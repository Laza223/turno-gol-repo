import { useId, type CSSProperties, type ReactNode } from 'react'
import {
  CLUB_COLORS,
  type ClubColor,
  type ClubLook,
  type ClubPattern,
  type ClubShield,
} from '@/modules/rival/club-visual'
import './club.css'

/**
 * El escudo y la camiseta de un club, en SVG puro: 6 formas, 8 diseños y 12 colores (sin archivos
 * subidos). Mismas piezas que las maquetas aprobadas del Sprint 3 (entrega 4).
 */

const SHIELD_PATHS: Record<ClubShield, string> = {
  swiss:
    'M50 4C66 12 82 14 94 12L94 62C94 92 72 108 50 117C28 108 6 92 6 62L6 12C18 14 34 12 50 4Z',
  french: 'M6 6H94V84Q94 100 78 100H62Q52 100 50 115Q48 100 38 100H22Q6 100 6 84Z',
  round: 'M50 8A50 50 0 0 1 50 112A50 50 0 0 1 50 8Z',
  english: 'M6 6H94V58C94 88 70 106 50 116C30 106 6 88 6 58Z',
  banner: 'M8 6H92V112L50 92L8 112Z',
  modern: 'M50 4L94 22V74L50 116L6 74V22Z',
}

const KIT_PATH = 'M30 8L42 14H58L70 8L96 26L86 48L76 42V114H24V42L14 48L4 26Z'

function Pattern({ pattern, a, b }: { pattern: ClubPattern; a: string; b: string }) {
  return (
    <>
      <rect width="100" height="130" fill={a} />
      {pattern === 'sash' ? <path d="M-10 22L22 -10L112 96L86 128Z" fill={b} /> : null}
      {pattern === 'stripes'
        ? [14, 43, 72].map((x) => <rect key={x} x={x} width="14" height="130" fill={b} />)
        : null}
      {pattern === 'halves' ? <rect x="50" width="60" height="130" fill={b} /> : null}
      {pattern === 'hoop' ? <rect y="42" width="100" height="30" fill={b} /> : null}
      {pattern === 'checker'
        ? [0, 1, 2, 3].flatMap((x) =>
            [0, 1, 2, 3, 4]
              .filter((y) => (x + y) % 2 === 1)
              .map((y) => (
                <rect key={`${x}-${y}`} x={x * 25} y={y * 25} width="25" height="25" fill={b} />
              )),
          )
        : null}
      {pattern === 'pin'
        ? [8, 22, 36, 50, 64, 78, 92].map((x) => (
            <rect key={x} x={x} width="3" height="130" fill={b} />
          ))
        : null}
      {pattern === 'chevron' ? <path d="M0 30L50 66L100 30V56L50 92L0 56Z" fill={b} /> : null}
    </>
  )
}

const hex = (c: ClubColor) => CLUB_COLORS[c]

/** El escudo, con las siglas. Decorativo: el nombre del club va siempre en texto al lado. */
export function ClubCrest({
  look,
  size = 92,
  className,
  muted = false,
}: {
  look: ClubLook
  size?: number
  className?: string
  /** Apagado (el club del que se sale, el escudo de fondo). */
  muted?: boolean
}) {
  const clip = useId()
  const d = SHIELD_PATHS[look.shield]
  return (
    <svg
      viewBox="0 0 100 120"
      height={size}
      width={(size * 100) / 120}
      className={className}
      aria-hidden="true"
      style={muted ? { filter: 'saturate(.35) brightness(.7)' } : undefined}
    >
      <clipPath id={clip}>
        <path d={d} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <Pattern pattern={look.pattern} a={hex(look.colorA)} b={hex(look.colorB)} />
      </g>
      <path d={d} fill="none" stroke="#fff" strokeWidth="5" />
      {look.initials ? (
        <text
          x="50"
          y="72"
          textAnchor="middle"
          className="rc-svg-text"
          fontSize={look.initials.length > 2 ? 30 : 36}
          fill="#fff"
          stroke="#050a17"
          strokeWidth="6"
          paintOrder="stroke"
        >
          {look.initials}
        </text>
      ) : null}
    </svg>
  )
}

/** La camiseta, con el número y (si va) el apodo arriba. */
export function ClubKit({
  look,
  number,
  nickname,
  size = 110,
  className,
}: {
  look: Pick<ClubLook, 'pattern' | 'colorA' | 'colorB'>
  number?: number | null
  nickname?: string | null
  size?: number
  className?: string
}) {
  const clip = useId()
  const label = nickname ? nickname.slice(0, 10).toUpperCase() : null
  return (
    <svg
      viewBox="0 0 100 120"
      height={size}
      width={(size * 100) / 120}
      className={className}
      aria-hidden="true"
    >
      <clipPath id={clip}>
        <path d={KIT_PATH} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <Pattern pattern={look.pattern} a={hex(look.colorA)} b={hex(look.colorB)} />
      </g>
      <path
        d={KIT_PATH}
        fill="none"
        stroke="rgba(255,255,255,.55)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {label ? (
        <text
          x="50"
          y="40"
          textAnchor="middle"
          className="rc-svg-text"
          fontSize={label.length > 6 ? 10 : 13}
          fill="#fff"
          stroke="#050a17"
          strokeWidth="4"
          paintOrder="stroke"
        >
          {label}
        </text>
      ) : null}
      {number ? (
        <text
          x="50"
          y={label ? 92 : 84}
          textAnchor="middle"
          className="rc-svg-text"
          fontSize={number > 9 ? 38 : 46}
          fill="#fff"
          stroke="#050a17"
          strokeWidth="6"
          paintOrder="stroke"
        >
          {number}
        </text>
      ) : null}
    </svg>
  )
}

/** El escudo punteado con candado: todavía no se ve qué club es, o el link no anda. */
export function LockedCrest({ size = 150 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 100 120"
      height={size}
      width={(size * 100) / 120}
      aria-hidden="true"
      className="rc-locked"
    >
      <path
        d={SHIELD_PATHS.swiss}
        fill="rgba(25,255,156,.04)"
        stroke="var(--rs-pitch)"
        strokeWidth="2.5"
        strokeDasharray="7 6"
      />
      <rect
        x="34"
        y="52"
        width="32"
        height="26"
        rx="5"
        fill="none"
        stroke="var(--rs-pitch)"
        strokeWidth="5"
      />
      <path d="M40 52V44a10 10 0 0 1 20 0v8" fill="none" stroke="var(--rs-pitch)" strokeWidth="5" />
    </svg>
  )
}

/** La cinta de capitán (C) o subcapitán (S). */
export function Armband({ letter = 'C' }: { letter?: 'C' | 'S' }) {
  return (
    <svg viewBox="0 0 40 28" width="34" height="24" aria-hidden="true" className="rc-armb">
      <rect x="2" y="3" width="36" height="22" rx="6" fill="var(--rs-pitch)" />
      <text
        x="20"
        y="19.5"
        textAnchor="middle"
        className="rc-svg-text"
        fontSize="15"
        fill="var(--rs-on-pitch)"
      >
        {letter}
      </text>
    </svg>
  )
}

type Tone = 'club' | 'gold' | 'dim' | 'neutral'

/** La atmósfera de arriba de la pantalla: los colores del club, una banda y el escudo gigante. */
export function ClubAtmosphere({ look, tone = 'club' }: { look?: ClubLook | null; tone?: Tone }) {
  const style = (look ? { '--ca': hex(look.colorA), '--cb': hex(look.colorB) } : undefined) as
    | CSSProperties
    | undefined
  return (
    <div className="rc-atm" data-tone={tone} style={style} aria-hidden="true">
      {tone === 'gold' ? <div className="rc-rays" /> : null}
      <div className="rc-band" />
      <div className="rc-band rc-band--thin" />
      {look ? (
        <div className="rc-wmk">
          <ClubCrest look={{ ...look, initials: '' }} size={420} />
        </div>
      ) : null}
    </div>
  )
}

/** El cartelito en diagonal arriba del título ("CLUB FUNDADO", "PASE EN ESPERA"). */
export function Kicker({
  children,
  tone = 'pitch',
}: {
  children: ReactNode
  tone?: 'pitch' | 'gold' | 'amber' | 'neutral'
}) {
  return (
    <p className="rc-kick" data-tone={tone}>
      <span>{children}</span>
    </p>
  )
}

/** Medidor de N segmentos en diagonal. */
export function ClubMeter({
  total,
  on,
  tone = 'pitch',
}: {
  total: number
  on: number
  tone?: 'pitch' | 'gold' | 'amber'
}) {
  return (
    <div className="rs-meter rc-meter" data-tone={tone} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-on={i < on} />
      ))}
    </div>
  )
}
