'use client'

import Link from 'next/link'
import { usePortalSession } from '@/components/site/PortalSessionProvider'
import { initialOf } from '@/modules/rival/matchday-display'

/** La inicial de arriba a la derecha: lleva a Tu Carta a quien está en la lista; al resto, a Cuenta. */
export function ProfileAvatar({ name }: { name: string }) {
  const { rivalV2 } = usePortalSession()
  return (
    <Link
      href={rivalV2 ? '/rival/perfil' : '/configuracion'}
      className="rs-avatar"
      aria-label={rivalV2 ? 'Tu Carta' : 'Tu cuenta'}
    >
      {initialOf(name)}
    </Link>
  )
}
