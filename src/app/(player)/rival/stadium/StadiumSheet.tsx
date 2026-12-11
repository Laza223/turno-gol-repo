'use client'

import type { ReactNode } from 'react'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { useStadiumClass } from './StadiumRoot'

/**
 * Hoja que se abre desde abajo sobre La cancha o Armar, con los tokens de Dark Stadium. Base: el
 * `Sheet` de Radix del repo (foco atrapado, Esc y scroll bloqueado).
 */
export function StadiumSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  children: ReactNode
}) {
  const stadium = useStadiumClass()
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className={cn(stadium, 'rs-sheet mx-auto max-w-[480px]')}
        overlayClassName="bg-black/60"
      >
        <SheetTitle asChild>
          <h2>{title}</h2>
        </SheetTitle>
        {description ? <p>{description}</p> : null}
        {children}
      </SheetContent>
    </Sheet>
  )
}
