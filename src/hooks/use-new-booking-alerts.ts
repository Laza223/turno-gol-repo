'use client'

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { GridBooking } from '@/lib/booking/grid-cells'
import { alertDisplayName, isNewOutsideBooking } from '@/lib/booking/new-booking-alert'
import { playNewBookingChime } from '@/lib/sound/chime'

/**
 * El cartel de reserva nueva (decisión del dueño, 2026-12-06,
 * `docs/planning/2026-12-06-grilla-compu/`). El aviso queda hasta que lo
 * cierran o tocan "Ver turno", y el turno queda marcado "Nuevo" hasta que
 * alguien lo abre.
 *
 * Vive en `sessionStorage` y no en estado de React: cambiar de día remonta la
 * grilla entera (`key` por fecha) y el cartel tiene que sobrevivir a eso y a
 * una recarga. Por pestaña: otra compu u otra pestaña tiene su propio aviso.
 */
export type NewBookingAlert = {
  id: string
  date: string
  timeStart: string
  courtId: string
  name: string
}

/**
 * `announced`: los turnos que ya sonaron, aunque ya se hayan abierto o cerrado. Una
 * reserva se avisa UNA vez: un cambio dentro de los 15 min (seña, hora) no la vuelve a
 * anunciar sobre algo que el encargado ya vio.
 */
type AlertState = { alerts: NewBookingAlert[]; unseen: string[]; announced?: string[] }

const STORAGE_KEY = 'tg:new-booking-alerts'
const MAX_ALERTS = 3
/** Tope de lo que se recuerda por pestaña: más que las reservas online de una noche. */
const MAX_REMEMBERED = 100
const EMPTY: AlertState = { alerts: [], unseen: [] }

let state: AlertState | null = null
const listeners = new Set<() => void>()

function read(): AlertState {
  if (state) return state
  try {
    const raw = typeof window !== 'undefined' ? window.sessionStorage.getItem(STORAGE_KEY) : null
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    state = isAlertState(parsed) ? parsed : EMPTY
  } catch {
    state = EMPTY
  }
  return state
}

function isAlertState(v: unknown): v is AlertState {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  return Array.isArray(o['alerts']) && Array.isArray(o['unseen'])
}

function write(next: AlertState): void {
  state = next
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Sin storage (modo privado lleno): queda en memoria hasta recargar.
  }
  for (const l of listeners) l()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const getServerSnapshot = () => EMPTY

/** Registra un evento del canal; si es una reserva de afuera nueva, avisa y suena. */
export function handleBookingArrival(
  booking: GridBooking,
  event: 'INSERT' | 'UPDATE',
  nowMs: number = Date.now(),
): void {
  if (!isNewOutsideBooking(booking, event, nowMs)) return
  const current = read()
  const announced = current.announced ?? []
  if (
    announced.includes(booking.id) ||
    current.unseen.includes(booking.id) ||
    current.alerts.some((a) => a.id === booking.id)
  ) {
    return
  }
  const alert: NewBookingAlert = {
    id: booking.id,
    date: booking.date,
    timeStart: booking.timeStart,
    courtId: booking.courtId,
    name: alertDisplayName(booking),
  }
  write({
    alerts: [alert, ...current.alerts].slice(0, MAX_ALERTS),
    unseen: [...current.unseen, booking.id].slice(-MAX_REMEMBERED),
    announced: [...announced, booking.id].slice(-MAX_REMEMBERED),
  })
  void playNewBookingChime()
}

export function useNewBookingAlerts(): {
  alerts: NewBookingAlert[]
  unseenIds: ReadonlySet<string>
  dismiss: (id: string) => void
  markSeen: (id: string) => void
} {
  const snapshot = useSyncExternalStore(subscribe, read, getServerSnapshot)

  const dismiss = useCallback((id: string) => {
    const current = read()
    write({ ...current, alerts: current.alerts.filter((a) => a.id !== id) })
  }, [])

  const markSeen = useCallback((id: string) => {
    const current = read()
    if (!current.unseen.includes(id) && !current.alerts.some((a) => a.id === id)) return
    write({
      ...current,
      alerts: current.alerts.filter((a) => a.id !== id),
      unseen: current.unseen.filter((u) => u !== id),
    })
  }, [])

  const unseenIds = useMemo(() => new Set(snapshot.unseen), [snapshot.unseen])
  return { alerts: snapshot.alerts, unseenIds, dismiss, markSeen }
}
