'use client'

import { XIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import type { NewBookingAlert } from '@/hooks/use-new-booking-alerts'

/** "hoy", "mañana" o "sáb 12/12": el día del turno dicho como en el mostrador. */
function dayLabel(date: string, today: string, tomorrow: string): string {
  if (date === today) return 'hoy'
  if (date === tomorrow) return 'mañana'
  const d = new Date(`${date}T12:00:00Z`)
  const weekday = d
    .toLocaleDateString('es-AR', { weekday: 'short', timeZone: 'UTC' })
    .replace('.', '')
  return `${weekday} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`
}

/**
 * Cartel de reserva nueva, arriba a la derecha (decisión del dueño, 2026-12-06).
 * Queda hasta que lo cierran o tocan "Ver turno": el encargado puede estar
 * atendiendo la cantina cuando entra. Arriba tapa el nombre de un par de
 * canchas; abajo taparía la noche, que es peor.
 */
export function NewBookingAlerts({
  alerts,
  courtNameById,
  today,
  tomorrow,
  onView,
  onDismiss,
}: {
  alerts: NewBookingAlert[]
  courtNameById: ReadonlyMap<string, string>
  today: string
  tomorrow: string
  onView: (alert: NewBookingAlert) => void
  onDismiss: (id: string) => void
}) {
  if (alerts.length === 0) return null
  return (
    <div
      role="region"
      aria-label="Reservas nuevas"
      className="fixed top-[calc(3.75rem+env(safe-area-inset-top)+0.75rem)] right-4 z-40 flex w-[min(21rem,calc(100vw-2rem))] flex-col gap-2 lg:right-6"
    >
      {alerts.map((alert) => {
        const court = courtNameById.get(alert.courtId) ?? 'Cancha'
        return (
          <div
            key={alert.id}
            role="status"
            className="rounded-xl border border-l-4 border-border border-l-primary bg-card p-3 text-card-foreground shadow-lg"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-bold">
                <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-primary" />
                Nueva reserva online
              </p>
              <button
                type="button"
                onClick={() => onDismiss(alert.id)}
                aria-label={`Cerrar el aviso de ${alert.name}`}
                className="-m-1 rounded-md p-1 text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon aria-hidden className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 truncate text-sm">{alert.name}</p>
            <p className="text-[13px] text-muted-foreground">
              {court} · {dayLabel(alert.date, today, tomorrow)} {alert.timeStart}
            </p>
            <Button type="button" size="sm" className="mt-2.5" onClick={() => onView(alert)}>
              Ver turno
            </Button>
          </div>
        )
      })}
    </div>
  )
}
