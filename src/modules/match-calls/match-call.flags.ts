import { isFeatureEnabled } from '@/shared/feature-flags'

/**
 * "Se busca" desde el panel. Lee SOLO la fila global (migr. 150, nace prendida): es el interruptor
 * para apagarlo en todos los complejos sin volver a publicar. No depende del flag `rival`.
 */
export function isMatchCallsEnabled(): Promise<boolean> {
  return isFeatureEnabled('match_calls')
}
