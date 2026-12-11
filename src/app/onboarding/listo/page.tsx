import { redirect } from 'next/navigation'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { getStaffTenant } from '@/modules/tenants/tenant.service'
import type { TenantSettings } from '@/modules/tenants/tenant.types'
import { listCourts } from '@/modules/courts/court.service'
import { readDraftCounts, wizardHoursFrom } from '@/modules/onboarding/onboarding.service'
import { WIZARD_FORMATS } from '@/modules/onboarding/onboarding.schema'
import { realPrice } from '@/modules/onboarding/onboarding-summary'
import { withTenantContext } from '@/shared/db/client'
import { markPublicLinkSharedAction } from '@/app/(admin)/dashboard/actions'
import { ComplexBuildCard } from '../components/ComplexBuildCard'
import { SIGNUP_ACCENT_CLASS, SIGNUP_TITLE_CLASS } from '../components/signup-style'
import { PublicLinkRow, ShareActions } from './ShareActions'
import { ListoReveal, ListoRevealItem } from './ListoReveal'

/**
 * Cierre peak-end del wizard (pages/onboarding.md §6.4): el complejo quedó
 * online y la acción que dispara el Aha Moment (compartir el link) está acá,
 * no enterrada en un dashboard mudo. Lo que se festeja es la ficha completa, la
 * misma que se fue armando en el alta, con el link adentro (decisión 2026-12-09,
 * .impeccable/mocks/2026-12-09-alta). La primera reserva y la seña pasaron a la
 * checklist del panel, que toma la posta.
 */
export default async function OnboardingListoPage() {
  const user = await extractAuthUser()
  if (!user || user.type !== 'staff' || !user.staffUserId) redirect('/login')

  const tenant = await getStaffTenant(user.staffUserId, user.tenantId)
  if (!tenant) redirect('/onboarding')
  const settings = tenant.settings as TenantSettings
  if (!settings.onboarding_completed) redirect('/onboarding')

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? null

  // La ficha con lo que quedó abierto de verdad: canchas, horario y el turno más barato.
  const courts = (await withTenantContext(tenant.id, (tx) => listCourts(tenant.id, tx))).filter(
    (c) => c.status === 'online',
  )
  const counts = readDraftCounts({ ...settings, onboarding_draft_courts: undefined }, courts)
  const prices = WIZARD_FORMATS.flatMap((f) => {
    const price = realPrice(courts, f)
    if (!price) return []
    return price.night ? [price.day, price.night.price] : [price.day]
  })

  return (
    // Sin la tarjeta de vidrio: acá la tarjeta es la ficha.
    <div className="flex justify-center px-4 py-6 md:py-10">
      <div className="w-full min-w-0 max-w-lg">
        <ListoReveal>
          <div className="text-center">
            <ListoRevealItem>
              <h2 tabIndex={-1} className={SIGNUP_TITLE_CLASS}>
                ¡Tu complejo está <span className={SIGNUP_ACCENT_CLASS}>online</span>!
              </h2>
              <p className="mt-2 text-base text-muted-foreground">
                Ya puede recibir reservas. Mandale el link a tus jugadores.
              </p>
            </ListoRevealItem>

            <ListoRevealItem>
              <p className="mt-6 mb-2.5 text-left text-sm text-muted-foreground">
                Así te ven tus jugadores
              </p>
              <ComplexBuildCard
                name={tenant.name}
                place={`${tenant.address}, ${tenant.city}`}
                courts={counts}
                hours={wizardHoursFrom(tenant.openingHours)}
                fromPrice={prices.length > 0 ? Math.min(...prices) : undefined}
                severalPrices={new Set(prices).size > 1}
                footer={<PublicLinkRow appUrl={appUrl} slug={tenant.slug} />}
              />
            </ListoRevealItem>

            <ListoRevealItem>
              <ShareActions
                appUrl={appUrl}
                slug={tenant.slug}
                tenantName={tenant.name}
                action={markPublicLinkSharedAction}
              />
              <Link
                href="/dashboard"
                className={cn(
                  buttonVariants({ variant: 'ghost' }),
                  'mt-3 h-12 w-full text-base md:h-12',
                )}
              >
                Ir a mi panel
              </Link>
            </ListoRevealItem>
          </div>
        </ListoReveal>
      </div>
    </div>
  )
}
