import Link from 'next/link'
import { ClockIcon } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'

/**
 * Al dueño le armaron el complejo sin saber su horario o cuánto cobra: hasta que lo cargue está
 * cerrado y nadie puede reservar. Los dos datos se completan juntos en Horarios.
 */
export function PendingSetupBanner({
  hours,
  prices,
}: {
  /** Falta el horario. */
  hours: boolean
  /** Falta el precio de alguna cancha. */
  prices: boolean
}) {
  if (!hours && !prices) return null
  const title =
    hours && prices
      ? 'Faltan tu horario y el precio de tus canchas.'
      : prices
        ? 'Falta el precio de tus canchas.'
        : 'Falta tu horario.'
  return (
    <Notice
      band
      tone="error"
      icon={ClockIcon}
      role="status"
      title={title}
      action={
        <Link
          href="/settings/horarios"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          Cargar
        </Link>
      }
    >
      Hasta que {hours && prices ? 'los' : 'lo'} cargues, nadie puede reservar.
    </Notice>
  )
}
