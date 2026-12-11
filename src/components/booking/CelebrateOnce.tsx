'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { CELEBRATED_COOKIE } from '@/lib/booking/celebrate'
import {
  rectOf,
  takeCelebrateArrival,
  type ArrivalRect,
  type CelebrateArrival,
} from '@/lib/booking/celebrate-arrival'

function readCelebrated(): string | undefined {
  const pair = document.cookie.split('; ').find((c) => c.startsWith(`${CELEBRATED_COOKIE}=`))
  return pair?.slice(CELEBRATED_COOKIE.length + 1)
}

/** Una curva del portal (`globals.css`); si el navegador no la entiende, una parecida. */
function portalEase(token: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim()
  return value || fallback
}

/**
 * Hace volar `el` desde `from` (donde estaba la pieza en la pantalla anterior) hasta su lugar:
 * arranca encima de aquello, opaca, y se acomoda. Devuelve la animación, o `null` si no hay con
 * qué.
 * - `center`: centro con centro y con el tamaño de aquello (el círculo que se vuelve la gota). En
 *   vuelo pasa por encima del pase (`z-index` solo mientras vuela: quieta, el resplandor de la gota
 *   tiene que quedar detrás de ella, y un `z-index` fijo lo subiría encima).
 * - `top`: esquina con esquina y sin cambiar de tamaño (el pase sale del resumen con el nombre del
 *   complejo en el mismo renglón, aunque los dos no midan lo mismo de alto).
 */
function flyFrom(
  el: Element | null,
  from: ArrivalRect,
  anchor: 'center' | 'top',
  timing: KeyframeAnimationOptions,
): Animation | null {
  if (!el || typeof el.animate !== 'function') return null
  const to = rectOf(el)
  if (!to) return null
  const start =
    anchor === 'center'
      ? `translate(${from.x + from.width / 2 - (to.x + to.width / 2)}px, ${
          from.y + from.height / 2 - (to.y + to.height / 2)
        }px) scale(${from.width / to.width})`
      : `translate(${from.x - to.x}px, ${from.y - to.y}px)`
  const lift = anchor === 'center' ? { zIndex: 2 } : {}
  const keyframes: Keyframe[] = [
    { transform: start, ...lift },
    { transform: 'none', ...lift },
  ]
  try {
    return el.animate(keyframes, { fill: 'backwards', ...timing })
  } catch {
    // Una curva `linear()` que este navegador no conoce: la misma idea con una curva clásica.
    return el.animate(keyframes, { fill: 'backwards', ...timing, easing: 'ease-out' })
  }
}

/**
 * La gota sale del círculo de la pantalla anterior (el del deslizable o el que giraba) y, al
 * llegar desde "Confirmá tu reserva", el pase sale de donde estaba el resumen (dirección §4.5).
 * Se mide antes del primer cuadro y otra vez en el siguiente: el router puede mover el scroll
 * después de este efecto, y entonces el punto de llegada cambió.
 */
function flyIn(root: HTMLElement, from: CelebrateArrival): void {
  const drop = root.querySelector('.rv-drop')
  const pass = root.querySelector('.rv-pass')
  let flights: Animation[] = []
  const launch = () => {
    for (const a of flights) a.cancel()
    flights = []
    if (from.badge) {
      const a = flyFrom(drop, from.badge, 'center', {
        duration: 600,
        easing: portalEase('--ease-toque', 'cubic-bezier(0.34, 1.4, 0.64, 1)'),
      })
      if (a) flights.push(a)
    }
    if (from.turn) {
      const a = flyFrom(pass, from.turn, 'top', {
        duration: 560,
        easing: portalEase('--portal-ease-out', 'ease-out'),
      })
      if (a) flights.push(a)
    }
  }
  launch()
  requestAnimationFrame(launch)
}

/**
 * La reserva confirmada festeja una vez por visita (dirección §4.8). La primera vez deja la marca
 * (`CELEBRATED_COOKIE`) y, en un celular sin "reducir movimiento", vibra corto dos veces (§5.6).
 * Al recargar, el servidor ya la leyó y manda `seen`: `data-seen` sale en el HTML y todo queda en
 * su estado final desde el primer cuadro. Al volver sin recargar (caché del router), el efecto lee
 * la cookie y pone `data-seen` antes de pintar. La coreografía es CSS (`.rv-celebrate` en
 * `reserva.css`): sin JS se ve igual.
 *
 * Si se llegó desde la pantalla anterior sin recargar, con una marca de esta reserva
 * (`takeCelebrateArrival`: su id o su turno, `slotKey`), la gota y el pase
 * salen volando desde donde estaban el círculo y el resumen (`flyIn`), y `data-arrival` le dice
 * al CSS que no los vuelva a hacer entrar: `confirm` (vuelan los dos) o `wait` (vuela la gota).
 * Con "reducir movimiento" no vuela nada: `data-arrival` va igual y la pantalla nueva entra con un
 * fundido corto (la llegada directa queda quieta).
 */
export default function CelebrateOnce({
  bookingId,
  slotKey,
  seen = false,
  className,
  children,
}: {
  bookingId: string
  /** El turno de esta reserva (`slotArrivalKey`): la marca de "Confirmá tu reserva" lo nombra así. */
  slotKey?: string
  /** La cookie ya decía esta reserva cuando el servidor armó la página. */
  seen?: boolean
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  // StrictMode monta dos veces en dev: sin esto, la segunda vuelta leería la marca recién escrita
  // y apagaría el festejo de la primera visita.
  const ran = useRef(false)

  useLayoutEffect(() => {
    if (ran.current) return
    ran.current = true
    // Se levanta siempre: una marca que quedó sin usar no tiene que caerle a otra visita.
    const arrival = takeCelebrateArrival(slotKey ? [bookingId, slotKey] : [bookingId])
    if (seen) return
    if (readCelebrated() === bookingId) {
      ref.current?.setAttribute('data-seen', '')
      return
    }
    document.cookie = `${CELEBRATED_COOKIE}=${bookingId}; path=/reserva; SameSite=Lax`
    const touch = window.matchMedia('(pointer: coarse)').matches
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const root = ref.current
    if (root && arrival?.badge) {
      root.setAttribute('data-arrival', arrival.turn ? 'confirm' : 'wait')
      if (!calm) flyIn(root, arrival)
    }
    if (touch && !calm) navigator.vibrate?.([12, 70, 12])
  }, [bookingId, slotKey, seen])

  return (
    <div ref={ref} className={className} data-seen={seen ? '' : undefined}>
      {children}
    </div>
  )
}
