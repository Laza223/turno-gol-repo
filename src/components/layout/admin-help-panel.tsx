'use client'

import { useId, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRightIcon,
  CaretDownIcon,
  EnvelopeIcon,
  MagnifyingGlassIcon,
  QuestionIcon,
} from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { StaffRole } from '@/modules/staff/roles'
import { SUPPORT_EMAIL } from '@/shared/constants'
import { getHelpGuides, getHelpReportHref } from './admin-help-guides'

interface AdminHelpPanelProps {
  pathname: string
  staffRole?: StaffRole
  readOnly?: boolean
  open: boolean
  onClose: () => void
  restoreFocus: () => void
}

export function AdminHelpPanel({
  pathname,
  staffRole,
  readOnly,
  open,
  onClose,
  restoreFocus,
}: AdminHelpPanelProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [query, setQuery] = useState('')
  const searchId = useId()
  const guides = getHelpGuides({ pathname, staffRole, readOnly, query })

  function close() {
    setQuery('')
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && close()}>
      {/* Molde de modales (2026-12-04): en el teléfono, la hoja de abajo con alto fijo (abrir una
          guía no la hace saltar); desde `md`, el panel de la derecha de siempre. */}
      <DialogContent
        size="work"
        placement="right"
        className="h-[min(85dvh,calc(var(--dialog-vh,100dvh)-2.5rem))] md:h-auto md:w-[24rem]"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          titleRef.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          restoreFocus()
        }}
      >
        <DialogHeader icon={<QuestionIcon />}>
          <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none">
            Ayuda
          </DialogTitle>
        </DialogHeader>

        <div className="shrink-0 px-5 pt-4 md:px-6">
          <label htmlFor={searchId} className="sr-only">
            ¿Qué querés hacer?
          </label>
          <div className="relative">
            <MagnifyingGlassIcon
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id={searchId}
              type="search"
              placeholder="¿Qué querés hacer?"
              className="pl-9 placeholder:text-muted-foreground"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>

        <DialogBody className="gap-0 py-3">
          <p role="status" className="sr-only">
            {query.trim() && `${guides.length} ${guides.length === 1 ? 'resultado' : 'resultados'}`}
          </p>
          {guides.length === 0 ? (
            <div className="space-y-1 py-3 text-sm">
              <p className="font-medium text-foreground">No encontramos esa tarea.</p>
              <p className="text-muted-foreground">Probá con «turnos fijos» o «por cobrar».</p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {guides.map((guide) => (
                <li key={guide.id}>
                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-sm font-medium text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden [&::-webkit-details-marker]:hidden">
                      {guide.title}
                      <CaretDownIcon
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground group-open:rotate-180"
                      />
                    </summary>
                    <div className="px-2 pt-1 pb-3">
                      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
                        {guide.answer}
                      </p>
                      <Link
                        href={guide.href}
                        prefetch={false}
                        onNavigate={close}
                        className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}
                      >
                        {guide.linkLabel}
                        <ArrowRightIcon aria-hidden="true" className="size-4" />
                      </Link>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </DialogBody>

        <DialogFooter className="gap-0">
          <a
            href={getHelpReportHref(pathname)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
          >
            <EnvelopeIcon aria-hidden="true" className="size-4" />
            Reportar un problema
          </a>
          <p className="text-sm text-muted-foreground">{SUPPORT_EMAIL}</p>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
