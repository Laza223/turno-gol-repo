'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { MouseEvent } from 'react'
import { usePortalSession } from '@/components/site/PortalSessionProvider'

/** Pantallas a las que no se vuelve: el ingreso y los términos quedaron atrás. */
const NOT_BACK = ['/ingresar', '/verify', '/auth', '/api', '/aceptar-terminos']

type Entry = { url: string | null }
type Nav = { entries(): Entry[]; currentEntry: { index: number } | null }

/**
 * ¿La pantalla anterior es otra pantalla de acá? Lo dice la Navigation API, que solo ve las páginas
 * de este sitio: `history.length` cuenta también la de WhatsApp o Google. Un navegador sin ella (o la
 * misma pantalla con otro parámetro) usa el destino fijo.
 */
function cameFromHere(): boolean {
  const nav = (window as { navigation?: Nav }).navigation
  const index = nav?.currentEntry?.index ?? -1
  const url = index > 0 ? nav?.entries()[index - 1]?.url : null
  if (!url) return false
  const path = new URL(url).pathname
  return path !== window.location.pathname && !NOT_BACK.some((p) => path.startsWith(p))
}

/**
 * La flecha de RIVAL: vuelve a donde estaba la persona. Sin nada atrás (abrió un link), va a `href`
 * o, si no se pasa, a Hoy (en la lista de RIVAL) o a los partidos.
 */
export function BackLink({ href }: { href?: string }) {
  const router = useRouter()
  const { rivalV2 } = usePortalSession()

  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (!cameFromHere()) return
    e.preventDefault()
    router.back()
  }

  return (
    <Link
      href={href ?? (rivalV2 ? '/rival/hoy' : '/rival')}
      onClick={onClick}
      className="rs-icon-btn shrink-0"
      aria-label="Volver"
    >
      <span aria-hidden="true">←</span>
    </Link>
  )
}
