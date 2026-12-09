'use client'

import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { ArrowCounterClockwiseIcon, XIcon } from '@phosphor-icons/react/ssr'
import { MutationRefreshProvider } from '@/hooks/use-mutation-refresh'
import { InMemoryPersistenceProvider } from '@/hooks/use-persisted-flag'
import { toast } from '@/hooks/use-toast'
import { replaceReserveUrl } from '@/lib/booking/reserve-url'
import { cn } from '@/lib/utils'
import { buildDemoActions } from '@/modules/sales-demo/demo-actions'
import { createDemoStore } from '@/modules/sales-demo/demo-store'
import type { DemoBooking, DemoConfig, DemoState } from '@/modules/sales-demo/demo.types'
import { installDemoGuard, type DemoGuardBlock } from './demo-guard'
import { muteSentryDuringDemo } from './demo-sentry'
import { OwnerView } from './OwnerView'
import { PlayerView } from './PlayerView'

type Side = 'player' | 'owner'

/** Las pantallas re-leen el estado al suscribirse: después de una mutación no hay nada que pedir. */
const noRefresh = () => {}

/** Lo que el que vende tocó y la demo no deja salir: se dice, para que no parezca roto. */
const TOLD = new Set(['link', 'open', 'share', 'writeText', 'write'])
function tellBlocked(block: DemoGuardBlock) {
  if (TOLD.has(block.kind)) toast({ title: 'En la demo esto no se abre.' })
}

/** La ficha guarda día, hora y tamaño en la URL: la demo los borra al empezar de nuevo. */
function clearReserveUrl() {
  replaceReserveUrl({ date: null, hora: null, formato: null })
}

/**
 * La demo de venta a pantalla completa: el complejo del borrador, con una noche
 * de ejemplo, operado como lo vería el jugador o el dueño. Todo pasa en memoria:
 * ni base, ni red, ni almacenamiento (la guardia lo hace cumplir mientras está
 * montada). "Reiniciar" y recargar la dejan como al principio.
 */
export function DemoApp({ config, exitHref }: { config: DemoConfig; exitHref: string }) {
  const [store] = useState(() => createDemoStore(config))
  const actions = useMemo(() => buildDemoActions(store), [store])
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const [side, setSide] = useState<Side>('player')
  // La reserva que acaba de hacer el jugador: el dueño la ve llegar.
  const [notice, setNotice] = useState<DemoBooking | null>(null)
  // Cambia con "Reiniciar": vuelve a montar las pantallas sin lo que tenían abierto.
  const [generation, setGeneration] = useState(0)

  // La guardia se pone ANTES de montar las pantallas: el contenedor recién se llena cuando
  // está puesta, así ningún efecto de una pantalla reusada corre sin ella.
  const [guarded, setGuarded] = useState(false)
  const guardRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    const unguard = installDemoGuard(window, tellBlocked)
    const unmute = muteSentryDuringDemo()
    setGuarded(true)
    return () => {
      unmute()
      unguard()
    }
  }, [])

  const reset = () => {
    store.reset()
    clearReserveUrl()
    setNotice(null)
    setSide('player')
    setGeneration((g) => g + 1)
  }

  const changeSide = (next: Side) => {
    if (next === side) return
    clearReserveUrl()
    setSide(next)
  }

  return (
    <div ref={guardRef} className="fixed inset-0 z-40 flex flex-col bg-background" data-demo-root>
      <InMemoryPersistenceProvider>
        <MutationRefreshProvider refresh={noRefresh}>
          <DemoBar side={side} onSide={changeSide} onReset={reset} exitHref={exitHref} />
          <ExamplesNotice examples={state.examples} />
          {/* `transform` hace de "pantalla" para lo que el panel fija con `position: fixed`
              (barra superior, barra de abajo): quedan dentro de este recuadro, debajo de la
              barra de la demo, y no encima de ella. Los modales salen por portal a <body>. */}
          <div className="relative min-h-0 flex-1 [transform:translateZ(0)]">
            <div key={generation} className="h-full overflow-y-auto">
              {!guarded ? null : side === 'player' ? (
                <PlayerView
                  store={store}
                  state={state}
                  onReserved={(booking) => setNotice(booking)}
                  onShowOwner={() => changeSide('owner')}
                />
              ) : (
                <OwnerView
                  store={store}
                  state={state}
                  actions={actions}
                  notice={notice}
                  onDismissNotice={() => setNotice(null)}
                />
              )}
            </div>
          </div>
        </MutationRefreshProvider>
      </InMemoryPersistenceProvider>
    </div>
  )
}

/** La barra de la demo: de qué lado se mira, reiniciar y salir. Va siempre arriba de todo. */
function DemoBar({
  side,
  onSide,
  onReset,
  exitHref,
}: {
  side: Side
  onSide: (side: Side) => void
  onReset: () => void
  exitHref: string
}) {
  const option = (value: Side, label: string) => (
    <button
      type="button"
      onClick={() => onSide(value)}
      aria-pressed={side === value}
      className={cn(
        'h-9 flex-1 rounded-full px-3 text-sm font-semibold transition-colors',
        side === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
      )}
    >
      {label}
    </button>
  )
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-card px-2">
      <a
        href={exitHref}
        data-demo-exit
        aria-label="Salir de la demo"
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
      >
        <XIcon className="size-5" aria-hidden />
      </a>
      <div
        role="group"
        aria-label="Ver la demo como"
        className="mx-auto flex w-full max-w-xs rounded-full bg-muted p-0.5"
      >
        {option('player', 'Jugador')}
        {option('owner', 'Dueño')}
      </div>
      <button
        type="button"
        onClick={onReset}
        className="flex h-9 shrink-0 items-center gap-1 rounded-full px-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowCounterClockwiseIcon className="size-4" aria-hidden />
        <span className="max-sm:sr-only">Reiniciar</span>
      </button>
    </div>
  )
}

/**
 * Lo que la demo completó porque el borrador no lo tenía: se dice, para que nadie
 * tome esas canchas, precios u horario por los del complejo.
 */
function ExamplesNotice({ examples }: { examples: DemoState['examples'] }) {
  const parts = [
    examples.courts && 'canchas',
    examples.prices && 'precios',
    examples.hours && 'horario',
  ].filter((p): p is string => typeof p === 'string')
  if (parts.length === 0) return null
  const list = parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}`
  // "Horario" solo es singular; "canchas", "precios" o dos o más juntos, plural.
  const verb = parts.length === 1 && examples.hours ? 'Falta' : 'Faltan'
  return (
    <p className="shrink-0 border-b border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-center text-xs text-foreground">
      {list.charAt(0).toUpperCase() + list.slice(1)} de ejemplo. {verb} en el borrador.
    </p>
  )
}
