import type { ReactNode } from 'react'
import { MapPinIcon, SealCheckIcon } from '@phosphor-icons/react/ssr'
import { callDayTime } from '@/modules/match-calls/match-call-display'
import type { PublicMatchCall } from '@/modules/match-calls/match-call.types'
import '@/components/booking/reserva.css'
import './se-busca.css'

/** El marco de las dos páginas de un aviso: el título centrado y una columna de 480 px. */
export function MatchCallShell({
  kicker,
  title,
  startsAt,
  children,
}: {
  kicker: string
  title: string
  /** Sin hora no se muestra el renglón (un aviso cerrado). */
  startsAt?: Date
  children: ReactNode
}) {
  return (
    <div className="sb">
      <div className="rv-col">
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
    <div className="sb-card">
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
        <SealCheckIcon aria-hidden />
        La cancha ya está reservada
      </p>
    </div>
  )
}
