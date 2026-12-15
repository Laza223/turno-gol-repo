'use client'

import { useEffect, useRef, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'

/**
 * Guirnalda de la temporada (Navidad 2026, `src/shared/season/navidad.ts`): la cancha de noche,
 * decorada. Las lamparitas se prenden del centro hacia los costados, como los reflectores, y
 * después titilan despacio y se hamacan apenas desde su enganche, cada una a su ritmo. Del centro cuelga una pelota como adorno de
 * arbolito, que se hamaca al prenderse y cada vez que la tocan.
 *
 * El dibujo mide 2400 × 132 y se recorta al centro (`slice`) a escala 1: en el celu se ven dos
 * ondas y en la compu cinco o seis, con lamparitas siempre del mismo tamaño y la pelota siempre al
 * medio. Los degradés son de `SeasonDefs`; los colores y el movimiento, de `globals.css`.
 *
 * Fuera de pantalla las animaciones se pausan (`data-paused`). Con "reducir movimiento" no se
 * mueve nada: las luces quedan prendidas y quietas. Lleva `season-only`.
 */

const W = 2400
const H = 132
const CENTER = W / 2
const WAVE = 300
/** La onda del medio tiene su punto más bajo en el centro: la pelota cuelga de ahí. */
const START = CENTER - WAVE * 4.5
const WAVES = 9
const TOP = 8
const SAG = 92 // control de la curva: el punto más bajo queda en TOP + SAG / 2
const COLORS = ['red', 'gold', 'green', 'blue'] as const
const T_STEPS = [0.15, 0.37, 0.63, 0.85]

type Bulb = { x: number; y: number; color: string; tilt: number; d: number; i: number }

function wavePoint(x0: number, t: number) {
  // Punto REAL de la curva cuadrática del cable (control en TOP + SAG): y = TOP + 2·SAG·t·(1−t).
  return { x: x0 + WAVE * t, y: TOP + 2 * SAG * t * (1 - t) }
}

const WAVE_DATA = Array.from({ length: WAVES }, (_, w) => {
  const x0 = START + w * WAVE
  const bulbs: Bulb[] = T_STEPS.map((t, k) => {
    const i = w * T_STEPS.length + k
    const p = wavePoint(x0, t)
    // Cuelga por su peso: casi vertical, con una pizca de la pendiente del cable donde se engancha.
    const slope = (2 * SAG * (1 - 2 * t)) / WAVE
    const tilt = Math.round(((Math.atan(slope) * 180) / Math.PI) * 0.3)
    const d = Math.round((Math.abs(p.x - CENTER) / WAVE) * 110)
    return { ...p, color: COLORS[i % COLORS.length], tilt, d, i }
  })
  return {
    x0,
    path: `M${x0} ${TOP}Q${x0 + WAVE / 2} ${TOP + SAG} ${x0 + WAVE} ${TOP}`,
    bulbs,
  }
})

function BulbShape({ b }: { b: Bulb }) {
  return (
    <g transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.tilt})`}>
      {/* Enganche: un anillito sobre el cable, de donde cuelga el portalámparas. */}
      <circle r="2.6" className="season-lights__clip" />
      <g
        className="season-lights__bulb"
        style={
          {
            '--d': `${b.d}ms`,
            '--tw': `${2.6 + (b.i % 3) * 0.9}s`,
            '--sw': `${4.2 + (b.i % 4) * 0.7}s`,
            '--sw-delay': `${-((b.i * 0.83) % 4)}s`,
          } as CSSProperties
        }
      >
        <circle className="season-lights__glow" cy="20" r="27" fill={`url(#tg-glow-${b.color})`} />
        <rect x="-1" y="0" width="2" height="3" className="season-lights__clip" />
        <rect x="-4" y="2" width="8" height="7" rx="1.6" fill="url(#tg-cap)" />
        <path
          className="season-lights__glass"
          d="M0 8C6 8 8.5 15 8.5 20C8.5 27 4 31 0 34C-4 31-8.5 27-8.5 20C-8.5 15-6 8 0 8Z"
          fill={`url(#tg-bulb-${b.color})`}
        />
        <ellipse cx="-3" cy="17" rx="1.7" ry="4.2" className="sd-fill-shine-strong" />
      </g>
    </g>
  )
}

/** La pelota-adorno: hilo, capuchón dorado con moño y una pelota de gajos. */
function BallOrnament() {
  const lowest = TOP + SAG / 2
  return (
    <g className="season-ball" style={{ transformOrigin: `${CENTER}px ${lowest}px` }}>
      <line
        x1={CENTER}
        y1={lowest}
        x2={CENTER}
        y2={lowest + 16}
        className="season-lights__wire"
        strokeWidth="1.5"
      />
      <g transform={`translate(${CENTER} ${lowest + 16})`}>
        {/* Moño */}
        <path d="M0 2C-6-6-14-4-12 2C-11 6-5 5 0 2Z" className="sd-fill-ribbon" />
        <path d="M0 2C6-6 14-4 12 2C11 6 5 5 0 2Z" className="sd-fill-ribbon" />
        <rect x="-6" y="1" width="12" height="8" rx="2" fill="url(#tg-gold)" />
      </g>
      <g transform={`translate(${CENTER} ${lowest + 42})`}>
        <circle r="17" fill="url(#tg-ball)" />
        {/* Pelota clásica: hexágono blanco al frente, tres pentágonos negros alrededor y las
            costuras hacia el borde. Dibujada en un radio de 100 y achicada a 17. */}
        <g clipPath="url(#tg-ball-clip)">
          <g transform="scale(0.17)">
            <g className="sd-fill-ball-patch">
              <path d="M-19 -25L19 -25L31 -61L0 -83L-31 -61Z" />
              <path d="M38.1 8L19.1 41L44.3 69.3L78.8 53.5L75.3 15.7Z" />
              <path d="M-19.1 41L-38.1 8L-75.3 15.7L-78.8 53.5L-44.3 69.3Z" />
            </g>
            <path
              d="M31 -61L47.1 -92.7M0 -83L0 -104M-31 -61L-47.1 -92.7M44.3 69.3L55.9 87.7M78.8 53.5L86 58.4M75.3 15.7L101.8 21.2M-75.3 15.7L-101.8 21.2M-78.8 53.5L-86 58.4M-44.3 69.3L-55.9 87.7M-19 -24.9L19 -24.9L38 8L19 40.9L-19 40.9L-38 8Z"
              className="sd-ball-seam"
              fill="none"
              strokeWidth="5"
              strokeLinejoin="round"
            />
          </g>
        </g>
        <circle r="16.4" className="sd-ball-outline" fill="none" strokeWidth="1.2" />
        <ellipse
          cx="-6"
          cy="-7"
          rx="4.5"
          ry="2.6"
          transform="rotate(-35 -6 -7)"
          className="sd-fill-shine-strong"
        />
      </g>
    </g>
  )
}

export function LucesNavidad({ className }: { className?: string }) {
  const ref = useRef<SVGSVGElement>(null)

  // Una animación que nadie ve no tiene que gastar batería: fuera de pantalla, en pausa.
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) el.removeAttribute('data-paused')
      else el.setAttribute('data-paused', '')
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMin slice"
      aria-hidden
      focusable="false"
      className={cn('season-only season-lights', className)}
    >
      {WAVE_DATA.map((wave, w) => (
        <g key={wave.x0} className="season-lights__wave">
          <path d={wave.path} className="season-lights__wire" fill="none" strokeWidth="2" />
          <path
            d={wave.path}
            className="season-lights__wire season-lights__wire--twist"
            fill="none"
            strokeWidth="1.2"
            strokeDasharray="5 7"
            transform="translate(0 1.5)"
          />
          {wave.bulbs.map((b) => (
            <BulbShape key={b.i} b={b} />
          ))}
          {w === 4 && <BallOrnament />}
        </g>
      ))}
    </svg>
  )
}
