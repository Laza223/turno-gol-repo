'use client'

import { unstable_rethrow } from 'next/navigation'
import { startTransition, useState, useTransition } from 'react'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'

/** Corre una action de una hoja: el error queda a la vista y al salir bien se llama `onDone`. */
export function useSheetAction() {
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  function run<T extends { success: true } | { success: false; error: string }>(
    action: () => Promise<T>,
    onDone: (res: Extract<T, { success: true }>) => void,
  ) {
    setError(null)
    start(async () => {
      try {
        const res = await action()
        startTransition(() =>
          res.success ? onDone(res as Extract<T, { success: true }>) : setError(res.error),
        )
      } catch (err) {
        // Un redirect (p. ej. "Salir") viaja como excepción: no se traga.
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }
  return { error, pending, run, clear: () => setError(null) }
}

export function SheetError({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="rs-error">
      {error}
    </p>
  ) : null
}
