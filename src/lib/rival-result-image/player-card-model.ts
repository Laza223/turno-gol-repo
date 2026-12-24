/**
 * Modelo de la imagen 9:16 de Tu Carta (maqueta 1A de la cuenta de jugador). Lo arma
 * `buildPlayerCardModel` (`modules/rival/card-image.ts`); el dibujo solo pinta esto.
 *
 * Es la única imagen de RIVAL que puede llevar una foto (decisión del dueño 2026-12-22): la propia, en
 * la Carta propia y compartida por su dueño. Las tarjetas de resultados siguen sin fotos. La división
 * no está acá a propósito: no se muestra.
 */
export type PlayerCardModel = {
  /** "Delantero". `null` = todavía no eligió puesto. */
  position: string | null
  nickname: string
  /** Achique del apodo para que entre en un renglón (0 a 1). */
  nicknameScale: number
  initial: string
  /** La foto propia como `data:image/png;base64,…`. `null` = sale la cara dibujada o la inicial. */
  photo: string | null
  /** Solo con club oficial. `null` = "Agente libre". */
  club: { name: string; number: number; initials: string; crest: string } | null
  /** La cinta de abajo: "Referente". `null` = todavía sin marco. */
  ribbon: { text: string; from: string; to: string } | null
  /** Rutas de los dibujos en `public/brand-assets/rival/carta/`. */
  art: { front: string; frame: string; face: string | null; badges: string[] }
}

/** Los mismos dibujos, ya cargados como `data:`. */
export type PlayerCardArt = PlayerCardModel['art']
