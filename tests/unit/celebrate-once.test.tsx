// @vitest-environment happy-dom
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import CelebrateOnce from '@/components/booking/CelebrateOnce'
import { CELEBRATED_COOKIE } from '@/lib/booking/celebrate'
import {
  markCelebrateArrival,
  slotArrivalKey,
  takeCelebrateArrival,
} from '@/lib/booking/celebrate-arrival'

const ID = '11111111-2222-4333-8444-555555555555'

function media({ coarse = false, reduce = false } = {}) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: (q.includes('pointer: coarse') && coarse) || (q.includes('reduce') && reduce),
  }))
}

/**
 * Un jar de cookies propio: el `path=/reserva` de la marca depende de la URL de happy-dom, que no es
 * la misma en todos los entornos. Lo que importa acá es qué escribe el componente y qué lee.
 */
let jar = new Map<string, string>()
function installJar() {
  jar = new Map()
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
    set: (raw: string) => {
      const [pair] = raw.split(';')
      const eq = pair.indexOf('=')
      jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1))
    },
  })
}

const box = (container: HTMLElement) => container.firstElementChild as HTMLElement

describe('CelebrateOnce: festeja una vez por visita', () => {
  let vibrate: ReturnType<typeof vi.fn>

  beforeEach(() => {
    installJar()
    vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
  })
  afterEach(() => {
    cleanup()
    // Vuelve el `document.cookie` de happy-dom (el del prototipo).
    Reflect.deleteProperty(document, 'cookie')
    vi.unstubAllGlobals()
  })

  it('la primera vez festeja (sin data-seen) y deja la marca de esa reserva', () => {
    media()
    const { container } = render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(box(container).hasAttribute('data-seen')).toBe(false)
    expect(document.cookie).toContain(`${CELEBRATED_COOKIE}=${ID}`)
  })

  it('StrictMode (doble montaje en dev) no apaga el festejo de la primera visita', () => {
    media()
    const { container } = render(
      <StrictMode>
        <CelebrateOnce bookingId={ID}>x</CelebrateOnce>
      </StrictMode>,
    )
    expect(box(container).hasAttribute('data-seen')).toBe(false)
  })

  it('volver a la misma reserva sin recargar: queda quieta', () => {
    media()
    document.cookie = `${CELEBRATED_COOKIE}=${ID}`
    const { container } = render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(box(container).hasAttribute('data-seen')).toBe(true)
    expect(vibrate).not.toHaveBeenCalled()
  })

  it('otra reserva festeja aunque haya marca de una anterior', () => {
    media()
    document.cookie = `${CELEBRATED_COOKIE}=otra`
    const { container } = render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(box(container).hasAttribute('data-seen')).toBe(false)
  })

  it('al recargar el servidor manda seen: data-seen sale en el primer render', () => {
    media()
    const { container } = render(
      <CelebrateOnce bookingId={ID} seen>
        x
      </CelebrateOnce>,
    )
    expect(box(container).hasAttribute('data-seen')).toBe(true)
    expect(vibrate).not.toHaveBeenCalled()
  })

  it('vibra solo en un celular sin "reducir movimiento"', () => {
    media({ coarse: true })
    render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(vibrate).toHaveBeenCalledWith([12, 70, 12])
  })

  it('con "reducir movimiento" no vibra', () => {
    media({ coarse: true, reduce: true })
    render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(vibrate).not.toHaveBeenCalled()
  })

  it('con mouse no vibra', () => {
    media()
    render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(vibrate).not.toHaveBeenCalled()
  })
})

describe('CelebrateOnce: de dónde se llegó (data-arrival)', () => {
  beforeEach(() => {
    installJar()
    media()
    // Una marca que quedó de otro test no tiene que contar acá.
    takeCelebrateArrival([ID])
  })
  afterEach(() => {
    cleanup()
    Reflect.deleteProperty(document, 'cookie')
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  /** Donde estaban, en la pantalla anterior, el círculo del deslizable y el resumen. */
  const KNOB = { x: 300, y: 700, width: 52, height: 52 }
  const SUMMARY = { x: 16, y: 100, width: 358, height: 220 }

  function Screen() {
    return (
      <>
        <span className="rv-drop" />
        <div className="rv-pass" />
      </>
    )
  }

  it('sin marca (llegada directa, lo que pinta el servidor): no hay data-arrival', () => {
    const { container } = render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(box(container).hasAttribute('data-arrival')).toBe(false)
  })

  it('desde "Confirmá tu reserva" (círculo y resumen) es "confirm" y la marca se consume', () => {
    markCelebrateArrival(ID, { badge: KNOB, turn: SUMMARY })
    const { container } = render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(box(container).getAttribute('data-arrival')).toBe('confirm')
    expect(takeCelebrateArrival([ID])).toBeNull()
  })

  it('desde "Confirmando tu pago…" (solo el círculo) es "wait"', () => {
    markCelebrateArrival(ID, { badge: KNOB })
    const { container } = render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(box(container).getAttribute('data-arrival')).toBe('wait')
  })

  it('sin el círculo no vuela nada: la gota rebota en su lugar', () => {
    markCelebrateArrival(ID, { turn: SUMMARY })
    const { container } = render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(box(container).hasAttribute('data-arrival')).toBe(false)
  })

  it('desde "Confirmá tu reserva" la marca nombra el turno: vuela si es el turno de esta reserva', () => {
    markCelebrateArrival(slotArrivalKey('club-x', '21:00'), { badge: KNOB, turn: SUMMARY })
    const { container } = render(
      <CelebrateOnce bookingId={ID} slotKey={slotArrivalKey('club-x', '21:00:00')}>
        x
      </CelebrateOnce>,
    )
    expect(box(container).getAttribute('data-arrival')).toBe('confirm')
  })

  it('una marca de otro turno (un envío que no llegó) no vuela y se descarta', () => {
    markCelebrateArrival(slotArrivalKey('club-x', '19:00'), { badge: KNOB, turn: SUMMARY })
    const { container } = render(
      <CelebrateOnce bookingId={ID} slotKey={slotArrivalKey('club-x', '21:00')}>
        x
      </CelebrateOnce>,
    )
    expect(box(container).hasAttribute('data-arrival')).toBe(false)
    expect(takeCelebrateArrival([slotArrivalKey('club-x', '19:00')])).toBeNull()
  })

  it('una marca de otra reserva (la espera de otro pago) no vuela', () => {
    markCelebrateArrival('otra-reserva', { badge: KNOB })
    const { container } = render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(box(container).hasAttribute('data-arrival')).toBe(false)
  })

  it('una marca vieja (el envío falló hace rato) no cuenta', () => {
    vi.useFakeTimers()
    markCelebrateArrival(ID, { badge: KNOB, turn: SUMMARY })
    vi.advanceTimersByTime(16_000)
    const { container } = render(<CelebrateOnce bookingId={ID}>x</CelebrateOnce>)
    expect(box(container).hasAttribute('data-arrival')).toBe(false)
  })

  it('ya festejada: queda quieta y la marca igual se consume', () => {
    markCelebrateArrival(ID, { badge: KNOB, turn: SUMMARY })
    const { container } = render(
      <CelebrateOnce bookingId={ID} seen>
        x
      </CelebrateOnce>,
    )
    expect(box(container).hasAttribute('data-arrival')).toBe(false)
    expect(takeCelebrateArrival([ID])).toBeNull()
  })

  describe('el vuelo', () => {
    const animate = vi.fn((..._args: unknown[]) => ({ cancel: () => {} }))
    const rects: Record<string, DOMRect> = {
      'rv-drop': { x: 156, y: 60, width: 78, height: 78 } as DOMRect,
      'rv-pass': { x: 16, y: 420, width: 358, height: 200 } as DOMRect,
    }
    beforeEach(() => {
      animate.mockClear()
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        return rects[this.className] ?? ({ x: 0, y: 0, width: 0, height: 0 } as DOMRect)
      })
      Object.defineProperty(HTMLElement.prototype, 'animate', {
        configurable: true,
        value: animate,
      })
    })
    afterEach(() => {
      vi.restoreAllMocks()
      Reflect.deleteProperty(HTMLElement.prototype, 'animate')
    })

    function firstFrame(className: string): Keyframe | undefined {
      const call = animate.mock.calls.find((_c, i) => {
        const self = animate.mock.contexts[i] as HTMLElement
        return self.className === className
      })
      return (call?.[0] as Keyframe[] | undefined)?.[0]
    }

    it('la gota arranca encima del círculo, con su tamaño, y el pase encima del resumen', () => {
      markCelebrateArrival(ID, { badge: KNOB, turn: SUMMARY })
      render(
        <CelebrateOnce bookingId={ID}>
          <Screen />
        </CelebrateOnce>,
      )
      // Centro del círculo (326, 726) menos centro de la gota (195, 99); 52 / 78 de tamaño.
      // Arriba del pase mientras vuela (y solo mientras vuela: no hay z-index en el CSS).
      expect(firstFrame('rv-drop')?.zIndex).toBe(2)
      expect(firstFrame('rv-drop')?.transform).toBe(`translate(131px, 627px) scale(${52 / 78})`)
      // Esquina con esquina, sin cambiar de tamaño ni de opacidad: el nombre del complejo arranca en
      // el renglón donde estaba en el resumen.
      expect(firstFrame('rv-pass')).toEqual({ transform: 'translate(0px, -320px)' })
    })

    it('desde la espera del pago vuela solo la gota', () => {
      markCelebrateArrival(ID, { badge: KNOB })
      render(
        <CelebrateOnce bookingId={ID}>
          <Screen />
        </CelebrateOnce>,
      )
      expect(firstFrame('rv-drop')).toBeDefined()
      expect(firstFrame('rv-pass')).toBeUndefined()
    })

    it('con "reducir movimiento" no vuela nada: entra con el fundido (data-arrival igual)', () => {
      media({ reduce: true })
      markCelebrateArrival(ID, { badge: KNOB, turn: SUMMARY })
      const { container } = render(
        <CelebrateOnce bookingId={ID}>
          <Screen />
        </CelebrateOnce>,
      )
      expect(animate).not.toHaveBeenCalled()
      expect(box(container).getAttribute('data-arrival')).toBe('confirm')
    })
  })
})
