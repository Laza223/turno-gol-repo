import type { GridOption } from '@/modules/rival/matchday.types'

// Textos del vínculo con el turno de la grilla, aparte de los componentes de `GridLinkParts.tsx`
// (un archivo de componentes que exporta otra cosa rompe el Fast Refresh).

/** "Cancha 2 · Fútbol 5". */
export const optionLabel = (o: Pick<GridOption, 'courtName' | 'format'>) =>
  `${o.courtName} · Fútbol ${o.format}`

/** Por qué es este turno: a tu nombre, al nombre que escribiste o el turno fijo del grupo. */
export function foundReason(o: Pick<GridOption, 'source'>, byWrittenName: boolean): string {
  if (o.source === 'fijo') return 'Es el mismo turno fijo del grupo.'
  if (o.source === 'own') return 'Es tu reserva.'
  return byWrittenName
    ? 'Lo anotó el complejo a ese nombre.'
    : 'Te lo anotó el complejo a tu nombre.'
}
