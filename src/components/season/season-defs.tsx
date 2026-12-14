/**
 * Degradés de la decoración de Navidad 2026 (`src/shared/season/navidad.ts`), definidos UNA vez
 * por documento. Un gorro o una lamparita los referencian con `url(#tg-…)`: si cada SVG trajera
 * los suyos, los ids se repetirían y Chrome no pinta un degradé cuyo primer dueño está oculto
 * (el logo del celu va con `lg:hidden`). Por eso este SVG no lleva `season-only`: con
 * `display:none` los degradés dejan de existir para los demás.
 *
 * Los colores viven en `globals.css` (clases `sd-*`), no en el JSX.
 */
export function SeasonDefs() {
  return (
    <svg
      aria-hidden
      focusable="false"
      className="pointer-events-none absolute h-0 w-0 overflow-hidden"
    >
      <defs>
        {/* Gorro */}
        <linearGradient id="tg-hat-cone" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="sd-cone-a" />
          <stop offset="0.55" className="sd-cone-b" />
          <stop offset="1" className="sd-cone-c" />
        </linearGradient>
        <linearGradient id="tg-hat-fold" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" className="sd-fold-a" />
          <stop offset="1" className="sd-fold-b" />
        </linearGradient>
        <linearGradient id="tg-hat-fur" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="sd-fur-a" />
          <stop offset="0.6" className="sd-fur-b" />
          <stop offset="1" className="sd-fur-c" />
        </linearGradient>
        <radialGradient id="tg-hat-pom" cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" className="sd-fur-a" />
          <stop offset="0.55" className="sd-fur-b" />
          <stop offset="1" className="sd-fur-c" />
        </radialGradient>
        <radialGradient id="tg-shadow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" className="sd-shadow-a" />
          <stop offset="1" className="sd-shadow-b" />
        </radialGradient>

        {/* Lamparitas: el vidrio (claro arriba a la izquierda) y el halo de cada color */}
        {(['red', 'gold', 'green', 'blue'] as const).map((c) => (
          <radialGradient key={`b-${c}`} id={`tg-bulb-${c}`} cx="0.35" cy="0.35" r="0.8">
            <stop offset="0" className={`sd-${c}-a`} />
            <stop offset="0.45" className={`sd-${c}-b`} />
            <stop offset="1" className={`sd-${c}-c`} />
          </radialGradient>
        ))}
        {(['red', 'gold', 'green', 'blue'] as const).map((c) => (
          <radialGradient key={`g-${c}`} id={`tg-glow-${c}`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" className={`sd-${c}-glow`} />
            <stop offset="1" className={`sd-${c}-glow sd-clear`} />
          </radialGradient>
        ))}
        <linearGradient id="tg-cap" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" className="sd-cap-a" />
          <stop offset="0.45" className="sd-cap-b" />
          <stop offset="1" className="sd-cap-c" />
        </linearGradient>

        {/* Pelota-adorno */}
        <radialGradient id="tg-ball" cx="0.36" cy="0.3" r="0.8">
          <stop offset="0" className="sd-ball-a" />
          <stop offset="0.6" className="sd-ball-b" />
          <stop offset="1" className="sd-ball-c" />
        </radialGradient>
        <linearGradient id="tg-gold" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" className="sd-brass-a" />
          <stop offset="0.5" className="sd-brass-b" />
          <stop offset="1" className="sd-brass-c" />
        </linearGradient>
        <clipPath id="tg-ball-clip">
          <circle cx="0" cy="0" r="17" />
        </clipPath>
      </defs>
    </svg>
  )
}
