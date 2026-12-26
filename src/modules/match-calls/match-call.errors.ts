import { matchCallErrorCode } from '@/shared/db/pg-errors'

/** Los `RAISE EXCEPTION` de la migr. 150 más los que decide el servicio. */
const MESSAGES = {
  match_call_no_session: 'Entrá con tu cuenta para sumarte.',
  match_call_not_found: 'No encontramos ese aviso.',
  match_call_own: 'Este turno es tuyo: los que se sumen te escriben a vos.',
  match_call_closed: 'Este aviso ya se cerró.',
  match_call_banned: 'No te podés sumar a partidos de este complejo.',
  match_call_suspended: 'Tu cuenta está suspendida en RIVAL. Tus reservas no cambian.',
  match_call_full: 'Ya se anotaron 10. Probá con otro partido.',
  match_call_limit: 'Ya estás anotado en 5 partidos. Bajate de uno para sumarte a este.',
  match_call_booking: 'Solo se puede publicar un turno confirmado que todavía no empezó.',
  match_call_phone: 'Revisá el WhatsApp: poné el código de área y el número.',
} as const

export type MatchCallErrorCode = keyof typeof MESSAGES

export class MatchCallError extends Error {
  constructor(readonly code: MatchCallErrorCode) {
    super(MESSAGES[code])
    this.name = 'MatchCallError'
  }
}

/** Un error de las funciones `match_call_*`, o `null` si vino de otro lado. */
export function mapMatchCallDbError(err: unknown): MatchCallError | null {
  const code = matchCallErrorCode(err)
  return code && Object.hasOwn(MESSAGES, code)
    ? new MatchCallError(code as MatchCallErrorCode)
    : null
}
