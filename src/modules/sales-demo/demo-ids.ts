import type { DemoState } from './demo.types'

/** Id determinista con forma de UUID v4: el estado de la demo es reproducible y comparable. */
export function nextId(state: DemoState): [string, DemoState] {
  const seq = state.seq + 1
  return [`d0000000-0000-4000-8000-${seq.toString(16).padStart(12, '0')}`, { ...state, seq }]
}
