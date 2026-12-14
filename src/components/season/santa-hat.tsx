import { cn } from '@/lib/utils'

/**
 * Gorro de Papá Noel de la temporada (Navidad 2026, `src/shared/season/navidad.ts`), dibujado en
 * una caja de 340 × 230: el cono con volumen (degradé, pliegue y brillo), la punta caída hacia la
 * izquierda, el borde y el pompón peludos y una sombra suave donde apoya. Los degradés son de
 * `SeasonDefs` (uno por documento); los colores, de `globals.css`.
 *
 * El pompón cuelga de la punta: se hamaca una vez al cargar y otra cada vez que el puntero pasa
 * por el logo (`.season-hat__pom`, `globals.css`). Siempre va con `season-only`.
 */

/** Contorno peludo de una banda horizontal: lomos chicos arriba y abajo, puntas redondas. */
function furBand(x0: number, yTop: number, yBot: number, bumps: number, bump: number): string {
  const r = (yBot - yTop) / 2
  const top = Array.from({ length: bumps }, (_, i) => `q${bump / 2} ${i % 2 ? -6 : -4} ${bump} 0`)
  const bot = Array.from({ length: bumps }, (_, i) => `q${-bump / 2} ${i % 2 ? 6 : 4} ${-bump} 0`)
  return `M${x0 + r} ${yTop}${top.join('')}a${r} ${r} 0 0 1 0 ${2 * r}${bot.join('')}a${r} ${r} 0 0 1 0 ${-2 * r}Z`
}

/** Bola peluda: una circunferencia de lomos. */
function furBall(cx: number, cy: number, r: number, n: number): string {
  const at = (a: number, rr: number) =>
    `${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`
  let d = `M${at(0, r)}`
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2
    const a1 = ((k + 1) / n) * Math.PI * 2
    d += `Q${at((a0 + a1) / 2, r + (k % 2 ? 5 : 3.5))} ${at(a1, r)}`
  }
  return `${d}Z`
}

const BRIM = furBand(94, 148, 204, 13, 15)
const POM = furBall(56, 170, 25, 14)

export function SantaHatShapes({ transform }: { transform?: string }) {
  return (
    <g className="season-only season-hat" transform={transform} aria-hidden>
      {/* Sombra donde apoya el borde */}
      <ellipse cx="214" cy="206" rx="124" ry="11" fill="url(#tg-shadow)" />
      {/* Cono: base a la derecha, sube a la copa y cae hacia la izquierda hasta la punta */}
      <path
        d="M318 160C316 84 278 26 214 22C160 18 112 46 86 94C76 112 68 132 64 150C84 128 104 110 128 104C122 122 118 140 116 160Z"
        fill="url(#tg-hat-cone)"
      />
      {/* Pliegue: la sombra que hace la punta al caer */}
      <path
        d="M128 104C150 70 184 50 218 44C188 64 160 90 142 128C138 118 134 110 128 104Z"
        fill="url(#tg-hat-fold)"
      />
      <path d="M64 150C84 128 104 110 128 104C108 120 88 136 72 158Z" className="sd-fill-tip" />
      {/* Brillo de la tela */}
      <path d="M248 36C282 50 302 92 304 142C292 106 276 70 248 36Z" className="sd-fill-shine" />
      {/* Borde peludo, apenas inclinado */}
      <path d={BRIM} fill="url(#tg-hat-fur)" className="sd-fur-line" />
      <path d="M128 192C180 198 250 198 306 190" className="sd-fur-crease" fill="none" />
      {/* Pompón: cuelga de la punta */}
      <g className="season-hat__pom">
        <path d={POM} fill="url(#tg-hat-pom)" className="sd-fur-line" />
      </g>
    </g>
  )
}

/**
 * El gorro suelto, para el logotipo de texto (`Logo`) y los saludos: se ubica en `em`, así
 * acompaña cualquier tamaño de letra.
 */
export function SantaHat({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 340 230"
      overflow="visible"
      aria-hidden
      focusable="false"
      className={cn('season-only pointer-events-none', className)}
    >
      <SantaHatShapes />
    </svg>
  )
}
