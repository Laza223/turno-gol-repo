/**
 * Modelo de la tarjeta 9:16 del resultado de RIVAL (Blueprint 4B, maquetas T1–T2). Es el contrato
 * entre el armado puro (`buildResultCardModel`, en `modules/rival/result-card.ts`) y el dibujo
 * (`plate.tsx`): el dibujo no sabe de partidos, plantel ni personas, solo pinta esto.
 *
 * Vive en `lib` para que `modules` lo importe hacia abajo (depcruise prohíbe `lib → modules`).
 *
 * Reglas que se cumplen ANTES de llegar acá (revisión legal 2026-12-12): ningún nombre en "Solo
 * marcador"; nunca quién hizo un gol en contra; un invitado sin cuenta es "Invitado"; ni fotos ni
 * precios. El dibujo no tiene ninguna imagen.
 */

export const CARD_WIDTH = 1080
export const CARD_HEIGHT = 1920

/** Cuántos goleadores entran por lado. El resto va a "+N". */
export const MAX_SCORERS_PER_SIDE = 3

export type ResultCardHighlights = {
  /** "Nico 2", "Fede 1", ya saneados. Solo goles a favor de cada lado. */
  whiteScorers: string[]
  bibScorers: string[]
  /** Goleadores que no entraron, por lado. */
  whiteMore: number
  bibMore: number
  /** Apodo de la Figura, o "Invitado". */
  figura: string | null
}

export type ResultCardModel = {
  /** "COMPLEJO NORTE · CANCHA 2 · F5" con turno; "COMPLEJO NORTE · FÚTBOL 5" sin turno. */
  venue: string
  /** "Martes 15 dic · 21:00". */
  when: string
  /** Turno reservado: punto verde y "Cargado por el equipo"; si no, gris y "Sin cancha verificada". */
  verified: boolean
  /** `false` = "Guardar solo el marcador": sin "Sin pechera / Con pechera". */
  split: boolean
  whiteScore: number
  bibScore: number
  /** `null` en "Solo marcador". */
  highlights: ResultCardHighlights | null
}
