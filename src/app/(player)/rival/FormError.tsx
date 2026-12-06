'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { IngresarLink } from '@/components/site/IngresarLink'

const ERROR = 'text-sm font-semibold leading-5 text-portal-bad'
const LINK =
  'inline-flex min-h-11 items-center text-sm font-semibold text-portal-slot-ink underline underline-offset-4'
/** Topes y envíos sin confirmar: se resuelven mirando Mis partidos. */
const MY_MATCHES_CODES: ReadonlySet<string> = new Set([
  'rival_limit_active',
  'rival_limit_requests',
  'unconfirmed',
])

/**
 * El error de una acción de RIVAL con la salida que le toca: sesión vencida → "Ingresar"; tope o
 * envío sin confirmar → "Ver mis partidos". Sin `code`, solo el mensaje.
 *
 * `revealOn`: para los botones que se tocan abajo (barra fija o final de la pantalla) con el error
 * más arriba, fuera de vista. Cada valor nuevo (una respuesta del envío) lo trae al centro, aunque
 * el mensaje se repita.
 */
export function FormError({
  error,
  code,
  revealOn,
}: {
  error: string
  code?: string
  revealOn?: object
}) {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!revealOn) return
    box.current?.scrollIntoView({
      block: 'center',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }, [revealOn])

  return (
    <div ref={box}>
      <p role="alert" className={ERROR}>
        {error}
      </p>
      {code === 'no_session' && <IngresarLink className={LINK}>Ingresar</IngresarLink>}
      {code !== undefined && MY_MATCHES_CODES.has(code) && (
        <Link href="/rival/mis-partidos" className={LINK}>
          Ver mis partidos
        </Link>
      )}
    </div>
  )
}
