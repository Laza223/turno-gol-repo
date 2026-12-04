'use client'

import { useEffect, useRef } from 'react'
import { toast } from '@/hooks/use-toast'

/**
 * Avisa con un toast cuando una action de Configuración terminó bien (avisos, 2026-12-04).
 * `state` arranca en éxito (estado inicial de `useActionState`), por eso solo avisa cuando
 * el resultado cambia respecto del anterior. Con `title` en `null` no avisa (el éxito se muestra de otra forma).
 */
export function useSuccessToast(state: { success: boolean }, title: string | null) {
  const seenRef = useRef(state)

  useEffect(() => {
    if (state === seenRef.current) return
    seenRef.current = state
    if (state.success && title) toast({ title, variant: 'success' })
  }, [state, title])
}
