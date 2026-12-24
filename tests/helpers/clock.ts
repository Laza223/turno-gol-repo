import { vi } from 'vitest'

/**
 * Corre `fn` con el reloj de JS en `iso` (el de la base no cambia). Para sembrar con el service un
 * turno que hoy ya terminó: la carga del staff rechaza los terminados.
 */
export async function atInstant<T>(iso: string, fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(iso))
  try {
    return await fn()
  } finally {
    vi.useRealTimers()
  }
}
