'use client'

import { useEffect, useState } from 'react'
import { CheckIcon, CopyIcon } from '@phosphor-icons/react/ssr'
import { Notice } from '@/components/ui/notice'
import { cn } from '@/lib/utils'

const COPIED_MS = 2000

/**
 * Copiar un link (rediseño de botones 2026-12-02): el link se ve adentro y el botón queda pegado
 * al final. Al tocarlo pasa a "Copiado" con un tilde por dos segundos; si el navegador no deja
 * copiar, lo dice y el texto queda seleccionable para copiarlo a mano.
 */
export function CopyField({
  value,
  display,
  label = 'Copiar link',
  copiedLabel = 'Copiado',
  onCopied,
  className,
}: {
  /** Lo que va al portapapeles. */
  value: string
  /** Lo que se muestra, si conviene acortarlo (sin `https://`). Por defecto, `value`. */
  display?: string
  label?: string
  copiedLabel?: string
  onCopied?: () => void
  className?: string
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (state !== 'copied') return
    const timer = window.setTimeout(() => setState('idle'), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [state])

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setState('copied')
      onCopied?.()
    } catch {
      setState('failed')
    }
  }

  const copied = state === 'copied'
  return (
    <div className={className}>
      <div
        className={cn(
          'flex h-14 items-center gap-2 rounded-full border-[1.5px] bg-card py-1 pr-1 pl-4 md:h-12',
          copied ? 'border-primary' : 'border-foreground/30',
        )}
      >
        <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-foreground select-all">
          {display ?? value}
        </span>
        <button
          type="button"
          onClick={() => void copy()}
          className={cn(
            'inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors md:h-10',
            'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            copied
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'bg-foreground text-background hover:bg-foreground/90',
          )}
        >
          {copied ? (
            <CheckIcon aria-hidden className="size-4.5 shrink-0" />
          ) : (
            <CopyIcon aria-hidden className="size-4.5 shrink-0" />
          )}
          {copied ? copiedLabel : label}
        </button>
      </div>
      <p aria-live="polite" className="sr-only">
        {copied ? copiedLabel : ''}
      </p>
      {state === 'failed' ? (
        <Notice tone="error" className="mt-2">
          No pudimos copiarlo. Seleccioná el texto y copialo a mano.
        </Notice>
      ) : null}
    </div>
  )
}
