'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ClockIcon } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'

const HORARIOS = '/settings/horarios'

/**
 * Al dueño le armaron el complejo sin saber su horario o cuánto cobra: hasta que lo cargue está
 * cerrado y nadie puede reservar. Los dos datos se completan juntos en Horarios, y ahí adentro el
 * aviso no se muestra: la pantalla ya los está pidiendo.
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
  const pathname = usePathname()
  if ((!hours && !prices) || pathname === HORARIOS) return null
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
        <Link href={HORARIOS} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          Cargar
        </Link>
      }
    >
      Hasta que {hours && prices ? 'los' : 'lo'} cargues, nadie puede reservar.
    </Notice>
  )
}
