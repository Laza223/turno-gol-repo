import ReservaShell from '@/components/booking/ReservaDarkShell'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Esqueleto de la reserva confirmada: el mismo cascarón, la misma columna y el mismo ritmo que
 * `BookingSuccessCard` (la gota y el título centrados, el día y la hora grandes, el pase y el
 * botón), en vidrio con el brillo de carga, para que al llegar los datos nada se mueva.
 */
export default function ReservaExitoLoading() {
  return (
    <ReservaShell>
      <div className="grid justify-items-center pt-2 md:pt-8" role="status" aria-label="Cargando…">
        <Skeleton variant="glass" aria-hidden className="mb-4 size-[78px] rounded-full" />
        <Skeleton variant="glass" aria-hidden className="h-6 w-1/2 rounded-xl" />
        <Skeleton variant="glass" aria-hidden className="mt-2 h-9 w-4/5 rounded-2xl" />
        <Skeleton variant="glass" aria-hidden className="mt-1 h-9 w-3/5 rounded-2xl" />
        <Skeleton
          variant="glass"
          aria-hidden
          className="mt-[22px] h-[250px] w-full rounded-[30px]"
        />
        <Skeleton variant="glass" aria-hidden className="mt-[22px] h-13 w-full rounded-full" />
      </div>
    </ReservaShell>
  )
}
