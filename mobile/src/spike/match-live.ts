import type { MatchLive } from './match-live.types'

/** Metro elige `.ios` o `.android`. Este archivo cubre los tipos y cualquier otra plataforma. */
export const matchLive: MatchLive = {
  start: async () => {
    throw new Error('Solo en iPhone y Android')
  },
  stop: async () => undefined,
  onRemoteStartToken: () => () => undefined,
}
