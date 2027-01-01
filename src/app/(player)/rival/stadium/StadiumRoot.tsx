'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import './stadium.css'

export const StadiumClass = createContext('rival-stadium')

/**
 * Contenedor de Dark Stadium: pone los tokens (`.rival-stadium`) y la fuente de títulos que le pasa
 * la página. Las hojas se dibujan en un portal, fuera de este árbol: toman la misma clase con
 * `useStadiumClass()`.
 */
export function StadiumRoot({
  fontClassName,
  children,
}: {
  fontClassName?: string
  children: ReactNode
}) {
  const className = cn('rival-stadium', fontClassName)
  return (
    <StadiumClass.Provider value={className}>
      <div className={className}>{children}</div>
    </StadiumClass.Provider>
  )
}

/** La clase del contenedor (tokens + fuente), para lo que se dibuja en un portal. */
export function useStadiumClass(): string {
  return useContext(StadiumClass)
}
