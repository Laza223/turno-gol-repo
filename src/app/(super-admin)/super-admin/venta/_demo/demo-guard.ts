/**
 * Guardia del navegador mientras dura la demo de venta (plan del modo venta,
 * bloque 2, capa 3 de 4). La demo ya no llama a nada por diseño (las pantallas
 * reciben el motor en memoria por prop); esto es el cinturón por si alguna pieza
 * reusada intenta algo que no vimos:
 *
 * - Red: solo pasan las lecturas de los archivos propios de la app (`GET /_next/…`,
 *   mismo origen) y, en desarrollo, la recarga en caliente de Next (websocket a
 *   `/_next/hmr`). Todo lo demás (APIs, Server Actions, Supabase, analítica) se
 *   corta acá. Sentry NO: su transporte usa un `fetch` nativo propio que esto no ve;
 *   sus eventos los descarta `muteSentryDuringDemo` (`demo-sentry.ts`).
 * - Almacenamiento y cookies: leer sí, escribir no (por `Storage.prototype`; la
 *   asignación por índice, IndexedDB y Cache API no están cubiertas: nada de lo que
 *   monta la demo las usa).
 * - Compartir, portapapeles y ventanas nuevas: no salen del celular del que vende.
 * - Links: no navegan. Solo el de salir (`data-demo-exit`) y los anclas `#…`.
 *
 * `install` devuelve cómo desinstalarla: al salir de la demo todo vuelve a ser
 * como antes. Si alguien envolvió un método parcheado mientras tanto, el parche
 * queda pero deja pasar todo (`active`), y no se pisa el envoltorio ajeno.
 */

export type DemoGuardBlock = { kind: string; detail: string }

/** Lo que la app pide para funcionar: sus propios chunks, estilos, fuentes e imágenes. */
function isOwnAsset(url: URL, origin: string, method = 'GET'): boolean {
  const read = method.toUpperCase() === 'GET' || method.toUpperCase() === 'HEAD'
  return read && url.origin === origin && url.pathname.startsWith('/_next/')
}

function methodOf(input: unknown, init?: RequestInit): string {
  if (init?.method) return init.method
  if (input && typeof input === 'object' && 'method' in input && typeof input.method === 'string') {
    return input.method
  }
  return 'GET'
}

function toUrl(input: unknown, base: string): URL | null {
  try {
    if (input instanceof URL) return input
    if (typeof input === 'string') return new URL(input, base)
    if (input && typeof input === 'object' && 'url' in input && typeof input.url === 'string') {
      return new URL(input.url, base)
    }
  } catch {
    return null
  }
  return null
}

export function installDemoGuard(
  win: Window & typeof globalThis,
  onBlock: (block: DemoGuardBlock) => void = () => {},
): () => void {
  const undo: Array<() => void> = []
  const origin = win.location.origin
  const base = win.location.href
  let active = true
  const block = (kind: string, detail: string) => onBlock({ kind, detail })

  // ─── Red ───────────────────────────────────────────────────────────────────
  const originalFetch = win.fetch
  const guardedFetch = function guardedFetch(input: RequestInfo | URL, init?: RequestInit) {
    const url = toUrl(input, base)
    if (!active || (url && isOwnAsset(url, origin, methodOf(input, init)))) {
      return originalFetch.call(win, input, init)
    }
    block('fetch', url?.href ?? String(input))
    return Promise.reject(new TypeError('La demo no se conecta a internet.'))
  }
  win.fetch = guardedFetch
  undo.push(() => {
    if (win.fetch === guardedFetch) win.fetch = originalFetch
  })

  const xhrOpen = win.XMLHttpRequest.prototype.open
  const xhrSend = win.XMLHttpRequest.prototype.send
  const blockedXhr = new WeakSet<XMLHttpRequest>()
  win.XMLHttpRequest.prototype.open = function guardedOpen(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    ...rest: unknown[]
  ) {
    const parsed = toUrl(url, base)
    if (active && (!parsed || !isOwnAsset(parsed, origin, method))) {
      blockedXhr.add(this)
      block('xhr', parsed?.href ?? String(url))
    }
    return (xhrOpen as (...args: unknown[]) => void).call(this, method, url, ...rest)
  }
  win.XMLHttpRequest.prototype.send = function guardedSend(
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null,
  ) {
    if (blockedXhr.has(this)) {
      this.abort()
      return
    }
    return xhrSend.call(this, body)
  }
  undo.push(() => {
    win.XMLHttpRequest.prototype.open = xhrOpen
    win.XMLHttpRequest.prototype.send = xhrSend
  })

  if (typeof win.navigator.sendBeacon === 'function') {
    const originalBeacon = win.navigator.sendBeacon
    Object.defineProperty(win.navigator, 'sendBeacon', {
      configurable: true,
      value: (url: string | URL) => {
        block('beacon', String(url))
        return false
      },
    })
    undo.push(() => {
      Object.defineProperty(win.navigator, 'sendBeacon', {
        configurable: true,
        value: originalBeacon,
      })
    })
  }

  // `location.host` y no `new URL(origin)`: en una página en blanco el origen es "null".
  const originHost = win.location.host
  for (const name of ['WebSocket', 'EventSource'] as const) {
    const Original = win[name]
    if (!Original) continue
    // Conecta solo la conexión propia de `/_next/` (la recarga en caliente de `next dev`;
    // en producción no existe). Todo lo demás recibe el error de una red caída.
    const Guarded = function GuardedConnection(url: string | URL, ...rest: unknown[]) {
      const parsed = toUrl(url, base)
      if (!active || (parsed?.host === originHost && parsed.pathname.startsWith('/_next/'))) {
        return new (Original as unknown as new (...args: unknown[]) => object)(url, ...rest)
      }
      block(name, String(url))
      throw new TypeError('La demo no se conecta a internet.')
    } as unknown as typeof Original
    // Las constantes de estado (`WebSocket.OPEN`…) y `instanceof`: Next las compara al
    // volver a la pestaña, y sin ellas reconectaría cada vez.
    Object.setPrototypeOf(Guarded, Original)
    Guarded.prototype = Original.prototype
    Object.defineProperty(win, name, { configurable: true, writable: true, value: Guarded })
    undo.push(() => {
      Object.defineProperty(win, name, { configurable: true, writable: true, value: Original })
    })
  }

  // ─── Almacenamiento y cookies ──────────────────────────────────────────────
  const storageProto = win.Storage.prototype
  const { setItem, removeItem, clear } = storageProto
  storageProto.setItem = function guardedSetItem(key: string) {
    block('storage', key)
  }
  storageProto.removeItem = function guardedRemoveItem(key: string) {
    block('storage', key)
  }
  storageProto.clear = function guardedClear() {
    block('storage', 'clear')
  }
  undo.push(() => {
    storageProto.setItem = setItem
    storageProto.removeItem = removeItem
    storageProto.clear = clear
  })

  const cookieDescriptor = findDescriptor(win.document, 'cookie')
  if (cookieDescriptor?.get) {
    const readCookie = cookieDescriptor.get
    Object.defineProperty(win.document, 'cookie', {
      configurable: true,
      get: () => readCookie.call(win.document),
      set: (value: string) => block('cookie', value.split('=')[0] ?? ''),
    })
    undo.push(() => {
      delete (win.document as { cookie?: string }).cookie
    })
  }

  // ─── Compartir y portapapeles ──────────────────────────────────────────────
  const navigatorOverrides: Array<[object, string]> = [[win.navigator, 'share']]
  if (win.navigator.clipboard) {
    navigatorOverrides.push(
      [win.navigator.clipboard, 'writeText'],
      [win.navigator.clipboard, 'write'],
    )
  }
  for (const [target, key] of navigatorOverrides) {
    if (!(key in target)) continue
    Object.defineProperty(target, key, {
      configurable: true,
      value: () => {
        block(key, '')
        return Promise.reject(new DOMException('En la demo no se comparte.', 'NotAllowedError'))
      },
    })
    undo.push(() => {
      delete (target as Record<string, unknown>)[key]
    })
  }

  const originalOpen = win.open
  win.open = function guardedOpen(...args: Parameters<typeof win.open>) {
    if (!active) return originalOpen.apply(win, args)
    block('open', String(args[0] ?? ''))
    return null
  }
  undo.push(() => {
    win.open = originalOpen
  })

  // ─── Links ─────────────────────────────────────────────────────────────────
  // En captura sobre `document`: corre antes que el manejador de React de `Link`.
  const onClick = (event: MouseEvent) => {
    const target = event.target
    if (!(target instanceof win.Element)) return
    const anchor = target.closest('a[href]')
    if (!anchor || anchor.hasAttribute('data-demo-exit')) return
    const href = anchor.getAttribute('href') ?? ''
    if (href.startsWith('#')) return
    event.preventDefault()
    event.stopPropagation()
    block('link', href)
  }
  win.document.addEventListener('click', onClick, true)
  undo.push(() => win.document.removeEventListener('click', onClick, true))

  return () => {
    active = false
    for (const fn of undo.reverse()) fn()
  }
}

/** El descriptor de una propiedad en la cadena de prototipos (`cookie` vive en `Document` o en `HTMLDocument`). */
function findDescriptor(target: object, key: string): PropertyDescriptor | undefined {
  for (let proto = Object.getPrototypeOf(target); proto; proto = Object.getPrototypeOf(proto)) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, key)
    if (descriptor) return descriptor
  }
  return undefined
}
