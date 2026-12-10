'use client'

import { useSyncExternalStore } from 'react'
import type { ChargeInput } from './actions'

/**
 * Un consumo anotado que se cobra junto con el turno: su clave de idempotencia va
 * adentro para que el reintento tras un corte de red repita EXACTO el mismo envío.
 * La cantina no admite "Otro".
 */
export type ConsumoLeg = {
  tabId: string
  total: number
  key: string
  method: 'cash' | 'transfer' | 'mercadopago'
}

/** Un cobro de un turno que salió y todavía no se sabe cómo terminó. */
export type ChargeAttempt = {
  key: string
  charges: ChargeInput[]
  total: number
  /** Los consumos que viajan con ese cobro (vacío en la enorme mayoría). */
  legs: ConsumoLeg[]
  /**
   * Lo que faltaba del turno cuando se mandó por primera vez. Viaja en el reintento:
   * si ya falta otra cosa y el primero no había entrado, el servidor no lo anota.
   */
  owed: number
  /** Lo que ya había entrado del turno en ese momento. Viaja junto con `owed`. */
  paid?: number
  /** Hay un envío en camino, salido de esta pantalla o de otra. */
  sending: boolean
  /** Ya volvió una vez sin respuesta: hasta resolverlo no se cobra otra cosa. */
  inDoubt: boolean
  /** Con qué motivo rechazaron el último reintento sin mirar la clave. */
  rejection: string | null
  /** "No los van a pagar": al entrar el cobro, el resto se anota como "No pagó". */
  writeOffRest?: true
}

/**
 * Los cobros sin resolver, uno por turno. Viven fuera de React a propósito: el modal
 * de Hoy, la tarjeta de "Cobrar varios" y /reservas/[id] se pueden cerrar, y con ellos
 * se iba la clave; el mismo cobro salía después con una nueva y quedaba anotado dos
 * veces. Decisión del dueño (2026-12-03): se puede salir sin carteles y la duda queda
 * guardada hasta reintentarla o descartarla. Solo en memoria: recargar la página la
 * olvida.
 */
const attempts = new Map<string, ChargeAttempt>()
const listeners = new Set<() => void>()
const NO_IDS: ReadonlySet<string> = new Set()
let openIds = NO_IDS

function publish(): void {
  openIds = new Set(attempts.keys())
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** El valor de ahora, no el del último render: para decidir antes de mandar. */
export function getChargeAttempt(bookingId: string): ChargeAttempt | null {
  return attempts.get(bookingId) ?? null
}

/** `null` lo da por resuelto. */
export function setChargeAttempt(bookingId: string, attempt: ChargeAttempt | null): void {
  if (attempt) attempts.set(bookingId, attempt)
  else attempts.delete(bookingId)
  publish()
}

export function useChargeAttempt(bookingId: string | null): ChargeAttempt | null {
  return useSyncExternalStore(
    subscribe,
    () => (bookingId ? getChargeAttempt(bookingId) : null),
    () => null,
  )
}

/**
 * El turno tiene un cobro sin resolver y plata todavía sin cobrar: no se toca por
 * otro lado (saldar, mover, cancelar, ausente, cobrar desde Caja). Con $ 0 pendiente
 * no queda plata que anotar dos veces, así que no traba nada.
 */
export function useHasOpenCharge(bookingId: string | null, pendingCents: number): boolean {
  return useChargeAttempt(bookingId) !== null && pendingCents > 0
}

/** Los turnos con un cobro sin resolver, para quien filtra una lista entera. */
export function useOpenChargeIds(): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribe,
    () => openIds,
    () => NO_IDS,
  )
}

/** Los otros registros en memoria de envíos sin resolver (saldados de turnos fijos). */
const otherCounts: (() => number)[] = []

export function countAlsoOnRefresh(count: () => number): void {
  otherCounts.push(count)
}

/** Todos los envíos sin resolver que una recarga de la página olvidaría. */
export function countUnresolved(): number {
  return otherCounts.reduce((total, count) => total + count(), attempts.size)
}

/**
 * Los turnos fijos con un saldado sin resolver (los publica `unconfirmed-settlements`).
 * El saldado no nombra turnos: su reintento puede cobrar cualquiera del fijo, así
 * que mientras dura no se cobra suelto ninguno de ellos (se cobraría dos veces).
 */
let settlementIds = NO_IDS

export function publishOpenSettlements(abonadoIds: Iterable<string>): void {
  settlementIds = new Set(abonadoIds)
  for (const listener of listeners) listener()
}

/** El valor de ahora, no el del último render: para decidir antes de mandar. */
export function hasOpenSettlement(abonadoId: string | null | undefined): boolean {
  return !!abonadoId && settlementIds.has(abonadoId)
}

/** Los turnos fijos con un saldado sin resolver, para quien filtra una lista entera. */
export function useOpenSettlementIds(): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribe,
    () => settlementIds,
    () => NO_IDS,
  )
}

export function useHasOpenSettlement(abonadoId: string | null | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => hasOpenSettlement(abonadoId),
    () => false,
  )
}

export function hasOtherAttempts(bookingId: string): boolean {
  return countUnresolved() > (attempts.has(bookingId) ? 1 : 0)
}

/** Solo para tests y stories: el registro sobrevive a los componentes. */
export function clearChargeAttempts(): void {
  attempts.clear()
  publish()
}

/**
 * Refrescar la pantalla sin que el servidor conteste hace que Next la recargue
 * entera, y con eso se olvidan los envíos guardados. Habiendo alguno (de un turno
 * o de un turno fijo), antes se comprueba que haya respuesta; sin ninguno,
 * refresca como siempre.
 */
export function refreshKeepingCharges(refresh: () => void, unreachable?: () => void): void {
  if (countUnresolved() === 0) {
    refresh()
    return
  }
  if (navigator.onLine === false) {
    unreachable?.()
    return
  }
  // Cualquier respuesta alcanza: lo que se mide es si hay camino hasta el servidor.
  fetch('/favicon.ico', { method: 'HEAD', cache: 'no-store' }).then(
    () => refresh(),
    () => unreachable?.(),
  )
}
