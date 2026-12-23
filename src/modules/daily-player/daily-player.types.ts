export type DailyPlayer = {
  /** Lo que se adivina: apellido o apodo, en mayúsculas, sin acentos ni espacios. La Ñ se conserva. */
  word: string
  /** El nombre como se muestra al terminar. */
  name: string
  /** Su selección. */
  country: string
  /** Mundiales a los que fue con esa selección, desde 1978. Puede haber anteriores. */
  worldCups: readonly number[]
}

export type DailyPuzzle = {
  /** Día calendario argentino, `YYYY-MM-DD`. */
  date: string
  player: DailyPlayer
}

/** `hit`, en su lugar. `near`, está en otro lugar. `miss`, no está. */
export type LetterMark = 'hit' | 'near' | 'miss'
