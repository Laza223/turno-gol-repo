// Puro (sin DB): texto del aviso al staff por una reserva online confirmada o
// cancelada. Lo usa `booking-staff-notification.service.ts` y la demo de venta.

export function bookingPushCopy(args: {
  event: 'confirmed' | 'canceled'
  /** Cancelación tardía (`late_cancel_hours`). Solo cambia el título de `canceled`. */
  late?: boolean
  court: string
  /** Día operativo 'YYYY-MM-DD'. */
  date: string
  /** 'HH:MM' o 'HH:MM:SS'. */
  start: string
  end: string
  /** Agregado de cambios de agenda ya encolados (`enqueueStaffAgendaChange`), si hay. */
  suffix?: string | null
}): { title: string; body: string; dateLabel: string; timeLabel: string } {
  const title =
    args.event === 'confirmed'
      ? `Nueva reserva — ${args.court}`
      : `${args.late ? 'Cancelación tardía' : 'Reserva cancelada'} — ${args.court}`
  const timeStart = args.start.slice(0, 5)
  const timeEnd = args.end.slice(0, 5)
  const dateLabel = args.date.split('-').reverse().join('/')
  const body = [`${dateLabel} · ${timeStart}–${timeEnd}`, args.suffix].filter(Boolean).join('. ')
  return { title, body, dateLabel, timeLabel: `${timeStart}–${timeEnd}` }
}
