import Image from 'next/image'
import { MapPinIcon, NavigationArrowIcon } from '@phosphor-icons/react/ssr'
import { formatLabel } from '@/components/public/courtFacets'
import { capitalizeFirst, formatArs, formatDayHeader } from '@/lib/format'
import '@/components/booking/reserva.css'

/** Lo que dice el pase de la reserva confirmada. */
export type SuccessPassData = {
  tenantName: string
  /** La portada del complejo (o su logo): la miniatura de 52 px. Sin ella va el nombre solo. */
  imageUrl?: string | null
  courtName: string
  /** Jugadores por lado de la cancha (`courts.format`): "Cancha 2 · Fútbol 5". */
  courtFormat?: number
  /** Dirección y ciudad, como se escriben ("Av. Rivadavia 4820, Rosario"). */
  where: string
  /** "Cómo llegar" (`buildDirectionsHref`). `null` = no hay a dónde mandarlo: la dirección va sola. */
  directionsHref: string | null
  /** "YYYY-MM-DD": el día CALENDARIO en que se juega, no el operativo. */
  date: string
  /** "HH:MM" */
  timeStart: string
  timeEnd: string
  price: number
  /** La seña que se pagó. 0 = sin seña. */
  depositPaid: number
  /** El complejo oculta sus precios: ningún monto, en ningún texto ni atributo. */
  hidePrices: boolean
}

/** El tilde de la gota y el del talón: se trazan (`pathLength` = 1). */
function Tick({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M5.6 12.7 9.9 16.9 18.4 7.6" pathLength={1} />
    </svg>
  )
}

/**
 * El talón del pase: cómo quedó la plata. Sin seña (la mayoría de los complejos) arranca con
 * "Turno a tu nombre"; con seña, "Seña pagada". Debajo, lo que se paga en el complejo. Con los
 * precios ocultos no hay montos: sin seña las mismas filas sin cifras y con seña una sola línea.
 */
function PassStub({ pass }: { pass: SuccessPassData }) {
  const withDeposit = pass.depositPaid > 0
  if (withDeposit && pass.hidePrices) {
    return (
      <div className="rv-pass__stub">
        <p className="rv-pass__note">Seña pagada. El resto lo abonás en el complejo.</p>
      </div>
    )
  }
  const rest = Math.max(pass.price - pass.depositPaid, 0)
  return (
    <div className="rv-pass__stub">
      <p className="rv-pass__row is-ok">
        <span>
          <Tick className="rv-pass__tick" />
          {withDeposit ? 'Seña pagada' : 'Turno a tu nombre'}
        </span>
        {withDeposit && <span className="num">{formatArs(pass.depositPaid)}</span>}
      </p>
      {/* Con una seña del total no queda nada por pagar en el complejo. */}
      {(!withDeposit || rest > 0) && (
        <p className="rv-pass__row">
          <span>Pagás en el complejo</span>
          {!pass.hidePrices && rest > 0 && <span className="num">{formatArs(rest)}</span>}
        </p>
      )}
    </div>
  )
}

/**
 * La gota de vidrio, el título, el día y la hora grandes y el pase del turno (diseño del
 * 2026-12-11, `.impeccable/mocks/2026-12-11-reserva-confirmada/`): el complejo y la cancha, la
 * dirección con "Cómo llegar" y, después del corte, el talón con la plata. Sin acciones ni
 * coreografía: las clases `rv-*` se animan solo adentro de `.rv-celebrate` (`CelebrateOnce`).
 *
 * Al llegar desde "Confirmá tu reserva", `CelebrateOnce` hace volar la gota desde el círculo del
 * deslizable y el pase desde el resumen (`.rv-drop` y `.rv-pass`); desde "Confirmando tu pago…",
 * la gota vuela desde el círculo que gira.
 */
export function SuccessTicket({ pass }: { pass: SuccessPassData }) {
  return (
    <>
      <span className="rv-drop" aria-hidden>
        <Tick className="rv-drop__tick" />
      </span>
      <h1 className="rv-ok-title">¡Reserva confirmada!</h1>

      <section aria-label="Tu turno" className="rv-turn">
        <p className="rv-when">
          <span className="rv-when__day">{capitalizeFirst(formatDayHeader(pass.date))}</span>{' '}
          <span className="rv-when__hour num">
            {pass.timeStart} a {pass.timeEnd}
          </span>
        </p>

        <div className="rv-pass">
          <div className="rv-pass__body">
            <div className="rv-pass__where">
              {pass.imageUrl && (
                <Image src={pass.imageUrl} alt="" width={52} height={52} sizes="52px" />
              )}
              <div>
                <h2>{pass.tenantName}</h2>
                <span>
                  {pass.courtName}
                  {pass.courtFormat ? (
                    <>
                      {' · '}
                      <span className="whitespace-nowrap">{formatLabel(pass.courtFormat)}</span>
                    </>
                  ) : null}
                </span>
              </div>
            </div>
            {pass.directionsHref ? (
              <a
                href={pass.directionsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="rv-pass__addr"
              >
                <MapPinIcon className="rv-pass__pin" aria-hidden />
                <span className="rv-pass__where-text">{pass.where}</span>
                <span className="rv-pass__go">
                  <NavigationArrowIcon aria-hidden />
                  Cómo llegar
                </span>
              </a>
            ) : pass.where ? (
              <p className="rv-pass__addr">
                <MapPinIcon className="rv-pass__pin" aria-hidden />
                <span className="rv-pass__where-text">{pass.where}</span>
              </p>
            ) : null}
          </div>
          <PassStub pass={pass} />
        </div>
      </section>
    </>
  )
}
