'use client'

import type { CSSProperties } from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'

const OPTIONS = [
  { href: '/explorar', label: 'Reservar cancha' },
  { href: '/mis-reservas', label: 'Mis reservas' },
] as const

/**
 * "Reservar cancha / Mis reservas": la pestaña Canchas de la barra de RIVAL junta las dos pantallas.
 * Lo dibuja el marco del portal (las páginas no cambian) y solo en el celu: en la compu los dos
 * links ya están en el encabezado.
 */
export function CanchasSwitch({ current }: { current: (typeof OPTIONS)[number]['href'] }) {
  return (
    <nav aria-label="Canchas" className="mx-auto w-full max-w-md px-4 pt-3 md:hidden">
      <div
        className="glass relative grid grid-cols-2 gap-1 rounded-full p-1"
        style={{ '--n': 2, '--i': current === '/explorar' ? 0 : 1 } as CSSProperties}
      >
        <span aria-hidden className="segmented-pill" />
        {OPTIONS.map((o) => (
          <Link
            key={o.href}
            href={o.href}
            aria-current={o.href === current ? 'page' : undefined}
            className={cn(
              'relative z-10 flex min-h-11 items-center justify-center rounded-full text-sm',
              o.href === current
                ? 'font-semibold text-[var(--portal-slot-ink)]'
                : 'font-medium text-[var(--portal-ink)]',
            )}
          >
            {o.label}
          </Link>
        ))}
      </div>
    </nav>
  )
}
