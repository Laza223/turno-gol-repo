import { MapPinIcon, SoccerBallIcon, ClockIcon, CaretRightIcon } from '@phosphor-icons/react/ssr'
import SlotChoice from './SlotChoice'
import { ViewTransition, type CSSProperties } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import type { PublicTenantCard } from '@/modules/tenants/search.service'
import type { TodayFreeSlots } from '@/modules/tenants/availability-search.service'
import { formatArs } from '@/lib/format'
import { formatsLabel } from '@/lib/formats-label'
import { buildFichaHref, buildReservarHref } from '@/lib/booking/reserve-url'
import FavoriteButton from '@/components/public/FavoriteButton'
import { cn } from '@/lib/utils'

/** La distancia como se lee en la tarjeta: "a 1,2 km". */
function distanceLabel(km: number): string {
  return `a ${km.toLocaleString('es-AR', { maximumFractionDigits: 1 })} km`
}

/**
 * Tarjeta de complejo de /explorar en vidrio pintado (portal de vidrio, F3: `.xcard` de
 * `buscador.html`). Patrón stretched-link: el link del nombre cubre la tarjeta con `::after`; el
 * favorito y los horarios van arriba con z-index para que el HTML sea válido.
 *
 * `today`: los horarios libres de hoy (`findTodayFreeSlotsByTenant`). `null` = hoy no le quedan;
 * sin el dato (la lectura falló) se ofrece abrir la ficha. Un complejo sin reserva online no
 * muestra horarios.
 */
export default function TenantCard({
  tenant,
  day,
  initialFavorited = false,
  today,
  photo = tenant.coverUrl,
  index = 0,
  variant = 'grid',
}: {
  tenant: PublicTenantCard
  day?: string
  initialFavorited?: boolean
  today?: TodayFreeSlots | null
  /** La portada o, sin portada, la primera foto de una cancha. */
  photo?: string | null
  /** El orden en la grilla, para la entrada escalonada (tope de 8). */
  index?: number
  variant?: 'grid' | 'compact'
}) {
  const fichaHref = buildFichaHref(tenant.slug, day ? { date: day } : {})
  const meta = [
    tenant.distanceKm != null ? distanceLabel(tenant.distanceKm) : null,
    formatsLabel(tenant.courtFormats),
  ]
    .filter(Boolean)
    .join(' · ')
  const price = tenant.fromPriceCents != null ? formatArs(tenant.fromPriceCents) : null
  const compact = variant === 'compact'

  return (
    <article
      className={cn(
        'ex-card glass-painted group relative flex min-w-0 overflow-hidden rounded-3xl text-portal-ink has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-portal-green',
        compact ? 'flex-row gap-3 p-2.5' : 'ex-grid-card flex-col',
      )}
      style={{ '--i': Math.min(index, 8) } as CSSProperties}
    >
      <div
        className={cn(
          'relative shrink-0 overflow-hidden bg-portal-inner',
          compact ? 'h-20 w-28 rounded-2xl' : 'aspect-3/2 w-full',
        )}
      >
        {/* La foto lleva su nombre de transición: F9 la conecta con la portada de la ficha. */}
        <ViewTransition name={`complejo-foto-${tenant.slug}`} share="complejo-foto" default="none">
          {photo ? (
            <Image
              src={photo}
              alt={`Cancha de ${tenant.name}`}
              fill
              sizes={
                compact
                  ? '112px'
                  : '(width >= 1200px) 300px, (width >= 768px) 33vw, (width >= 640px) 290px, 50vw'
              }
              className="ex-card__img object-cover"
            />
          ) : (
            <div
              aria-hidden
              className="ex-placeholder flex size-full items-center justify-center bg-linear-to-br from-portal-slot to-portal-inner text-3xl font-bold tracking-tight text-portal-slot-ink"
            >
              {tenant.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((word) => word[0])
                .join('')
                .toUpperCase()}
            </div>
          )}
        </ViewTransition>
        {!compact && tenant.distanceKm != null && (
          <span className="ex-distance">
            <MapPinIcon aria-hidden />
            {distanceLabel(tenant.distanceKm).slice(2)}
          </span>
        )}
        {!compact && (
          <FavoriteButton
            tenantId={tenant.id}
            initialFavorited={initialFavorited}
            className="ex-heart absolute top-2 right-2 z-20 md:size-11"
          />
        )}
      </div>

      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col gap-[3px]',
          compact ? 'justify-center pr-12' : 'px-3 pt-3 pb-3.5 md:px-3.5 md:pt-3.5 md:pb-4',
        )}
      >
        <h3 className="text-base leading-5 font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]">
          <Link
            transitionTypes={['nav-forward']}
            href={fichaHref}
            className="after:absolute after:inset-0 after:z-10 focus-visible:outline-hidden"
          >
            {tenant.name}
          </Link>
        </h3>
        {compact ? (
          <p className="truncate text-[13px] text-portal-soft">{meta}</p>
        ) : (
          tenant.courtFormats.length > 0 && (
            <p className="flex items-center gap-1 text-[13px] leading-[18px] text-portal-soft">
              <SoccerBallIcon size={16} className="shrink-0" aria-hidden />
              {formatsLabel(tenant.courtFormats)}
            </p>
          )
        )}
        {price && (
          <p className="text-[13px] text-portal-soft">
            Desde <b className="text-[15px] text-portal-ink">{price}</b>
          </p>
        )}
        {!compact && (
          <div className="ex-today">
            {!tenant.allowOnlineBooking || !today ? (
              <>
                <p className="text-[13px] text-portal-soft">
                  {!tenant.allowOnlineBooking
                    ? 'Sin reserva online'
                    : today === null
                      ? day
                        ? 'Sin turnos para ese día'
                        : 'Sin turnos hoy'
                      : 'No se cargaron los horarios'}
                </p>
                <Link
                  href={fichaHref}
                  className="relative z-20 flex min-h-11 items-center gap-1 text-[13px] font-semibold text-portal-green"
                >
                  {!tenant.allowOnlineBooking
                    ? 'Cómo reservar'
                    : today === null
                      ? 'Ver otros días'
                      : 'Ver la ficha'}
                  <CaretRightIcon aria-hidden />
                </Link>
              </>
            ) : (
              <>
                <p className="mb-2 flex items-center gap-1 text-[13px] font-semibold">
                  <ClockIcon size={15} className="text-portal-green" aria-hidden />{' '}
                  {day ? 'Horarios libres' : 'Libres hoy'}
                </p>

                <ul
                  aria-label={day ? 'Horarios libres' : 'Horarios libres de hoy'}
                  // Solo las píldoras quedan arriba del link de la tarjeta: el hueco a su lado
                  // sigue abriendo la ficha.
                  className="pointer-events-none relative z-20 mt-1 grid grid-cols-2 gap-1.5"
                >
                  {today.pills.map((s) => (
                    <li key={s.time} className="pointer-events-auto">
                      {s.formats ? (
                        <SlotChoice
                          slug={tenant.slug}
                          name={tenant.name}
                          formats={s.formats}
                          date={today.date}
                          time={s.time}
                        />
                      ) : (
                        <Link
                          transitionTypes={['nav-forward']}
                          href={buildReservarHref(tenant.slug, {
                            courtId: s.courtId,
                            date: today.date,
                            time: s.time,
                          })}
                          aria-label={`Reservar a las ${s.time}`}
                          className="ex-slot flex h-11 items-center justify-center rounded-full border border-portal-slot-line bg-portal-slot text-sm font-semibold text-portal-slot-ink tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-portal-green"
                        >
                          {s.time}
                        </Link>
                      )}
                    </li>
                  ))}
                  {today.more > 0 && (
                    <li className="pointer-events-auto">
                      <Link
                        transitionTypes={['nav-forward']}
                        href={fichaHref}
                        aria-label={`+${today.more} más · Ver horarios${day ? '' : ' de hoy'}`}
                        className="ex-slot flex h-11 items-center justify-center rounded-full border border-portal-inner-line text-sm font-semibold text-portal-soft tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-portal-green"
                      >
                        +{today.more} más
                      </Link>
                    </li>
                  )}
                </ul>
              </>
            )}
          </div>
        )}
      </div>

      {compact && (
        <FavoriteButton
          tenantId={tenant.id}
          initialFavorited={initialFavorited}
          className="absolute top-1/2 right-2 z-20 -translate-y-1/2 md:size-11"
        />
      )}
    </article>
  )
}
