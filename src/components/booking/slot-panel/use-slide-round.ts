'use client'

import { useState } from 'react'

/**
 * Key para un `SlideToConfirm` cuya acción corre en una transición (los cobros de
 * `useSlotCharges`, la venta de Vender): el `onConfirm` vuelve enseguida, así que el deslizable
 * queda en "hecho" aunque el cobro después falle. `arm()` va adentro del `onConfirm`; cuando la
 * transición termina, la key cambia y ESE deslizable vuelve al principio (si el cobro salió, la
 * pantalla ya cambió o está refrescando; si falló, se puede volver a deslizar). Los deslizables
 * que no se tocaron no se remontan: conservan el foco y el nodo.
 */
export function useSlideRound(isPending: boolean): { round: number; arm: () => void } {
  const [round, setRound] = useState(0)
  const [wasPending, setWasPending] = useState(isPending)
  const [armed, setArmed] = useState(false)
  if (wasPending !== isPending) {
    setWasPending(isPending)
    if (!isPending && armed) {
      setArmed(false)
      setRound((r) => r + 1)
    }
  }
  return { round, arm: () => setArmed(true) }
}
