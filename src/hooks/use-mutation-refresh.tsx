'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'

const MutationRefreshContext = createContext<(() => void) | null>(null)

/**
 * Reemplaza el "volvé a pedir la pantalla al servidor" que corre tras una
 * mutación. Sin provider es `router.refresh()`; la demo en memoria pone acá su
 * propio refresco, que no sale a la red.
 */
export function MutationRefreshProvider({
  refresh,
  children,
}: {
  refresh: () => void
  children: ReactNode
}) {
  return <MutationRefreshContext value={refresh}>{children}</MutationRefreshContext>
}

/** `router.refresh` por defecto; el del {@link MutationRefreshProvider} si hay uno arriba. */
export function useMutationRefresh(): () => void {
  const router = useRouter()
  const override = useContext(MutationRefreshContext)
  return override ?? router.refresh
}
