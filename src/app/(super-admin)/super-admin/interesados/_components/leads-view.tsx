'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { ArrowRightIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { TONE_BADGE, TONE_TEXT } from '@/lib/status-tone'
import { cn } from '@/lib/utils'
import type {
  LeadInquiryFilter,
  LeadInquiryListResult,
  LeadInquiryRow,
} from '@/modules/leads/lead-inquiry.service'
import type { LeadAdminStatus, LeadEntrySource } from '@/modules/leads/lead.schema'
import { courtsLabel, CURRENT_SYSTEM_LABELS } from '@/modules/leads/lead-message'
import type { ActionResult } from '@/shared/types/action-result'
import { formatShortDateTime } from '../../_components/sa-format'

const FILTERS: ReadonlyArray<{ id: LeadInquiryFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'abandoned', label: 'Sin enviar WhatsApp' },
  { id: 'whatsapp', label: 'Abrieron WhatsApp' },
  { id: 'managed', label: 'Gestionados' },
]

const SOURCE_LABELS: Record<LeadEntrySource, string> = {
  hero: 'Hero',
  demo: 'Demo',
  precio: 'Bloque precio',
  sticky: 'Barra celu',
  cierre: 'Cierre',
  header: 'Cabecera',
  footer: 'Pie',
  precios: '/precios',
  armar: '/armar',
  otro: 'Otro',
}

const ADMIN_STATUS_LABEL: Record<LeadAdminStatus, string> = {
  new: 'Nuevo',
  contacted: 'Contactado',
  converted: 'Convertido',
  discarded: 'Descartado',
}

const ADMIN_STATUS_TONE: Record<LeadAdminStatus, keyof typeof TONE_BADGE> = {
  new: 'neutral',
  contacted: 'info',
  converted: 'success',
  discarded: 'neutral',
}

function StatusControls({
  row,
  onUpdateStatus,
  onError,
}: {
  row: LeadInquiryRow
  onUpdateStatus: (id: string, status: LeadAdminStatus) => Promise<ActionResult>
  onError: (msg: string | null) => void
}) {
  const [pending, startTransition] = useTransition()

  const apply = (next: LeadAdminStatus) => {
    onError(null)
    startTransition(async () => {
      const res = await onUpdateStatus(row.id, next)
      if (!res.success) {
        startTransition(() => onError(res.error))
      }
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {row.adminStatus !== 'contacted' && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => apply('contacted')}
        >
          Contactado
        </Button>
      )}
      {row.adminStatus !== 'converted' && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => apply('converted')}
        >
          Convertido
        </Button>
      )}
      {row.adminStatus !== 'discarded' ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => apply('discarded')}
        >
          Descartar
        </Button>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => apply('new')}
        >
          Reabrir
        </Button>
      )}
    </div>
  )
}

export function LeadsView({
  data,
  activeFilter,
  onUpdateStatus,
}: {
  data: LeadInquiryListResult
  activeFilter: LeadInquiryFilter
  onUpdateStatus: (id: string, status: LeadAdminStatus) => Promise<ActionResult>
}) {
  const [error, setError] = useState<string | null>(null)
  const { summary, items } = data
  const waRate =
    summary.total30d > 0 ? Math.round((summary.whatsappClicked30d / summary.total30d) * 100) : 0

  return (
    <div className="space-y-4 lg:space-y-6">
      {/* KPIs 30 días */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Empezaron el modal (30 d)
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{summary.total30d}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.demoInteracted30d} probaron la demo antes
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Sin enviar WhatsApp
          </p>
          <p className={cn('mt-1 text-2xl font-bold tabular-nums', TONE_TEXT.warning)}>
            {summary.abandoned30d}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Completaron datos y cerraron antes</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Abrieron WhatsApp
          </p>
          <p className={cn('mt-1 text-2xl font-bold tabular-nums', TONE_TEXT.success)}>
            {summary.whatsappClicked30d}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{waRate}% de los que empezaron</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Desde Instagram
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{summary.fromInstagram30d}</p>
          <p className="mt-1 text-xs text-muted-foreground">Con marca ?o=ig</p>
        </div>
      </div>

      {/* Filtros + acción rápida */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="navigation" aria-label="Filtrar interesados">
          {FILTERS.map((f) => {
            const active = activeFilter === f.id
            const href =
              f.id === 'all'
                ? '/super-admin/interesados'
                : `/super-admin/interesados?filtro=${f.id}`
            return (
              <Link
                key={f.id}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors',
                  active
                    ? 'border-primary bg-primary/10 text-emerald-800 dark:text-emerald-300'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {f.label}
              </Link>
            )
          })}
        </div>

        <Link
          href="/super-admin/venta/nuevo"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-accent"
        >
          Armar borrador de complejo
          <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      {/* Listado */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center">
          <p className="text-sm font-medium text-foreground">No hay interesados en este filtro.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Cada complejo que empiece el modal de /para-complejos o /precios va a aparecer acá.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <ul className="divide-y divide-border">
            {items.map((row) => {
              const sentWa = Boolean(row.whatsappClickedAt)
              const courtsText = courtsLabel(row.courts ?? undefined) ?? 'Sin elegir canchas'
              const systemText = row.currentSystem
                ? CURRENT_SYSTEM_LABELS[row.currentSystem]
                : 'Sin elegir sistema'

              return (
                <li
                  key={row.id}
                  className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">
                        {row.complexName ?? 'Complejo sin nombre'}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                          sentWa ? TONE_BADGE.success : TONE_BADGE.warning,
                        )}
                      >
                        {sentWa ? 'Abrió WhatsApp' : 'No envió WhatsApp'}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                          TONE_BADGE[ADMIN_STATUS_TONE[row.adminStatus]],
                        )}
                      >
                        {ADMIN_STATUS_LABEL[row.adminStatus]}
                      </span>
                      {row.origin === 'ig' && (
                        <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-foreground">
                          Instagram
                        </span>
                      )}
                      {row.demoInteracted && (
                        <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-muted-foreground">
                          Probó demo
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-muted-foreground">
                      {courtsText} · {systemText}
                      {row.entrySource ? ` · desde ${SOURCE_LABELS[row.entrySource]}` : ''}
                      {row.referralCode ? ` · referido ${row.referralCode}` : ''}
                    </p>

                    <p className="text-xs text-muted-foreground tabular-nums">
                      Actividad: {formatShortDateTime(row.updatedAt)}
                      {row.whatsappClickedAt
                        ? ` · WhatsApp: ${formatShortDateTime(row.whatsappClickedAt)}`
                        : ''}
                    </p>
                  </div>

                  <StatusControls row={row} onUpdateStatus={onUpdateStatus} onError={setError} />
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
