/**
 * Versión de las reglas de RIVAL que se guarda al aceptar la carta (`rival_card_accept`). El texto
 * vive en `docs/producto/rival.md` y se muestra en `/rival/reglas`: si cambia de fondo después
 * de que alguien lo aceptó, esta versión cambia.
 */
export const RIVAL_CARD_TERMS_VERSION = 'rival-fase1-2026-12-24'

/**
 * ¿Aceptó una versión anterior? Las pantallas de RIVAL piden la vigente antes de escribir. Sin
 * carta no hay nada que comparar: la base ya pide el apodo (`rival_welcome_required`).
 */
export function hasOutdatedRivalTerms(card: { termsVersion: string } | null): boolean {
  return card !== null && card.termsVersion !== RIVAL_CARD_TERMS_VERSION
}

/** La página de las reglas (link de "Al seguir aceptás las reglas de RIVAL"). */
export const RIVAL_RULES_PATH = '/rival/reglas'
