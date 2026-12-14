import { cn } from '@/lib/utils'

/**
 * Guirnalda de luces de la temporada (Navidad 2026, `src/shared/season/navidad.ts`): un cable en
 * ondas con lamparitas rojas, doradas, verdes y blancas, colgada arriba del hero. Titila solo con
 * opacidad (barato en el celu, no es vidrio) y queda quieta con "reducir movimiento".
 *
 * El dibujo mide 2400 × 80 y se recorta al centro (`slice`) a escala 1: en el celu se ven dos
 * ondas y en la compu cinco o seis, siempre con lamparitas del mismo tamaño.
 * Lleva `season-only`: se renderiza siempre y lo muestra solo `html[data-season]`.
 */

const WAVE = 300
const WAVES = 8
const TOP = 6
const SAG = 84 // control de la curva: la onda baja hasta TOP + SAG / 2
const COLORS = ['#ef4444', '#fbbf24', '#34d399', '#f8fafc'] as const
const T_STEPS = [0.14, 0.38, 0.62, 0.86]

type Bulb = { x: number; y: number; color: string; i: number }

function bulbs(): Bulb[] {
  const out: Bulb[] = []
  for (let w = 0; w < WAVES; w++) {
    for (const t of T_STEPS) {
      const i = out.length
      out.push({
        x: w * WAVE + WAVE * t,
        y: TOP + 2 * SAG * t * (1 - t),
        color: COLORS[i % COLORS.length],
        i,
      })
    }
  }
  return out
}

const WIRE = Array.from(
  { length: WAVES },
  (_, w) => `Q${w * WAVE + WAVE / 2} ${TOP + SAG} ${(w + 1) * WAVE} ${TOP}`,
).join(' ')

export function LucesNavidad({ className }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${WAVE * WAVES} 80`}
      preserveAspectRatio="xMidYMin slice"
      aria-hidden
      focusable="false"
      className={cn('season-only season-lights pointer-events-none', className)}
    >
      <path d={`M0 ${TOP} ${WIRE}`} className="season-lights__wire" fill="none" strokeWidth="2" />
      {bulbs().map((b) => (
        <g
          key={b.i}
          className="season-lights__bulb"
          style={{ animationDelay: `${(b.i % 5) * -0.55}s` }}
        >
          <circle cx={b.x} cy={b.y + 15} r="13" fill={b.color} opacity="0.28" />
          <rect x={b.x - 3.5} y={b.y} width="7" height="6" rx="1.5" fill="#334155" />
          <ellipse cx={b.x} cy={b.y + 14} rx="5.5" ry="8.5" fill={b.color} />
        </g>
      ))}
    </svg>
  )
}
