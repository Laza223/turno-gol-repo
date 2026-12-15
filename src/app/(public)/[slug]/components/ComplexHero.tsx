import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { ViewTransition } from 'react'
import Image from 'next/image'
import ShareButton from '@/components/public/ShareButton'
import Link from 'next/link'
import { CaretLeftIcon, CaretRightIcon, MapPinIcon, PhoneIcon } from '@phosphor-icons/react/ssr'
import { buildDirectionsHref } from '@/lib/booking/directions'
import { formatsLabel } from '@/lib/formats-label'
import FavoriteButton from '@/components/public/FavoriteButton'
import RatingStars from '@/components/public/RatingStars'
import { buttonVariants } from '@/components/ui/button'
import ContactLink from './ContactLink'
import { resolveTenantContact } from '@/lib/tenant-contact'
import { cn } from '@/lib/utils'
import type { PublicTenant } from '@/modules/tenants/public.service'
import OpenStatus from './OpenStatus'
import './ficha-rest.css'
import './profile-mobile.css'

/** WhatsApp o "Llamar": solo ícono, círculo de 44 px del vidrio, con el ícono verde. */
const CONTACT = cn(buttonVariants({ variant: 'pill-link', size: 'pill-icon' }), 'shrink-0')

/**
 * Guardar: el mismo círculo. El botón es compartido con otras pantallas, que no cambian: esto solo
 * le pisa tamaño, forma y color por `className`. El rojo de "guardado" (que el botón arma por tema)
 * NO se pisa: el neutro vale solo mientras no está guardado (`aria-[pressed=false]`).
 */
const FAVORITE =
  'size-11 shrink-0 justify-center rounded-full px-0 shadow-none backdrop-blur-none transition-colors hover:translate-y-0 hover:shadow-none active:scale-95 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-portal-green md:size-11 aria-[pressed=false]:border-portal-inner-line aria-[pressed=false]:bg-portal-inner aria-[pressed=false]:text-portal-ink'

/** El renglón de la dirección: con a dónde ir, todo el renglón es el "Cómo llegar". */
const PLACE =
  'flex min-h-12 items-center gap-2.5 rounded-[18px] border border-portal-inner-line bg-portal-inner px-3.5 py-2 text-[15px] leading-5'
const PLACE_LINK =
  'transition-[background-color,scale] hover:bg-portal-bar-on active:scale-[.98] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-portal-green'

/**
 * Cabecera de la ficha: la portada de fondo (decorativa, velada para que el texto llegue a AA) y la
 * tarjeta de vidrio con el nombre, qué canchas tiene, dónde está (tocarlo abre el "Cómo llegar"),
 * si está abierto y, al lado, escribir y guardar.
 * Server Component (ISR): todo sale de la fila del complejo salvo `OpenStatus`, que depende del
 * reloj del visitante. Sin portada no hay foto, solo el resplandor de `ProfileLayout`; un dato sin
 * valor no se pinta. La portada es el LCP: `priority` y nunca arranca escondida.
 */
export default function ComplexHero({
  tenant,
  courtCount,
  formats,
  avgRating,
  reviewCount,
  trackContact,
  canSave = true,
}: {
  tenant: PublicTenant
  courtCount: number
  formats: number[]
  avgRating: number
  reviewCount: number
  /** Solo en `trial_expired`: avisa el clic de contacto (la Server Action ya viene con el slug). */
  trackContact?: (channel: 'whatsapp' | 'phone') => Promise<void>
  /** `false`: sin favorito (la demo en memoria, donde no se guarda nada). */
  canSave?: boolean
}) {
  const { whatsappUrl, telHref } = resolveTenantContact(
    { whatsapp: tenant.whatsapp, phone: tenant.phone },
    `Hola! Quería consultar disponibilidad de canchas en ${tenant.name}.`,
  )
  const directionsHref = buildDirectionsHref(tenant)
  // Dato, no botón: una línea apagada ("5 canchas · Fútbol 5 y 7"). Sin dato no se pinta.
  const facts = [
    courtCount > 0 ? `${courtCount} ${courtCount === 1 ? 'cancha' : 'canchas'}` : null,
    formatsLabel(formats),
  ]
    .filter((fact): fact is string => fact !== null)
    .join(' · ')
  const street = tenant.address.trim()
  const place = (
    <>
      <MapPinIcon className="size-5 shrink-0 text-portal-green" aria-hidden />
      {/* La calle va entera (el número es lo que importa) y usa todo el ancho; abajo la localidad,
          también entera, al lado de "Cómo llegar". Solo un texto absurdo se corta, al cuarto renglón. */}
      <span className="profile-address">{[street, tenant.city].filter(Boolean).join(', ')}</span>
      <span className="profile-directions grid min-w-0 flex-1 grid-cols-1">
        <span className="line-clamp-3 [overflow-wrap:anywhere]">{street || tenant.city}</span>
        <span className="flex items-center gap-2.5">
          <span className="line-clamp-3 min-w-0 flex-1 text-[13px] leading-4 text-portal-soft [overflow-wrap:anywhere]">
            {street ? tenant.city : null}
          </span>
          {directionsHref && (
            <span className="flex shrink-0 items-center gap-1 font-semibold text-portal-slot-ink">
              Cómo llegar
              <CaretRightIcon className="size-3.5" aria-hidden />
            </span>
          )}
        </span>
      </span>
    </>
  )

  const status = (
    <div className="profile-status mr-auto flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-0.5">
      <OpenStatus
        schedule={{
          openingHours: tenant.openingHours,
          closedDates: tenant.closedDates,
          closesNextDay: tenant.closesNextDay,
        }}
      />
      {reviewCount > 0 && (
        <RatingStars
          rating={avgRating}
          count={reviewCount}
          className="text-[15px] font-semibold text-portal-ink"
        />
      )}
    </div>
  )
  return (
    <>
      {/* La foto de la tarjeta de /explorar viaja hasta acá (mismo nombre que en `TenantCard`). La
          tarjeta muestra la portada cuando hay: sin portada no hay par y la pantalla solo se funde. */}
      {tenant.coverUrl && (
        <ViewTransition name={`complejo-foto-${tenant.slug}`} share="complejo-foto" default="none">
          <div className="fr-bg" aria-hidden>
            <Image src={tenant.coverUrl} alt="" fill priority sizes="100vw" />
          </div>
        </ViewTransition>
      )}

      <header className="fr-head glass grid grid-cols-1 gap-3 rounded-[28px] bg-[linear-gradient(180deg,var(--portal-win-a),var(--portal-win-b))] p-4 text-portal-ink md:p-5">
        <Link href="/explorar" className="profile-back" aria-label="Volver a Explorar">
          <CaretLeftIcon aria-hidden />
        </Link>
        <div className="profile-identity px-1 pt-1">
          <span className="profile-crest">
            {tenant.logoUrl || tenant.coverUrl ? (
              <Image
                src={(tenant.logoUrl || tenant.coverUrl)!}
                alt=""
                width={62}
                height={62}
                className={tenant.logoUrl ? 'object-contain' : 'object-cover'}
              />
            ) : (
              tenant.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0])
                .join('')
                .toUpperCase()
            )}
          </span>

          {/* Pasados ~28 caracteres el nombre baja a 24 px; lo que no entra en 2 líneas se corta. */}
          <h1
            className={cn(
              'font-display line-clamp-2 font-bold tracking-[-0.035em] text-balance [font-stretch:104%] [overflow-wrap:anywhere]',
              tenant.name.length > 28
                ? 'text-2xl leading-8'
                : 'text-[length:clamp(28px,7.7vw,40px)] leading-[1.08]',
            )}
          >
            {tenant.name}
          </h1>
          {facts && (
            <p className="profile-facts mt-1.5 truncate text-[15px] leading-5 text-portal-muted">
              {facts}
            </p>
          )}
        </div>

        {directionsHref ? (
          <a
            href={directionsHref}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(PLACE, PLACE_LINK, 'profile-place')}
          >
            {place}
          </a>
        ) : (
          <div className={cn(PLACE, 'profile-place')}>{place}</div>
        )}

        <div className="profile-contact flex items-center gap-2 pl-1">
          {status}
          {whatsappUrl ? (
            <ContactLink
              href={whatsappUrl}
              channel="whatsapp"
              onTrack={trackContact}
              label="WhatsApp"
              className={CONTACT}
            >
              <WhatsappIcon aria-hidden />
              <span className="profile-label">WhatsApp</span>
            </ContactLink>
          ) : (
            telHref && (
              <ContactLink
                href={telHref}
                channel="phone"
                onTrack={trackContact}
                label="Llamar"
                className={CONTACT}
              >
                <PhoneIcon aria-hidden />
                <span className="profile-label">Llamar</span>
              </ContactLink>
            )
          )}
          {canSave && (
            <div className="profile-social contents">
              <div className="profile-share">
                <ShareButton
                  message={`Reservá tu cancha en ${tenant.name}`}
                  iconOnly
                  className="size-11 rounded-full p-0"
                />
              </div>
              <FavoriteButton tenantId={tenant.id} className={FAVORITE} />
            </div>
          )}
        </div>
      </header>
    </>
  )
}
