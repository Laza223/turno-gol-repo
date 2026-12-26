import { z } from 'zod'
import { boundedText, uuid } from '@/shared/validation/primitives'
import { MATCH_CALL_KINDS } from './match-call.types'

/** Un fútbol 11 tiene 22 lugares y quien reservó ya ocupa uno. */
const MAX_PLAYERS_WANTED = 21

export const publishMatchCallSchema = z
  .object({
    bookingId: uuid,
    kind: z.enum(MATCH_CALL_KINDS),
    playersWanted: z.number().int().min(1).max(MAX_PLAYERS_WANTED).nullable(),
    /** Vacío = le escriben al complejo. */
    phone: boundedText(30).trim(),
  })
  .refine((v) => (v.kind === 'players') === (v.playersWanted !== null), {
    message: 'Elegí cuántos jugadores faltan.',
  })

export type PublishMatchCallInput = z.infer<typeof publishMatchCallSchema>
