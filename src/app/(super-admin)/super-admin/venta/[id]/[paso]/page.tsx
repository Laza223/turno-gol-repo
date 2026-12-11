import { notFound, redirect } from 'next/navigation'
import { StepCanchas } from '@/app/onboarding/components/StepCanchas'
import { StepComplejo } from '@/app/onboarding/components/StepComplejo'
import { StepHorarios } from '@/app/onboarding/components/StepHorarios'
import { StepPrecios } from '@/app/onboarding/components/StepPrecios'
import { StepTuComplejo } from '@/app/onboarding/components/StepTuComplejo'
import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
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
import { draftPath, draftStepPath } from '@/modules/sales/draft-steps'
import type { CourtRow } from '@/modules/courts/court.types'
import type { TenantRow, TenantSettings } from '@/modules/tenants/tenant.types'
import { withTenantContext } from '@/shared/db/client'
import { DraftWizardFrame } from '../../_components/draft-wizard-frame'
import {
  saveDraftCourtsAction,
  saveDraftPricesAction,
  saveDraftProfileAction,
  saveDraftScheduleAction,
  updateDraftIdentityAction,
} from '../../actions'

export const dynamic = 'force-dynamic'

/**
 * Un paso de la carga del borrador. Misma regla que `/onboarding/[paso]`: atrás
 * siempre se puede, adelante solo hasta el primer paso que falta.
 */
export default async function DraftStepPage(props: {
  params: Promise<{ id: string; paso: string }>
}) {
  await requireSystemAdmin()
  const { id, paso } = await props.params

  const step = stepFromSlug(paso)
  if (step === null) notFound()
  const tenant = await getDraftTenant(id)
  if (!tenant) notFound()

  const settings = tenant.settings as TenantSettings
  const maxStep = resolveWizardStep(settings)
  if (step > maxStep) redirect(draftStepPath(id, maxStep))

  const existingCourts =
    step === 2 || step === 4 ? await withTenantContext(id, (tx) => listCourts(id, tx)) : []
  const counts = readDraftCounts(settings, existingCourts)
  const formatsToPrice = WIZARD_FORMATS.map((format) => ({
    format,
    count: counts[String(format)] ?? 0,
  })).filter((f) => f.count > 0)
  if (step === 4 && formatsToPrice.length === 0) redirect(draftStepPath(id, 2))

  return (
    <DraftWizardFrame>
      <DraftStep
        id={id}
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
  step,
  tenant,
  settings,
  counts,
  formatsToPrice,
  existingCourts,
}: {
  id: string
  step: number
  tenant: TenantRow
  settings: TenantSettings
  counts: ReturnType<typeof readDraftCounts>
  formatsToPrice: Array<{ format: number; count: number }>
  existingCourts: CourtRow[]
}) {
  const back = (n: number) => (n === 0 ? draftPath(id) : draftStepPath(id, n))
  switch (step) {
    case 1:
      return (
        <StepComplejo
          action={updateDraftIdentityAction.bind(null, id)}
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
      return (
        <StepCanchas
          initialCounts={counts}
          action={saveDraftCourtsAction.bind(null, id)}
          backHref={back(1)}
        />
      )
    case 3: {
      const hours = wizardHoursFrom(tenant.openingHours)
      return (
        <StepHorarios
          initialOpenHour={hours.openHour}
          initialCloseHour={hours.closeHour}
          action={saveDraftScheduleAction.bind(null, id)}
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
          action={saveDraftPricesAction.bind(null, id)}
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
          action={saveDraftProfileAction.bind(null, id)}
          backHref={back(4)}
        />
      )
  }
}
