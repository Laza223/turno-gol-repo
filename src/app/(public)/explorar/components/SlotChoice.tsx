'use client'
import { useState } from 'react'
import Link from 'next/link'
import { CaretRightIcon } from '@phosphor-icons/react/ssr'
import { GlassSheetContent } from '@/components/ui/glass-sheet'
import { Sheet } from '@/components/ui/sheet'
import { formatArs, formatDayHeader } from '@/lib/format'
import { buildFichaHref, buildReservarHref } from '@/lib/booking/reserve-url'
import { summarizeHours } from '@/lib/booking/hour-summary'
import { useDayAvailability } from '../../[slug]/components/reserve-data'

type Props = { slug: string; name: string; formats: number[]; date: string; time: string }

function Options({ slug, name, formats, date, time }: Props) {
  const day = useDayAvailability(slug, date)
  const available =
    day.data && summarizeHours(day.data.courts).find((row) => row.time === time)?.courts
  const choices = formats.flatMap((format) => available?.find((c) => c.format === format) ?? [])
  return (
    <div className="grid gap-3 text-portal-ink">
      <p className="text-portal-soft">
        {name} · {formatDayHeader(date)}, {time}
      </p>
      {day.failure ? (
        <button className="min-h-12" onClick={day.retry}>
          No se pudieron cargar los turnos. Reintentar
        </button>
      ) : !day.data ? (
        <p role="status">Consultando disponibilidad…</p>
      ) : choices.length === 0 ? (
        <p role="status">Ya no quedan canchas libres a esa hora.</p>
      ) : (
        choices.map((c) => (
          <Link
            key={c.id}
            href={buildReservarHref(slug, { courtId: c.id, date, time })}
            className="flex items-center gap-3 rounded-2xl border border-portal-slot-line bg-portal-slot p-4 text-portal-slot-ink"
          >
            <span className="mr-auto">
              <b>Fútbol {c.format}</b>
              <small className="block">{2 * c.format} jugadores</small>
            </span>
            {c.price != null && <b>{formatArs(c.price)}</b>}
            <CaretRightIcon aria-hidden />
          </Link>
        ))
      )}
      <Link
        className="py-3 text-center font-semibold text-portal-green"
        href={buildFichaHref(slug, { date })}
      >
        Ver todos los horarios
      </Link>
    </div>
  )
}
export default function SlotChoice(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Reservar a las ${props.time}, elegir formato`}
        className="ex-slot w-full rounded-full border border-portal-slot-line bg-portal-slot text-sm font-semibold text-portal-slot-ink tabular-nums"
        onClick={() => setOpen(true)}
      >
        {props.time}
      </button>
      <GlassSheetContent title="¿Cuántos juegan?">
        {open && <Options {...props} />}
      </GlassSheetContent>
    </Sheet>
  )
}
