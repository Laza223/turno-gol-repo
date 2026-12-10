import { CalendarDotsIcon, MapPinIcon } from '@phosphor-icons/react/ssr'
import { formatArs } from '@/lib/format'
import { cn } from '@/lib/utils'

type Props = {
  name?: string
  place?: string
  /** Cantidad por formato (`{ "5": 2 }`). */
  courts?: Record<string, number>
  hours?: { openHour: number; closeHour: number }
  /** Precio del turno más barato cargado, en centavos. */
  fromPrice?: number
  /** Hay más de un precio (otro formato o precio de noche): el chip dice "desde". */
  severalPrices?: boolean
  /** Renglón de abajo, separado por una línea fina: el link del complejo. */
  footer?: React.ReactNode
  className?: string
}

const hh = (hour: number) => `${String(hour).padStart(2, '0')}:00`

const totalCourts = (courts?: Record<string, number>) =>
  Object.values(courts ?? {}).reduce((sum, n) => sum + (n > 0 ? n : 0), 0)

/**
 * La ficha del complejo como la ven los jugadores: se arma con cada respuesta del alta
 * (columna derecha en la compu) y llega completa al final. Lo que falta se ve como
 * silueta; cada dato nuevo entra con un pulso (`.signup-pop`, keyed por su valor).
 */
export function ComplexBuildCard({
  name,
  place,
  courts,
  hours,
  fromPrice,
  severalPrices = false,
  footer,
  className,
}: Props) {
  const courtChips = Object.entries(courts ?? {})
    .filter(([, n]) => n > 0)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([format, n]) => `${n} × Fútbol ${format}`)

  return (
    <section
      aria-label="Tu complejo"
      className={cn('signup-glass rounded-[20px] p-5 text-left', className)}
    >
      {name ? (
        <p
          key={name}
          className="signup-pop font-display text-[28px] font-black italic leading-[1.08] tracking-tight text-balance wrap-anywhere text-white"
        >
          {name}
        </p>
      ) : (
        <span aria-hidden className="block h-7 w-48 rounded-md bg-white/8" />
      )}
      {place ? (
        <p
          key={place}
          className="signup-pop mt-2 flex items-start gap-1.5 text-[15px] text-muted-foreground"
        >
          <MapPinIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0">{place}</span>
        </p>
      ) : (
        <span aria-hidden className="mt-2.5 block h-4 w-36 rounded-md bg-white/6" />
      )}

      <div className="mt-3.5 flex flex-wrap gap-1.5">
        {courtChips.length > 0 ? (
          courtChips.map((chip) => (
            <Chip key={chip} lit>
              {chip}
            </Chip>
          ))
        ) : (
          <Ghost>Canchas</Ghost>
        )}
        {hours ? (
          <Chip key={`${hours.openHour}-${hours.closeHour}`}>
            <CalendarDotsIcon className="size-3.5" aria-hidden />
            {hh(hours.openHour)} a {hh(hours.closeHour)}
          </Chip>
        ) : (
          <Ghost>Horario</Ghost>
        )}
        {fromPrice ? (
          <Chip key={fromPrice}>
            {severalPrices ? 'Turno desde' : 'Turno'} {formatArs(fromPrice)}
          </Chip>
        ) : (
          <Ghost>Precio</Ghost>
        )}
      </div>

      {footer && <div className="mt-4 border-t border-white/10 pt-3.5">{footer}</div>}
    </section>
  )
}

/**
 * La ficha de una línea, arriba de cada pregunta en el celular: el nombre y cuántas
 * canchas lleva. La ficha entera queda para la compu y el final.
 */
export function ComplexStrip({
  name,
  courts,
  className,
}: {
  name?: string
  courts?: Record<string, number>
  className?: string
}) {
  const total = totalCourts(courts)
  return (
    <section
      aria-label="Tu complejo hasta ahora"
      className={cn(
        'signup-glass flex h-11 items-center gap-2 rounded-xl pl-3.5 pr-2.5',
        className,
      )}
    >
      {name ? (
        <p
          key={name}
          className="signup-pop min-w-0 flex-1 truncate font-display text-[15px] font-extrabold italic text-white"
        >
          {name}
        </p>
      ) : (
        <span aria-hidden className="block h-4 w-40 flex-1 rounded-md bg-white/8" />
      )}
      {total > 0 && (
        <Chip key={total}>
          {total} {total === 1 ? 'cancha' : 'canchas'}
        </Chip>
      )}
    </section>
  )
}

function Chip({ children, lit }: { children: React.ReactNode; lit?: boolean }) {
  return (
    <span
      className={cn(
        'signup-pop inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold whitespace-nowrap tabular-nums',
        lit ? 'signup-lit text-emerald-200' : 'border-white/12 bg-white/5 text-slate-200',
      )}
    >
      {children}
    </span>
  )
}

function Ghost({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center rounded-full border border-dashed border-white/15 px-2.5 text-xs text-slate-400">
      {children}
    </span>
  )
}
