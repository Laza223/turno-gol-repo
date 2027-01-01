import Link from 'next/link'
import type { ReactNode } from 'react'
import {
  ArrowLeftIcon,
  BuildingOfficeIcon,
  MapPinIcon,
  SealCheckIcon,
} from '@phosphor-icons/react/ssr'
import { callDayTime } from '@/modules/match-calls/match-call-display'
import type { PublicMatchCall } from '@/modules/match-calls/match-call.types'
import '@/components/booking/reserva.css'
import '@/components/world/portal-app.css'
import './se-busca.css'

/** El marco de las dos páginas de un aviso en vidrio Nocturna (compartido con `/rival/aviso/[id]`). */
export function MatchCallShell({
  kicker,
  title,
  startsAt,
  backHref,
  publishedByComplex = false,
  children,
}: {
  kicker: string
  title: string
  /** Sin hora no se muestra el renglón (un aviso cerrado). */
  startsAt?: Date
  /** Enlace de vuelta determinístico (`/${slug}` para entrada fría). */
  backHref?: string
  /** Muestra el badge explícito "Publicado por el complejo" (IA-RIVAL §3.7). */
  publishedByComplex?: boolean
  children: ReactNode
}) {
  return (
    <div className="portal-ambient sb pb-12">
      <div className="rv-col">
        {backHref ? (
          <header className="sb-bar">
            <Link
              href={backHref}
              aria-label="Volver"
              className="glass-painted inline-grid size-11 place-items-center rounded-full text-portal-ink focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-portal-green"
            >
              <ArrowLeftIcon className="size-5" aria-hidden />
            </Link>
            {publishedByComplex ? (
              <span className="pa-tag pa-tag--off inline-flex items-center gap-1.5">
                <BuildingOfficeIcon className="size-3.5 shrink-0" aria-hidden />
                Publicado por el complejo
              </span>
            ) : (
              <span />
            )}
            <span className="size-11" aria-hidden />
          </header>
        ) : null}
        <div className="sb-head">
          <p className="sb-kicker">{kicker}</p>
          <h1 className="rv-h1">{title}</h1>
          {startsAt && <p className="sb-when">{callDayTime(startsAt)}</p>}
        </div>
        {children}
      </div>
    </div>
  )
}

/** Dónde se juega. */
export function MatchCallPlace({ call }: { call: PublicMatchCall }) {
  const address = [call.tenantAddress, call.tenantCity].filter(Boolean).join(', ')
  return (
    <div className="sb-card glass-painted">
      <div>
        <b>{call.tenantName}</b>
        <p className="rv-small">
          {call.courtName} · Fútbol {call.format}
        </p>
      </div>
      <hr />
      {address && (
        <p className="sb-line">
          <MapPinIcon aria-hidden />
          {address}
        </p>
      )}
      <p className="sb-line">
        <SealCheckIcon className="text-portal-green" aria-hidden />
        La cancha ya está reservada
      </p>
    </div>
  )
}
