// @vitest-environment happy-dom
//
// Guardia del navegador de la demo de venta (capa 3): mientras está puesta no
// sale nada a la red ni se escribe almacenamiento, cookies o portapapeles, y los
// links no navegan. Al sacarla, todo vuelve a ser como antes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  installDemoGuard,
  type DemoGuardBlock,
} from '@/app/(super-admin)/super-admin/venta/_demo/demo-guard'

let blocks: DemoGuardBlock[]
let uninstall: (() => void) | null
const realFetch = vi.fn(async () => new Response('ok'))

beforeEach(() => {
  blocks = []
  window.fetch = realFetch as unknown as typeof fetch
  realFetch.mockClear()
  // Por el prototipo, como lo parchea la guardia: happy-dom recuerda el método que se leyó
  // primero de la instancia, y uno leído acá antes de instalarla taparía el parche.
  Storage.prototype.clear.call(localStorage)
  uninstall = installDemoGuard(window, (b) => blocks.push(b))
})

afterEach(() => {
  uninstall?.()
  uninstall = null
  document.body.innerHTML = ''
})

describe('guardia de la demo', () => {
  it('deja pasar los archivos de la app y corta todo lo demás', async () => {
    await window.fetch('/_next/static/chunks/app.js')
    expect(realFetch).toHaveBeenCalledTimes(1)

    await expect(window.fetch('/api/bookings?date=2026-12-04')).rejects.toThrow(
      'La demo no se conecta a internet.',
    )
    await expect(window.fetch('https://example.ingest.sentry.io/api/1/envelope/')).rejects.toThrow()
    await expect(
      window.fetch(new Request(`${location.origin}/super-admin/venta`, { method: 'POST' })),
    ).rejects.toThrow()
    expect(realFetch).toHaveBeenCalledTimes(1)
    expect(blocks.filter((b) => b.kind === 'fetch')).toHaveLength(3)

    expect(() => new WebSocket('wss://example.supabase.co/realtime')).toThrow()
    expect(navigator.sendBeacon?.('/api/analytics', 'x') ?? false).toBe(false)
  })

  it('el websocket propio de `/_next/` conecta (recarga de `next dev`); el resto no', () => {
    uninstall?.()
    const RealWebSocket = window.WebSocket
    const opened: string[] = []
    class FakeWebSocket {
      static readonly OPEN = 1
      constructor(url: string) {
        opened.push(url)
      }
    }
    window.WebSocket = FakeWebSocket as unknown as typeof WebSocket
    uninstall = installDemoGuard(window, (b) => blocks.push(b))
    try {
      const hmr = new WebSocket(`ws://${location.host}/_next/hmr?id=1`)
      expect(hmr).toBeInstanceOf(FakeWebSocket)
      expect(hmr).toBeInstanceOf(WebSocket)
      // Next compara `readyState` contra esta constante al volver a la pestaña.
      expect(WebSocket.OPEN).toBe(1)
      expect(() => new WebSocket(`ws://${location.host}/api/realtime`)).toThrow()
      expect(() => new WebSocket('wss://example.com/_next/hmr')).toThrow()
      expect(opened).toEqual([`ws://${location.host}/_next/hmr?id=1`])
      expect(blocks.map((b) => b.kind)).toEqual(['WebSocket', 'WebSocket'])
    } finally {
      uninstall()
      uninstall = null
      window.WebSocket = RealWebSocket
    }
  })

  it('a los archivos propios solo se los lee, y no abre ventanas', async () => {
    await expect(window.fetch('/_next/static/chunks/app.js', { method: 'POST' })).rejects.toThrow()
    expect(window.open('https://wa.me/5493415550000')).toBeNull()
    expect(realFetch).not.toHaveBeenCalled()
    expect(blocks.map((b) => b.kind)).toEqual(['fetch', 'open'])
  })

  it('al sacarla no pisa un envoltorio ajeno, y el parche que quedó deja pasar', async () => {
    const guarded = window.fetch
    const wrapper = vi.fn((input: RequestInfo | URL, init?: RequestInit) => guarded(input, init))
    window.fetch = wrapper as unknown as typeof fetch
    uninstall?.()
    uninstall = null
    expect(window.fetch).toBe(wrapper)
    await window.fetch('/api/bookings')
    expect(realFetch).toHaveBeenCalledTimes(1)
    window.fetch = realFetch as unknown as typeof fetch
  })

  it('lee el almacenamiento y las cookies pero no escribe', () => {
    // Por el prototipo, que es lo que parchea la guardia (en un navegador, `localStorage.setItem`
    // es ese mismo método; happy-dom en cambio recuerda el primero que se leyó de la instancia).
    uninstall?.()
    // Los originales, leídos sin la guardia puesta.
    const { getItem, setItem, removeItem, clear } = Storage.prototype
    setItem.call(localStorage, 'ya-estaba', '1')
    uninstall = installDemoGuard(window, (b) => blocks.push(b))

    Storage.prototype.setItem.call(localStorage, 'nuevo', '1')
    Storage.prototype.removeItem.call(localStorage, 'ya-estaba')
    Storage.prototype.setItem.call(sessionStorage, 'otro', '1')
    Storage.prototype.clear.call(localStorage)
    expect(getItem.call(localStorage, 'nuevo')).toBeNull()
    expect(getItem.call(localStorage, 'ya-estaba')).toBe('1')
    expect(getItem.call(sessionStorage, 'otro')).toBeNull()
    removeItem.call(localStorage, 'ya-estaba')
    clear.call(sessionStorage)

    document.cookie = 'demo=1'
    expect(document.cookie).not.toContain('demo=1')
    expect(blocks.map((b) => b.kind)).toEqual([
      'storage',
      'storage',
      'storage',
      'storage',
      'cookie',
    ])
  })

  it('no comparte ni copia', async () => {
    await expect(navigator.clipboard.writeText('https://turnogol.app/x')).rejects.toThrow()
    if ('share' in navigator) {
      await expect(navigator.share({ url: 'https://turnogol.app/x' })).rejects.toThrow()
    }
  })

  it('los links no navegan, salvo el de salir y los anclas', () => {
    document.body.innerHTML = `
      <a id="interno" href="/dashboard"><span id="adentro">Hoy</span></a>
      <a id="afuera" href="https://wa.me/5493415550000">WhatsApp</a>
      <a id="ancla" href="#reservar">Reservar</a>
      <a id="salir" href="/super-admin/venta/x" data-demo-exit>Salir</a>`
    const click = (id: string) => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true })
      document.getElementById(id)!.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(click('adentro')).toBe(true)
    expect(click('afuera')).toBe(true)
    expect(click('ancla')).toBe(false)
    expect(click('salir')).toBe(false)
    expect(blocks.filter((b) => b.kind === 'link').map((b) => b.detail)).toEqual([
      '/dashboard',
      'https://wa.me/5493415550000',
    ])
  })

  it('al sacarla todo vuelve a funcionar', async () => {
    uninstall?.()
    uninstall = null
    await window.fetch('/api/bookings')
    expect(realFetch).toHaveBeenCalledTimes(1)
    Storage.prototype.setItem.call(localStorage, 'despues', '1')
    expect(Storage.prototype.getItem.call(localStorage, 'despues')).toBe('1')
    document.cookie = 'despues=1'
    expect(document.cookie).toContain('despues=1')
    document.body.innerHTML = '<a id="l" href="/dashboard">x</a>'
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    document.getElementById('l')!.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})
