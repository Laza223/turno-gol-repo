import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Token del link privado que el complejo le manda a quien pidió el aviso
 * (`/<slug>/se-busca/<id>/mio/<token>`): prueba que quien lo abre recibió ESE link, sin cuenta.
 * Con él se cierra el aviso o se saca el número; no muestra quién se anotó.
 *
 * Es una firma del id del aviso, así que no se guarda y el panel puede volver a armar el mismo link.
 * Mismo secreto que `rival-alert-token.ts` con otro dominio HMAC. Sin vencimiento propio: con el
 * aviso cerrado o el partido empezado ya no hay nada que hacer.
 */
const HMAC_DOMAIN = 'match-call-requester-v1'

function getSecret(): string {
  const s = process.env.IMPERSONATION_COOKIE_SECRET
  if (!s || s.length < 16) {
    throw new Error('IMPERSONATION_COOKIE_SECRET missing or shorter than 16 chars')
  }
  return s
}

export function signMatchCallToken(callId: string): string {
  return createHmac('sha256', getSecret())
    .update(`${HMAC_DOMAIN}:${callId.toLowerCase()}`)
    .digest('base64url')
}

/** Nunca lanza: basura, firma ajena o secreto ausente son `false`. */
export function verifyMatchCallToken(callId: string, token: string): boolean {
  try {
    const a = Buffer.from(token)
    const b = Buffer.from(signMatchCallToken(callId))
    return a.length === b.length && timingSafeEqual(a, b)
  } catch {
    return false
  }
}
