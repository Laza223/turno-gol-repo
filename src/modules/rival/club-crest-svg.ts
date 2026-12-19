import { CLUB_COLORS, type ClubLook, type ClubPattern, type ClubShield } from './club-visual'

/**
 * El escudo de un club como texto SVG, para dibujarlo fuera de React (la tarjeta 9:16 con
 * `next/og`). Mismas formas y diseños que `ClubCrest` (`ClubArt.tsx`), que las toma de acá. Las
 * siglas NO van adentro: satori no tiene fuentes dentro de una imagen, así que las pinta la tarjeta
 * encima.
 */

export const SHIELD_PATHS: Record<ClubShield, string> = {
  swiss:
    'M50 4C66 12 82 14 94 12L94 62C94 92 72 108 50 117C28 108 6 92 6 62L6 12C18 14 34 12 50 4Z',
  french: 'M6 6H94V84Q94 100 78 100H62Q52 100 50 115Q48 100 38 100H22Q6 100 6 84Z',
  round: 'M50 8A50 50 0 0 1 50 112A50 50 0 0 1 50 8Z',
  english: 'M6 6H94V58C94 88 70 106 50 116C30 106 6 88 6 58Z',
  banner: 'M8 6H92V112L50 92L8 112Z',
  modern: 'M50 4L94 22V74L50 116L6 74V22Z',
}

function patternSvg(pattern: ClubPattern, a: string, b: string): string {
  const base = `<rect width="100" height="130" fill="${a}"/>`
  switch (pattern) {
    case 'sash':
      return `${base}<path d="M-10 22L22 -10L112 96L86 128Z" fill="${b}"/>`
    case 'stripes':
      return (
        base +
        [14, 43, 72].map((x) => `<rect x="${x}" width="14" height="130" fill="${b}"/>`).join('')
      )
    case 'halves':
      return `${base}<rect x="50" width="60" height="130" fill="${b}"/>`
    case 'hoop':
      return `${base}<rect y="42" width="100" height="30" fill="${b}"/>`
    case 'checker': {
      const cells: string[] = []
      for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 5; y++) {
          if ((x + y) % 2 === 1) {
            cells.push(`<rect x="${x * 25}" y="${y * 25}" width="25" height="25" fill="${b}"/>`)
          }
        }
      }
      return base + cells.join('')
    }
    case 'pin':
      return (
        base +
        [8, 22, 36, 50, 64, 78, 92]
          .map((x) => `<rect x="${x}" width="3" height="130" fill="${b}"/>`)
          .join('')
      )
    case 'chevron':
      return `${base}<path d="M0 30L50 66L100 30V56L50 92L0 56Z" fill="${b}"/>`
    default:
      return base
  }
}

/** El escudo sin siglas, como `data:image/svg+xml;base64,…` (viewBox 100×120). */
export function crestDataUri(look: Omit<ClubLook, 'initials'>): string {
  const d = SHIELD_PATHS[look.shield]
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120">` +
    `<clipPath id="c"><path d="${d}"/></clipPath>` +
    `<g clip-path="url(#c)">${patternSvg(look.pattern, CLUB_COLORS[look.colorA], CLUB_COLORS[look.colorB])}</g>` +
    `<path d="${d}" fill="none" stroke="#fff" stroke-width="5"/></svg>`
  return `data:image/svg+xml;base64,${btoa(svg)}`
}
