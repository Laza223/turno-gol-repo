'use client'

import { useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarBlankIcon, CaretDownIcon } from '@phosphor-icons/react/ssr'
import { cn } from '@/lib/utils'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { MonthGrid } from '@/components/ui/month-grid'
import { filterChipClass } from '@/components/ui/view-switch'
import { DATE_TOKEN } from './period-token'

type PeriodOption = {
  key: string
  label: string
  active: boolean
} & ({ href: string } | { onSelect: () => void })

/**
 * El selector de día o de mes de la barra (encabezados, 2026-12-06,
 * `docs/decisions/2026-12-06-encabezados.md`): una píldora con el calendario, la fecha y una
 * flecha hacia abajo, sin flechas de anterior y siguiente. Al tocarla se abre lo mismo en dos
 * formas: la hoja de abajo del molde en el teléfono y un globo debajo de la píldora en la compu.
 * Adentro, botones rápidos ("Ayer · Hoy · Mañana…", las noches anteriores o los meses) y, si
 * hace falta, el calendario del mes.
 *
 * La forma se elige al tocar, no al pintar: `useIsDesktop` responde "escritorio" durante la
 * hidratación (ver `.claude/rules/ui-next.md`), y al momento del toque `matchMedia` ya es real.
 *
 * Mirando otro día que no es el de hoy (`isCurrent: false`) la píldora marca el borde y, en la
 * compu, suma `reset` al lado ("Volver a hoy"). En el teléfono, "Hoy" está entre los botones.
 */
export function PeriodPicker({
  label,
  deskLabel,
  isCurrent,
  title,
  options,
  optionsColumns,
  calendar,
  reset,
  className,
}: {
  /** Lo que dice la píldora en el teléfono: "Hoy", "Jue 22", "Este mes". */
  label: string
  /** En la compu, si es otro: "Hoy · jueves 24 de septiembre". */
  deskLabel?: string
  isCurrent: boolean
  /** Título de lo que se abre; también es el nombre accesible de la píldora. */
  title: string
  options: PeriodOption[]
  /** De a tres por renglón (los meses); sin esto, bajan de renglón como entren. */
  optionsColumns?: 3
  /**
   * El calendario debajo de los botones: el día elegido, adónde lleva cada día y el último día
   * que se puede elegir. Solo datos, sin funciones: la página que lo arma es un Server Component
   * y una función no cruza al navegador (la de Cuentas tiraba la pantalla de error entera).
   */
  calendar?: {
    value: string
    /** El href con `DATE_TOKEN` donde va el día ("/caja/cuentas?dia=__dia__"). */
    hrefTemplate: string
    /** "YYYY-MM-DD": los días después de este quedan apagados. */
    max?: string
  }
  reset?: { label: string; href: string }
  className?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [desk, setDesk] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  function toggle() {
    if (open) {
      setOpen(false)
      return
    }
    setDesk(window.matchMedia('(min-width: 1024px)').matches)
    setOpen(true)
  }

  const body: ReactNode = (
    <div className="space-y-4">
      {options.length > 0 && (
        <div
          className={cn(optionsColumns === 3 ? 'grid grid-cols-3 gap-2' : 'flex flex-wrap gap-2')}
        >
          {options.map((o) => {
            // De a tres, el tilde de la elegida no entraba al lado de "Mar 2026" y la partía en
            // dos renglones: menos margen y nunca de corrido a otra línea.
            const chip = cn(
              filterChipClass(o.active),
              optionsColumns === 3 && 'w-full px-2 whitespace-nowrap',
            )
            return 'href' in o ? (
              <Link
                key={o.key}
                href={o.href}
                aria-current={o.active ? 'true' : undefined}
                onClick={() => setOpen(false)}
                className={chip}
              >
                {o.label}
              </Link>
            ) : (
              <button
                key={o.key}
                type="button"
                aria-pressed={o.active}
                onClick={() => {
                  o.onSelect()
                  setOpen(false)
                }}
                className={chip}
              >
                {o.label}
              </button>
            )
          })}
        </div>
      )}
      {calendar && (
        <MonthGrid
          value={calendar.value}
          isDisabled={calendar.max ? (d) => d > (calendar.max ?? '') : undefined}
          onSelect={(date) => {
            setOpen(false)
            router.push(calendar.hrefTemplate.replace(DATE_TOKEN, date))
          }}
        />
      )}
    </div>
  )

  return (
    <div className={cn('flex shrink-0 items-center gap-1', className)}>
      <Popover open={open && desk} onOpenChange={(next) => !next && setOpen(false)}>
        <PopoverAnchor asChild>
          <button
            ref={triggerRef}
            type="button"
            onClick={toggle}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={`${title}: ${deskLabel ?? label}`}
            className={cn(
              'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 text-sm font-semibold whitespace-nowrap text-foreground shadow-xs transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring md:h-10',
              isCurrent ? 'border-border' : 'border-foreground/40',
            )}
          >
            <CalendarBlankIcon aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="lg:hidden">{label}</span>
            <span className="max-lg:hidden">{deskLabel ?? label}</span>
            <CaretDownIcon aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        </PopoverAnchor>
        <PopoverContent
          align="center"
          sideOffset={8}
          aria-label={title}
          // Tocar la píldora con el globo abierto lo cierra (toggle): sin esto, Radix lo cerraba
          // por el clic afuera y el mismo clic lo volvía a abrir.
          onInteractOutside={(e) => {
            if (triggerRef.current?.contains(e.target as Node)) e.preventDefault()
          }}
          className="w-[340px] rounded-2xl border border-border bg-popover/95 p-4 text-popover-foreground shadow-2xl backdrop-blur-md"
        >
          <p className="mb-3 text-sm font-semibold text-foreground">{title}</p>
          {body}
        </PopoverContent>
      </Popover>

      {!isCurrent && reset && (
        <Link
          href={reset.href}
          className="inline-flex h-10 shrink-0 items-center px-2 text-sm font-medium text-foreground underline decoration-[1.5px] underline-offset-4 hover:text-emerald-800 max-lg:hidden dark:hover:text-emerald-300"
        >
          {reset.label}
        </Link>
      )}

      <Dialog open={open && !desk} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <DialogBody className="pb-6">{body}</DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  )
}
