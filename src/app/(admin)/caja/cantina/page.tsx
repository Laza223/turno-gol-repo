import { redirect } from 'next/navigation'

/**
 * Compat: vender vive en Hoy (docs/producto/reservas-y-grilla.md).
 * Redirect para bookmarks/atajos del personal acostumbrado a esta URL.
 */
export default function CajaCantinaRedirectPage() {
  redirect('/dashboard')
}
