import { cn } from '@/lib/utils'

/**
 * Gorro de Papá Noel de la temporada (Navidad 2026, `src/shared/season/navidad.ts`). Dibujado en
 * una caja de 300 × 240: cono rojo con la punta caída a la derecha, borde y pompón blancos. El
 * blanco lleva un contorno slate fino para no perderse sobre el blanco de la cabecera en claro.
 *
 * Siempre va con `season-only`: se renderiza siempre y lo muestra solo `html[data-season]`.
 */
export function SantaHatShapes({ transform }: { transform?: string }) {
  return (
    <g className="season-only" transform={transform} aria-hidden>
      <path
        d="M34 196C44 118 112 44 222 30C262 25 290 46 294 84C256 76 222 102 210 196Z"
        fill="#d42a3a"
      />
      <path d="M150 64C170 48 196 38 222 34C206 50 182 60 150 64Z" fill="#ef4d5c" />
      <circle cx="290" cy="100" r="27" fill="#f8fafc" stroke="#94a3b8" strokeWidth="6" />
      <rect
        x="12"
        y="178"
        width="230"
        height="54"
        rx="27"
        fill="#f8fafc"
        stroke="#94a3b8"
        strokeWidth="6"
      />
    </g>
  )
}

/**
 * El gorro suelto, para el logotipo de texto (`Logo`): se ubica en `em` sobre la "T", así
 * acompaña cualquier tamaño de letra.
 */
export function SantaHat({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 330 240"
      aria-hidden
      focusable="false"
      className={cn('season-only pointer-events-none', className)}
    >
      <SantaHatShapes />
    </svg>
  )
}
