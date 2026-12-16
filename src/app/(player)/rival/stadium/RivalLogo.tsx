'use client'

import Link from 'next/link'
import { usePortalSession } from '@/components/site/PortalSessionProvider'

/**
 * El logo de RIVAL (con "powered by TurnoGol") para las cabeceras de las pantallas completas. Quien
 * está en la lista no tiene el encabezado de TurnoGol ahí: el logo lo lleva a Hoy.
 */
export function RivalLogo() {
  const { rivalV2 } = usePortalSession()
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
  if (!rivalV2) return logo
  return (
    <Link href="/rival/hoy" aria-label="Ir a Hoy" className="inline-flex min-h-11 items-center">
      {logo}
    </Link>
  )
}
