'use client'

import Link from 'next/link'
import { usePortalSession } from './PortalSessionProvider'

/** Solo estos destinos dependen de la sesión. El resto del pie se sirve en el HTML inicial. */
export function FooterPlayerLinks() {
  const { staffPanelPath, rivalEnabled } = usePortalSession()
  return (
    <>
      {!staffPanelPath && (
        <li>
          <Link href="/mis-reservas">Mis reservas</Link>
        </li>
      )}
      {rivalEnabled && (
        <li>
          <Link href="/rival">Partidos abiertos</Link>
        </li>
      )}
    </>
  )
}
