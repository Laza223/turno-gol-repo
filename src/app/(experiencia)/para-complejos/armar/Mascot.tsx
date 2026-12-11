export type MascotState = 'reposo' | 'habla' | 'festeja' | 'cabeza'

const INK = '#0f172a'
const SKIN = '#f8fafc'
const JERSEY = '#10b981'
const JERSEY_DARK = '#047857'

/**
 * Personaje de la experiencia de venta: cabeza de pelota clásica y camiseta de TurnoGol.
 * Dibujo vectorial por partes; los gestos son CSS sobre `data-state` (experiencia.css).
 * Decorativo: lo que dice va siempre escrito en el globo de al lado.
 */
export function Mascot({ state = 'reposo', size = 120 }: { state?: MascotState; size?: number }) {
  return (
    <svg
      className="xp-masc"
      data-state={state}
      viewBox="0 0 200 250"
      width={size}
      height={(size * 250) / 200}
      aria-hidden
      focusable="false"
    >
      <defs>
        <clipPath id="xp-masc-clip">
          <circle cx="100" cy="80" r="58" />
        </clipPath>
        <radialGradient id="xp-masc-shade" cx="38%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="70%" stopColor="#eef2f7" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </radialGradient>
      </defs>
      <ellipse
        className="xp-masc__shadow"
        cx="100"
        cy="240"
        rx="46"
        ry="7"
        fill="#000"
        opacity="0.2"
      />
      <g className="xp-masc__all">
        <g stroke={SKIN} strokeWidth="13" strokeLinecap="round">
          <line x1="86" y1="204" x2="84" y2="228" />
          <line x1="114" y1="204" x2="116" y2="228" />
        </g>
        <g stroke={INK} strokeWidth="2" fill="none" opacity="0.35">
          <line x1="79" y1="206" x2="77" y2="226" />
          <line x1="121" y1="206" x2="123" y2="226" />
        </g>
        <ellipse cx="80" cy="233" rx="14" ry="7" fill={INK} />
        <ellipse cx="120" cy="233" rx="14" ry="7" fill={INK} />

        <g className="xp-masc__arm xp-masc__arm--l">
          <line
            x1="70"
            y1="150"
            x2="48"
            y2="184"
            stroke={JERSEY}
            strokeWidth="15"
            strokeLinecap="round"
          />
          <circle cx="46" cy="188" r="9" fill={SKIN} stroke={INK} strokeWidth="2" />
        </g>
        <g className="xp-masc__arm xp-masc__arm--r">
          <line
            x1="130"
            y1="150"
            x2="152"
            y2="184"
            stroke={JERSEY}
            strokeWidth="15"
            strokeLinecap="round"
          />
          <circle cx="154" cy="188" r="9" fill={SKIN} stroke={INK} strokeWidth="2" />
        </g>

        <path d="M66 190 L134 190 L138 212 L104 212 L100 202 L96 212 L62 212 Z" fill={INK} />
        <path d="M64 146 Q100 130 136 146 L140 194 Q100 202 60 194 Z" fill={JERSEY} />
        <path d="M84 139 Q100 152 116 139 L112 136 Q100 144 88 136 Z" fill="#ffffff" />
        <path d="M60 194 Q100 202 140 194 L139 186 Q100 194 61 186 Z" fill={JERSEY_DARK} />
        <text
          x="100"
          y="176"
          textAnchor="middle"
          fontSize="17"
          fontWeight="900"
          fontStyle="italic"
          fill="#ffffff"
          style={{
            fontFamily: 'var(--font-archivo), system-ui, sans-serif',
            letterSpacing: '-0.04em',
          }}
        >
          TG
        </text>

        <g className="xp-masc__head">
          <circle cx="100" cy="80" r="58" fill="url(#xp-masc-shade)" />
          <g clipPath="url(#xp-masc-clip)" fill={INK}>
            <path d="M100 18 L119 31 L112 52 L88 52 L81 31 Z" />
            <path d="M36 62 L52 54 L64 68 L56 88 L38 90 Z" />
            <path d="M164 62 L148 54 L136 68 L144 88 L162 90 Z" />
            <path d="M62 128 L80 122 L92 134 L86 150 L64 146 Z" />
            <path d="M138 128 L120 122 L108 134 L114 150 L136 146 Z" />
          </g>
          <g
            clipPath="url(#xp-masc-clip)"
            stroke="#94a3b8"
            strokeWidth="1.5"
            fill="none"
            opacity="0.7"
          >
            <path d="M88 52 L64 68 M112 52 L136 68 M56 88 L80 122 M144 88 L120 122" />
          </g>
          <circle cx="100" cy="80" r="58" fill="none" stroke={INK} strokeWidth="3" />

          <g stroke={INK} strokeWidth="4" strokeLinecap="round" fill="none">
            <path className="xp-masc__brow xp-masc__brow--l" d="M72 64 Q82 58 92 64" />
            <path className="xp-masc__brow xp-masc__brow--r" d="M108 64 Q118 58 128 64" />
          </g>
          <g className="xp-masc__eyes">
            <ellipse cx="83" cy="85" rx="7" ry="9.5" fill={INK} />
            <ellipse cx="117" cy="85" rx="7" ry="9.5" fill={INK} />
            <circle cx="85.5" cy="81" r="2.6" fill="#fff" />
            <circle cx="119.5" cy="81" r="2.6" fill="#fff" />
          </g>
          <path
            className="xp-masc__smile"
            d="M88 105 Q100 115 112 105"
            stroke={INK}
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
          <ellipse className="xp-masc__open" cx="100" cy="108" rx="10" ry="8" fill={INK} />
          <ellipse className="xp-masc__open" cx="100" cy="112" rx="5.5" ry="3.2" fill="#fb7185" />
        </g>
      </g>
    </svg>
  )
}
