'use client'

import { useSyncExternalStore } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { captureClientException } from '@/lib/sentry-client'
import {
  countAlsoOnRefresh,
  countUnresolved,
  publishOpenSettlements,
  refreshKeepingCharges,
} from '@/components/booking/slot-panel/unconfirmed-charges'
import { isUncheckedKeyRejection } from '@/shared/types/action-result'
import type {
  SettleAbonadoPeriodInput,
  SettlementActionResult,
} from '@/modules/settlements/settlement.types'

/** Un saldado que salió y todavía no se sabe cómo terminó. */
type SettlementAttempt = {
  /** Exactamente lo que se mandó, con su clave. */
  input: SettleAbonadoPeriodInput
  /** Hay un envío en camino. */
  sending: boolean
  /** Ya volvió una vez sin respuesta: hasta resolverlo no se carga otra cosa. */
  inDoubt: boolean
  /** Con qué motivo rechazaron el último reintento sin mirar la clave. */
  rejection: string | null
}

/**
 * Los saldados sin resolver, uno por turno fijo. Viven fuera de React a propósito:
 * el diálogo se cierra, y con él se iba la clave; el mismo pack salía después con
 * una nueva y quedaba registrado (y cobrado) dos veces. Mismo criterio que el cobro
 * de un turno (decisión del dueño, 2026-12-03): se puede salir sin carteles y la
 * duda queda guardada hasta reintentarla o descartarla. Solo en memoria: recargar
 * la página la olvida.
 */
const attempts = new Map<string, SettlementAttempt>()
const listeners = new Set<() => void>()
countAlsoOnRefresh(() => attempts.size)

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** `null` lo da por resuelto. */
function store(abonadoId: string, attempt: SettlementAttempt | null): void {
  if (attempt) attempts.set(abonadoId, attempt)
  else attempts.delete(abonadoId)
  for (const listener of listeners) listener()
  publishOpenSettlements(attempts.keys())
}

export function useSettlementAttempt(abonadoId: string): SettlementAttempt | null {
  return useSyncExternalStore(
    subscribe,
    () => attempts.get(abonadoId) ?? null,
    () => null,
  )
}

/**
 * Abandona el envío sin saber si entró; el próximo va con clave nueva. Como el
 * "Descartar" del cobro de un turno: sin red no descarta (el refresco recargaría la
 * página), y habiendo otras dudas guardadas antes comprueba que el servidor conteste.
 */
export function discardSettlement(
  abonadoId: string,
  done: () => void,
  unreachable: () => void,
): void {
  const attempt = attempts.get(abonadoId)
  if (!attempt || attempt.sending) return
  if (navigator.onLine === false) return unreachable()
  const discard = () => {
    // Mientras se comprobaba la conexión pudo haberse reintentado.
    if (attempts.get(abonadoId) !== attempt) return
    store(abonadoId, null)
    done()
  }
  if (countUnresolved() > 1) refreshKeepingCharges(discard, unreachable)
  else discard()
}

/** Solo para tests: el registro sobrevive a los componentes. */
export function clearSettlementAttempts(): void {
  for (const abonadoId of [...attempts.keys()]) store(abonadoId, null)
}

/** La sesión vencida llega como redirect de Next, no como corte. */
function isNextRedirect(err: unknown): boolean {
  try {
    unstable_rethrow(err)
    return false
  } catch {
    return true
  }
}

/**
 * Manda un saldado. Si ese turno fijo ya tiene uno sin resolver, lo que sale es
 * ESE (mismos datos, misma clave) y no `next`. Devuelve lo enviado y la respuesta,
 * o `null` si sigue sin resolverse: la request no volvió, o rechazaron el reintento
 * sin mirar la clave.
 */
export async function sendSettlement(
  next: SettleAbonadoPeriodInput,
  request: (input: SettleAbonadoPeriodInput) => Promise<SettlementActionResult>,
): Promise<{ sent: SettleAbonadoPeriodInput; res: SettlementActionResult } | null> {
  const { abonadoId } = next
  const previous = attempts.get(abonadoId) ?? null
  if (previous?.sending) return null
  const sent = previous?.input ?? { ...next, clientIdempotencyKey: crypto.randomUUID() }
  const keep = (rejection: string | null) =>
    store(abonadoId, { input: sent, sending: false, inDoubt: true, rejection })
  // Se guarda ANTES de mandar: la pantalla puede cambiar mientras tanto.
  store(abonadoId, {
    input: sent,
    sending: true,
    inDoubt: previous?.inDoubt ?? false,
    rejection: previous?.rejection ?? null,
  })
  try {
    const res = await request(sent)
    if (previous && isUncheckedKeyRejection(res)) {
      keep(res.error)
      return null
    }
    store(abonadoId, null)
    return { sent, res }
  } catch (err) {
    // El guard redirige antes de mirar la clave: queda lo que había.
    if (isNextRedirect(err)) {
      store(abonadoId, previous)
      throw err
    }
    captureClientException(err)
    keep(null)
    return null
  }
}
