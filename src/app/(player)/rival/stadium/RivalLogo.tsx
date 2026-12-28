'use client'

import Link from 'next/link'
import { usePortalSession } from '@/components/site/PortalSessionProvider'

/**
 * El logo de RIVAL (con "powered by TurnoGol") para las cabeceras de las pantallas completas. Quien
 * está en la lista va a Hoy al tocarlo; el resto, a los partidos. En el celu es el único logo.
 */
export function RivalLogo() {
  const { session } = usePortalSession()
  const logo = (
    // SVG estático de public/: next/image no optimiza SVG y acá no hace falta.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand-assets/rival/rival-logo.svg"
      alt="RIVAL, powered by TurnoGol"
      className="rs-logo"
      width={155}
      height={31}
    />
  )
  return (
    <Link
      href={session ? '/hoy' : '/rival'}
      aria-label={session ? 'Ir a Hoy' : 'Ir a los partidos'}
      className="inline-flex min-h-11 items-center"
    >
      {logo}
    </Link>
  )
}
