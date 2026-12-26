import { notFound, redirect } from 'next/navigation'
import { StepCanchas } from '@/app/onboarding/components/StepCanchas'
import { StepComplejo } from '@/app/onboarding/components/StepComplejo'
import { StepHorarios } from '@/app/onboarding/components/StepHorarios'
import { StepPrecios } from '@/app/onboarding/components/StepPrecios'
import { StepTuComplejo } from '@/app/onboarding/components/StepTuComplejo'
import { listCourts } from '@/modules/courts/court.service'
import {
  readDraftCounts,
  readDraftPrices,
  resolveWizardStep,
  wizardHoursFrom,
} from '@/modules/onboarding/onboarding.service'
import { WIZARD_FORMATS } from '@/modules/onboarding/onboarding.schema'
import { stepFromSlug } from '@/modules/onboarding/onboarding.steps'
import { getDraftTenant } from '@/modules/sales/draft.service'
import type { SalesPaths } from '@/modules/sales/draft-steps'
import type { SalesActor } from '@/modules/sales/sales-actor'
import type { WizardActionResult } from '@/modules/onboarding/onboarding.types'
import type { CourtRow } from '@/modules/courts/court.types'
import type { TenantRow, TenantSettings } from '@/modules/tenants/tenant.types'
import { withTenantContext } from '@/shared/db/client'
import { DraftWizardFrame } from './draft-wizard-frame'

/** Las acciones de cada paso, ya atadas al borrador. */
export type DraftStepActions = {
  identity: (prev: WizardActionResult, formData: FormData) => Promise<WizardActionResult>
  courts: (input: unknown) => Promise<WizardActionResult>
  schedule: (input: unknown) => Promise<WizardActionResult>
  prices: (input: unknown) => Promise<WizardActionResult>
  profile: (input: unknown) => Promise<WizardActionResult>
}

/**
 * Un paso de la carga del borrador. Misma regla que `/onboarding/[paso]`: atrás
 * siempre se puede, adelante solo hasta el primer paso que falta.
 */
export async function DraftStepView({
  id,
  paso,
  actor,
  paths,
  actions,
}: {
  id: string
  paso: string
  actor: SalesActor
  paths: SalesPaths
  actions: DraftStepActions
}) {
  const step = stepFromSlug(paso)
  if (step === null) notFound()
  const tenant = await getDraftTenant(id, actor)
  if (!tenant) notFound()

  const settings = tenant.settings as TenantSettings
  const maxStep = resolveWizardStep(settings)
  if (step > maxStep) redirect(paths.step(id, maxStep))

  const existingCourts =
    step === 2 || step === 4 ? await withTenantContext(id, (tx) => listCourts(id, tx)) : []
  const counts = readDraftCounts(settings, existingCourts)
  const formatsToPrice = WIZARD_FORMATS.map((format) => ({
    format,
    count: counts[String(format)] ?? 0,
  })).filter((f) => f.count > 0)
  if (step === 4 && formatsToPrice.length === 0) redirect(paths.step(id, 2))

  return (
    <DraftWizardFrame>
      <DraftStep
        id={id}
        paths={paths}
        actions={actions}
        step={step}
        tenant={tenant}
        settings={settings}
        counts={counts}
        formatsToPrice={formatsToPrice}
        existingCourts={existingCourts}
      />
    </DraftWizardFrame>
  )
}

/** El formulario de cada paso: los mismos del alta, con las acciones del borrador. */
function DraftStep({
  id,
  paths,
  actions,
  step,
  tenant,
  settings,
  counts,
  formatsToPrice,
  existingCourts,
}: {
  id: string
  paths: SalesPaths
  actions: DraftStepActions
  step: number
  tenant: TenantRow
  settings: TenantSettings
  counts: ReturnType<typeof readDraftCounts>
  formatsToPrice: Array<{ format: number; count: number }>
  existingCourts: CourtRow[]
}) {
  const back = (n: number) => (n === 0 ? paths.draft(id) : paths.step(id, n))
  switch (step) {
    case 1:
      return (
        <StepComplejo
          action={actions.identity}
          backHref={back(0)}
          hideLink
          defaultValues={{
            name: tenant.name,
            address: tenant.address,
            city: tenant.city,
            province: tenant.province,
            slug: tenant.slug,
            latitude: tenant.latitude,
            longitude: tenant.longitude,
            locationIsApproximate: tenant.locationIsApproximate,
          }}
        />
      )
    case 2:
      return <StepCanchas initialCounts={counts} action={actions.courts} backHref={back(1)} />
    case 3: {
      const hours = settings.onboarding_draft_hours ?? wizardHoursFrom(tenant.openingHours)
      return (
        <StepHorarios
          initialOpenHour={hours.openHour}
          initialCloseHour={hours.closeHour}
          action={actions.schedule}
          backHref={back(2)}
        />
      )
    }
    case 4:
      return (
        <StepPrecios
          formats={formatsToPrice}
          initialPrices={readDraftPrices(settings, existingCourts)}
          initialCutHour={settings.onboarding_draft_cut_hour}
          action={actions.prices}
          backHref={back(3)}
        />
      )
    default:
      return (
        <StepTuComplejo
          initial={{
            bookingIntake: settings.booking_intake,
            hasFixedTeams: settings.has_fixed_teams,
            canteenEnabled: settings.canteen_enabled,
          }}
          action={actions.profile}
          backHref={back(4)}
        />
      )
  }
}
