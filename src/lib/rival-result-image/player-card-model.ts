/**
 * Modelo de la imagen 9:16 de Tu Carta (Sprint 4, maquetas de la tanda 1). Lo arma
 * `buildPlayerCardModel` (`modules/rival/card-image.ts`); el dibujo solo pinta esto.
 *
 * Es la única imagen de RIVAL que puede llevar una foto (decisión del dueño 2026-12-22): la propia, en
 * la Carta propia y compartida por su dueño. Las tarjetas de resultados siguen sin fotos. La división
 * no está acá a propósito: no se muestra.
 */
export type PlayerCardStat = { label: string; value: number; gold?: boolean }

export type PlayerCardModel = {
  /** "DEL". `null` = todavía no eligió puesto. */
  position: string | null
  nickname: string
  /** Achique del apodo para que entre en un renglón (0 a 1). */
  nicknameScale: number
  initial: string
  /** La foto propia como `data:image/png;base64,…`. `null` = sale la inicial. */
  photo: string | null
  /** Solo con club oficial. `null` = "Agente libre". */
  club: { name: string; number: number; initials: string; crest: string } | null
  /** Solo lo que es mayor que cero. */
  stats: PlayerCardStat[]
}
