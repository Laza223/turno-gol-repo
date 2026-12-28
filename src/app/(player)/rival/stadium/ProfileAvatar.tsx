'use client'

import Link from 'next/link'
import { initialOf } from '@/modules/rival/matchday-display'

/** La inicial de arriba a la derecha: lleva a tu Perfil. */
export function ProfileAvatar({ name }: { name: string }) {
  return (
    <Link href="/configuracion" className="rs-avatar" aria-label="Tu perfil">
      {initialOf(name)}
    </Link>
  )
}
