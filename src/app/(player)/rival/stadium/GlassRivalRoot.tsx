'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { StadiumClass } from './StadiumRoot'
import './stadium.css'
import './rival-glass.css'

/**
 * Contenedor de pantallas operativas de RIVAL (`/rival/armar`, `/rival/p/[code]`,
 * `/rival/fijos/[id]`) migradas al lenguaje visual vidrio Nocturna de TurnoGol (IA-RIVAL §4 Fase 5).
 * Provee `rival-stadium rival-glass` por contexto para que los sheets portaleados hereden vidrio.
 */
export function GlassRivalRoot({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  const portalClass = 'rival-stadium rival-glass'
  return (
    <StadiumClass.Provider value={portalClass}>
      <div className={cn('portal-ambient', portalClass, className)}>{children}</div>
    </StadiumClass.Provider>
  )
}
