'use client'

import { useTheme } from 'next-themes'
import { MonitorIcon, MoonIcon, SunIcon } from '@phosphor-icons/react/ssr'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import ThemeToggle from '@/components/theme/ThemeToggle'
import { useHydrated } from '@/hooks/use-client-value'

/**
 * Switch de tema para el header admin. Botón compacto (icono = tema activo)
 * que abre un panel glass con el `ThemeToggle` (Sistema/Claro/Oscuro)
 * reutilizado del portal. Guard `mounted`: el tema resuelto solo se conoce
 * client-side (next-themes).
 *
 * `Popover`, no `DropdownMenu`: `DropdownMenuContent` fuerza `role="menu"`,
 * que por ARIA solo puede contener `menuitem*` — un `role="radiogroup"`
 * (el `ThemeToggle`) adentro es una violación real (aria-required-children),
 * no un artefacto de la story.
 */
export function AdminThemeMenu() {
  const { theme, resolvedTheme } = useTheme()
  const mounted = useHydrated()

  const Icon = !mounted
    ? SunIcon
    : theme === 'system'
      ? MonitorIcon
      : resolvedTheme === 'dark'
        ? MoonIcon
        : SunIcon

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Cambiar tema"
          className="inline-flex h-11 w-11 md:h-10 md:w-10 items-center justify-center rounded-lg border border-border/60 bg-card/60 text-muted-foreground shadow-xs backdrop-blur-xs transition-all duration-200 hover:-translate-y-0.5 hover:bg-card hover:text-foreground hover:border-emerald-500/30 active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        aria-label="Cambiar tema"
        className="w-72 p-2.5 overflow-x-hidden"
      >
        <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Tema
        </p>
        <ThemeToggle />
      </PopoverContent>
    </Popover>
  )
}
