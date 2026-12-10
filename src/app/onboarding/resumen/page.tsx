import Link from 'next/link'
import { redirect } from 'next/navigation'
import { SubmitButton } from '@/components/ui/submit-button'
import { centsToInputDisplay } from '@/lib/money'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { getStaffTenant } from '@/modules/tenants/tenant.service'
import { listCourts } from '@/modules/courts/court.service'
import {
  isWizardComplete,
  readDraftCounts,
  resolveWizardStep,
  wizardHoursFrom,
} from '@/modules/onboarding/onboarding.service'
import { WIZARD_FORMATS } from '@/modules/onboarding/onboarding.schema'
import { hh, INTAKE_LABEL, realPrice } from '@/modules/onboarding/onboarding-summary'
import { CHANGE_LATER_NOTE, stepPath } from '@/modules/onboarding/onboarding.steps'
import { withTenantContext } from '@/shared/db/client'
import type { TenantSettings } from '@/modules/tenants/tenant.types'
import { finishOnboardingAction } from '../actions'
import { ACTION_BAR_CLASS } from '../components/action-bar'
import { WizardShell } from '../components/WizardShell'
import { SIGNUP_TITLE_CLASS } from '../components/signup-style'

/** Un renglón del resumen: qué es, cómo quedó y "Cambiar" a la derecha, donde lo encuentra el pulgar. */
function Row({
  title,
  children,
  href,
  changeName,
}: {
  title: string
  children: React.ReactNode
  href: string
  /** Nombre completo para lectores de pantalla ("Cambiar canchas"): hay cinco "Cambiar". */
  changeName: string
}) {
  return (
    <section className="flex items-start justify-between gap-3 border-b border-white/9 py-3.5">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
        <div className="mt-1 text-base leading-snug text-foreground">{children}</div>
      </div>
      <Link
        href={href}
        aria-label={changeName}
        className="-mr-3 -mt-1.5 inline-flex h-11 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-foreground underline underline-offset-[3px] hover:bg-white/6 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-400"
      >
        Cambiar
      </Link>
    </section>
  )
}

const listFormat = new Intl.ListFormat('es', { type: 'conjunction' })

/**
 * "¿Está todo bien?": resumen en renglones, cada uno con "Cambiar" hacia su paso.
 * Solo se llega con los 5 pasos hechos; "Terminar" cierra el wizard y lleva a
 * `/onboarding/listo`.
 */
export default async function OnboardingSummaryPage() {
  const user = await extractAuthUser()
  if (!user || user.type !== 'staff' || !user.staffUserId) redirect('/login')

  const tenant = await getStaffTenant(user.staffUserId, user.tenantId)
  if (!tenant) redirect('/onboarding')

  const settings = tenant.settings as TenantSettings
  if (settings.onboarding_completed) redirect('/dashboard')
  if (!isWizardComplete(settings)) redirect(stepPath(resolveWizardStep(settings)))

  // Las canchas REALES y su precio, no el borrador: es lo que va a quedar abierto.
  const courts = (await withTenantContext(tenant.id, (tx) => listCourts(tenant.id, tx))).filter(
    (c) => c.status === 'online',
  )
  const counts = readDraftCounts({ ...settings, onboarding_draft_courts: undefined }, courts)
  const hours = wizardHoursFrom(tenant.openingHours)
  const formats = WIZARD_FORMATS.filter((f) => (counts[String(f)] ?? 0) > 0)

  return (
    <WizardShell>
      <h2 tabIndex={-1} className={SIGNUP_TITLE_CLASS}>
        ¿Está todo bien?
      </h2>
      <p className="mt-1.5 text-base text-muted-foreground">Revisalo. {CHANGE_LATER_NOTE}</p>

      <form action={finishOnboardingAction} className="pb-24 md:pb-0">
        <div className="mt-5 border-t border-white/9">
          <Row title="Tu complejo" href={stepPath(1)} changeName="Cambiar tu complejo">
            <p className="font-medium">{tenant.name}</p>
            <p className="text-muted-foreground">
              {tenant.address}, {tenant.city}, {tenant.province}
            </p>
            {/* El link es lo único que no se cambia: acá se ve antes de abrir. Se corta en los guiones. */}
            <p className="mt-1 wrap-anywhere text-muted-foreground">
              turnogol.app/<span className="font-semibold text-foreground">{tenant.slug}</span>
            </p>
          </Row>

          <Row title="Canchas" href={stepPath(2)} changeName="Cambiar canchas">
            <p>{listFormat.format(formats.map((f) => `${counts[String(f)]} de Fútbol ${f}`))}</p>
          </Row>

          <Row title="Horario" href={stepPath(3)} changeName="Cambiar horario">
            <p>
              Todos los días de {hh(hours.openHour)} a {hh(hours.closeHour)}
            </p>
          </Row>

          <Row title="Precio del turno" href={stepPath(4)} changeName="Cambiar precios">
            {formats.map((f) => {
              const price = realPrice(courts, f)
              if (!price) return null
              return (
                <div key={f}>
                  <p>
                    Fútbol {f} · ${centsToInputDisplay(price.day)}
                  </p>
                  {price.night && (
                    <p className="text-muted-foreground">
                      Desde las {price.night.from}, ${centsToInputDisplay(price.night.price)}
                    </p>
                  )}
                </div>
              )
            })}
          </Row>

          <Row title="Cómo trabajás" href={stepPath(5)} changeName="Cambiar cómo trabajás">
            {settings.booking_intake && <p>{INTAKE_LABEL[settings.booking_intake]}</p>}
            <p className="text-muted-foreground">
              {settings.has_fixed_teams ? 'Con equipos fijos' : 'Sin equipos fijos'}
              {', '}
              {settings.canteen_enabled === false ? 'sin buffet o kiosco' : 'con buffet o kiosco'}
            </p>
          </Row>
        </div>

        <div data-hide-while-typing="" className={ACTION_BAR_CLASS}>
          <SubmitButton className="flex-1" pendingLabel="Abriendo tu complejo…">
            Abrir mi complejo
          </SubmitButton>
        </div>
      </form>
    </WizardShell>
  )
}
