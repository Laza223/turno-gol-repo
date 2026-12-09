import { buildDemoState } from './demo-seed'
import type { DemoConfig, DemoOutcome, DemoState } from './demo.types'

/**
 * El estado de la demo, vivo mientras la pantalla está abierta. Sin React a
 * propósito (`subscribe` / `getSnapshot` para `useSyncExternalStore`), así se
 * prueba sin montar nada. No guarda en ningún lado: `reset` vuelve a la noche
 * de ejemplo y recargar la página hace lo mismo.
 */
export type DemoStore = {
  getSnapshot(): DemoState
  subscribe(listener: () => void): () => void
  /** Corre una operación del motor con la hora de ahora y publica el estado nuevo. */
  run<R>(op: (state: DemoState, nowMs: number) => DemoOutcome<R>): R
  reset(): void
  now(): number
}

export function createDemoStore(config: DemoConfig, now: () => number = Date.now): DemoStore {
  let state = buildDemoState(config, now())
  const listeners = new Set<() => void>()
  const publish = (next: DemoState) => {
    if (next === state) return
    state = next
    for (const listener of listeners) listener()
  }
  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    run(op) {
      const { state: next, result } = op(state, now())
      publish(next)
      return result
    },
    reset: () => publish(buildDemoState(config, now())),
    now,
  }
}
