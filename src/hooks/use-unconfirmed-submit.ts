'use client'

import { startTransition, useState } from 'react'
import * as Sentry from '@sentry/nextjs'
import { isUncheckedKeyRejection } from '@/shared/types/action-result'

/**
 * La clientIdempotencyKey de un envío cuya respuesta puede no llegar.
 *
 * Si la red corta una request que SÍ entró, hay dos formas de registrar dos
 * veces o de perder lo nuevo, y las dos pasaron en `/caja`:
 * - armar key nueva para el reintento (al reabrir el diálogo): el servidor lo
 *   inserta de nuevo;
 * - dejar mandar OTRA cosa con la key vieja (otro ticket, otro monto): el
 *   servidor lo toma por reintento del primero, contesta éxito y lo nuevo no
 *   se registra.
 *
 * El servidor no puede distinguir un reintento de un envío idéntico con otra
 * intención, así que se resuelve acá: después de un corte, lo único que se
 * puede mandar es ESE mismo intento (`retryPayload`), con la misma key. La key
 * rota cuando el servidor lo resuelve: éxito, o un rechazo dado después de
 * mirarla. Un reintento rechazado SIN mirarla (rol, plan, límite de pedidos,
 * ver `rejectUncheckedKey`) no dice nada sobre el primer envío: el intento
 * sigue, con el motivo en `retryRejection`. Como ese motivo puede no irse nunca,
 * ahí se ofrece `discard`.
 *
 * Mismo criterio que el panel de cobro de un turno (R3 de
 * docs/audit/2026-09-16-revision-tanda-319-324.md), con una diferencia a
 * propósito: el panel guarda el intento por turno (`unconfirmed-charges`) y deja
 * seguir con otro, y acá el intento traba el diálogo aunque se reabra para OTRA
 * fila o producto. Si se abandonara, volver después a la primera fila armaría key
 * nueva y el reintento se registraría dos veces.
 *
 * El estado vive en el componente que llama al hook: si se desmonta, se pierde.
 */
export type UnconfirmedSubmit<P> = {
  /** El intento que salió sin respuesta. Mientras no sea null, no se manda otra cosa. */
  retryPayload: P | null
  /** Con qué motivo rechazaron el último reintento sin mirar la key. */
  retryRejection: string | null
  /**
   * Abandona el intento sin saber si entró; el próximo envío va con key nueva.
   * Quien lo llama tiene que refrescar y no dejar lo mismo cargado para mandar.
   */
  discard: () => void
  /**
   * Manda `payload` con la key vigente. Devuelve la respuesta del servidor, o
   * `null` si el envío sigue sin resolverse (la request no volvió, o rechazaron
   * el reintento sin mirar la key): queda como `retryPayload` y el caller no
   * tiene nada que hacer.
   */
  send: <R>(
    payload: P,
    request: (payload: P, clientIdempotencyKey: string) => Promise<R>,
  ) => Promise<R | null>
}

type Attempt<P> = { key: string; payload: P; rejection: string | null }

export function useUnconfirmedSubmit<P>(): UnconfirmedSubmit<P> {
  const [key, setKey] = useState(() => crypto.randomUUID())
  const [unconfirmed, setUnconfirmed] = useState<Attempt<P> | null>(null)

  const current = unconfirmed?.key === key ? unconfirmed : null

  function resolve() {
    setUnconfirmed(null)
    setKey(crypto.randomUUID())
  }

  async function send<R>(
    payload: P,
    request: (payload: P, clientIdempotencyKey: string) => Promise<R>,
  ): Promise<R | null> {
    const sentKey = key
    const isRetry = current !== null
    // `send` corre adentro del startTransition(async) del componente, y después
    // del await un set* suelto ya no es parte de esa transición: el aviso de
    // reintento se pintaba un render antes de que `pending` bajara, con los
    // controles todavía deshabilitados. Envuelto, toma el carril de la acción en
    // curso y sale en el mismo commit.
    const keep = (rejection: string | null) =>
      startTransition(() => setUnconfirmed({ key: sentKey, payload, rejection }))
    try {
      const res = await request(payload, sentKey)
      if (isRetry && isUncheckedKeyRejection(res)) {
        keep(res.error)
        return null
      }
      // Cuando el servidor resuelve queda fuera de la transición a propósito: la
      // key tiene que rotar ya, y si el componente después llama a
      // router.refresh(), la transición espera al RSC.
      resolve()
      return res
    } catch (err) {
      Sentry.captureException(err)
      keep(null)
      return null
    }
  }

  return {
    retryPayload: current?.payload ?? null,
    retryRejection: current?.rejection ?? null,
    discard: resolve,
    send,
  }
}
