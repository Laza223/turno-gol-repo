import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { requireSeller } from '@/modules/sellers/seller.guards'
import { signOutAction } from '@/app/(admin)/actions/auth'
import { SellerShell } from './_components/seller-shell'

// Panel interno: nunca indexable.
export const metadata: Metadata = {
  title: 'Vendedor · TurnoGol',
  robots: { index: false, follow: false },
}

/**
 * Panel del vendedor (docs/decisions/2026-11-30-vendedores.md, decisión 1). El guard
 * exige el flag `sellers`, el claim de vendedor y su fila activa; cada página lo
 * vuelve a pedir, porque un layout no protege a sus páginas por sí solo.
 */
export default async function SellerLayout({ children }: { children: ReactNode }) {
  const auth = await requireSeller()
  const name = `${auth.seller.firstName} ${auth.seller.lastName}`.trim()
  return (
    <SellerShell sellerName={name} signOut={signOutAction}>
      {children}
    </SellerShell>
  )
}
