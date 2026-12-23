import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { wasNicknameRemoved } from '@/modules/rival/safety.service'
import { acceptCardAction } from '../matchday-actions'
import { chooseNewNicknameAction } from '../safety-actions'
import { NicknameRemovedPrompt } from './NicknameRemovedPrompt'
import { TermsPrompt } from './TermsPrompt'

/**
 * Lo que RIVAL pide al entrar a quien ya tiene Carta: otro apodo si TurnoGol sacó el anterior, o
 * aceptar las reglas si cambiaron. Uno solo a la vez: elegir apodo ya las acepta.
 */
export async function RivalCardPrompts({
  playerId,
  card,
}: {
  playerId: string | null
  card: { nickname: string; termsVersion: string } | null
}) {
  if (!playerId || !card) return null
  // "Jugador" es el relleno: solo entonces vale la pena preguntarle a la base.
  if (card.nickname === 'Jugador' && (await wasNicknameRemoved(playerId))) {
    return <NicknameRemovedPrompt chooseAction={chooseNewNicknameAction} />
  }
  if (!hasOutdatedRivalTerms(card)) return null
  return <TermsPrompt nickname={card.nickname} acceptAction={acceptCardAction} />
}
