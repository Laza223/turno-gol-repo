'use client'

import Link from 'next/link'
import {
  CalendarBlankIcon,
  CalendarDotsIcon,
  CaretDownIcon,
  CheckIcon,
  ListIcon,
} from '@phosphor-icons/react/ssr'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export type GrillaTab = 'day' | 'week' | 'list'

export type GrillaTabLink = { key: GrillaTab; href: string; label: string }

const ICONS = { day: CalendarBlankIcon, week: CalendarDotsIcon, list: ListIcon } as const

/**
 * El selector de vista del celular y la tablet (rediseño mobile, 2026-12-07):
 * en la barra de arriba no entra el segmento "Día · Semana · Lista" al lado de
 * la fecha, así que va un botón de 36 px con el ícono de la vista actual y
 * `▾`. Las opciones son los mismos links del segmento de la compu, con tilde
 * en la que se está mirando.
 *
 * `max-lg:order-last`: el portal de las pestañas se monta antes que los
 * controles de la vista, y este botón tiene que quedar a la derecha de todo.
 */
export function GrillaViewMenu({ active, tabs }: { active: GrillaTab; tabs: GrillaTabLink[] }) {
  const Icon = ICONS[active]
  const activeLabel = tabs.find((t) => t.key === active)?.label ?? ''
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Vista: ${activeLabel}. Cambiar vista`}
        className="ml-auto inline-flex h-9 shrink-0 items-center gap-0.5 rounded-lg bg-secondary px-2 text-secondary-foreground transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring max-lg:order-last lg:hidden"
      >
        <Icon aria-hidden className="h-4 w-4" />
        <CaretDownIcon aria-hidden className="h-3.5 w-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {tabs.map((tab) => {
          const isActive = tab.key === active
          const TabIcon = ICONS[tab.key]
          return (
            <DropdownMenuItem key={tab.key} asChild>
              <Link
                href={tab.href}
                aria-current={isActive ? 'page' : undefined}
                className={cn('gap-2', isActive && 'font-semibold')}
              >
                <TabIcon aria-hidden className="h-4 w-4 text-muted-foreground" />
                <span className="flex-1">{tab.label}</span>
                {isActive && <CheckIcon aria-hidden className="h-4 w-4" />}
              </Link>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
