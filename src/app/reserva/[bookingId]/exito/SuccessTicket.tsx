import {
  type BookingSummaryData,
  SummaryHead,
  SummaryRows,
} from '@/app/(public)/[slug]/reservar/components/BookingSummary'

/**
 * La insignia verde, el título y el ticket de la reserva confirmada, sin nada más: ni la
 * coreografía (`CelebrateOnce`, que usa una cookie) ni las acciones. Las clases `rv-*` son las de
 * la pantalla de éxito: dentro de `.rv-celebrate` se animan, fuera se ven quietas.
 */
export function SuccessTicket({ summary }: { summary: BookingSummaryData }) {
  return (
    <>
      <span className="rv-badge">
        {/* El tilde se traza (`pathLength` = 1): es el `Check` de Phosphor dibujado a mano. */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path className="rv-tick" d="M20 6 9 17l-5-5" pathLength={1} />
        </svg>
      </span>
      <h1 className="rv-h1 rv-at-title">¡Reserva confirmada!</h1>

      {/* El ticket se imprime: sale de la ranura de arriba hacia abajo (`.rv-slot` recorta). */}
      <div className="rv-slot">
        <section aria-label="Tu turno" className="rv-ticket glass-painted">
          <SummaryHead data={summary} />
          <SummaryRows data={summary} />
        </section>
      </div>
    </>
  )
}
