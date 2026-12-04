'use client'

import { useEffect, type RefObject } from 'react'

/** La hoja de abajo es solo del teléfono: desde `md` el diálogo va centrado (decisión 2026-12-04). */
const PHONE = '(max-width: 767.98px)'
/** Lo que se toca adentro de la cabecera sin arrastrar la hoja. */
const INTERACTIVE = 'button, a, input, select, textarea, label, [role="button"], [role="menuitem"]'

/**
 * Lo que la hoja de abajo del teléfono necesita y el CSS no puede hacer solo (molde de modales,
 * `docs/decisions/2026-12-04-molde-modales.md`):
 *
 * - **Subir con el teclado.** En iOS el teclado no achica la página: una hoja pegada abajo
 *   quedaba con el campo y los botones detrás. `visualViewport` dice cuánto tapa el teclado y la
 *   hoja lo usa como piso (`--dialog-kb`) y como alto disponible (`--dialog-vh`).
 * - **Cerrarse deslizándola hacia abajo** desde la manija o la cabecera (`[data-dialog-drag-handle]`).
 *   El cierre pasa por el mismo botón de cerrar (`closeRef`) que la X: si el modal no se deja
 *   cerrar (un cobro viajando, una venta sin confirmar), la hoja vuelve a su lugar.
 *
 * Sin librería: el panel no carga `motion` (DESIGN.md, Do's and Don'ts).
 */
export function useSheetGestures(
  contentRef: RefObject<HTMLElement | null>,
  closeRef: RefObject<HTMLButtonElement | null>,
) {
  useEffect(() => {
    const el = contentRef.current
    const vv = window.visualViewport
    if (!el || !vv) return
    const update = () => {
      // Con la pantalla ampliada con dos dedos, `visualViewport` también se achica: eso no es el
      // teclado, y la hoja se queda donde está.
      const zoomed = vv.scale > 1.01
      const covered = zoomed ? 0 : Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      const height = zoomed ? window.innerHeight : vv.height
      el.style.setProperty('--dialog-kb', `${Math.round(covered)}px`)
      el.style.setProperty('--dialog-vh', `${Math.round(height)}px`)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [contentRef])

  // El temporizador que devuelve la hoja a su lugar lo arma el manejador de `pointerup` (definido
  // acá adentro) y la limpieza de abajo lo cancela. La regla no sigue la asignación desde un
  // manejador: es el falso positivo que documenta react-doctor para este caso.
  // react-doctor-disable-next-line react-doctor/effect-needs-cleanup
  useEffect(() => {
    const el = contentRef.current
    if (!el) return
    let pointerId: number | null = null
    let startY = 0
    let startAt = 0
    let dy = 0
    let settleTimer: number | undefined

    function settleBack(node: HTMLElement) {
      node.style.transition = 'transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)'
      node.style.transform = ''
      node.addEventListener('transitionend', () => (node.style.transition = ''), { once: true })
    }

    function onDown(e: PointerEvent) {
      if (e.button !== 0 || !window.matchMedia(PHONE).matches) return
      const target = e.target as Element | null
      if (!target?.closest('[data-dialog-drag-handle]') || target.closest(INTERACTIVE)) return
      pointerId = e.pointerId
      startY = e.clientY
      startAt = performance.now()
      dy = 0
      el!.setPointerCapture(e.pointerId)
    }
    function onMove(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      dy = Math.max(0, e.clientY - startY)
      el!.style.transition = 'none'
      el!.style.transform = dy > 0 ? `translateY(${dy}px)` : ''
    }
    function onUp(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      pointerId = null
      const node = el!
      const speed = dy / Math.max(1, performance.now() - startAt)
      const close = dy > node.offsetHeight / 3 || (speed > 0.5 && dy > 24)
      if (!close || !closeRef.current) {
        settleBack(node)
        return
      }
      // La salida sigue desde donde quedó el dedo. Si el modal no se deja cerrar, vuelve.
      closeRef.current.click()
      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(() => {
        if (node.isConnected && node.dataset.state === 'open') settleBack(node)
      }, 60)
    }

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    return () => {
      window.clearTimeout(settleTimer)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
    }
  }, [contentRef, closeRef])
}
