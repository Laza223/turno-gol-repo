import { StepComplejo } from '@/app/onboarding/components/StepComplejo'
import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import { SUPER_ADMIN_SALES_PATHS } from '@/modules/sales/draft-steps'
import { DraftWizardFrame } from '@/app/_sales/draft-wizard-frame'
import { createDraftAction } from '../actions'

export const dynamic = 'force-dynamic'

/** Paso 1 de un complejo nuevo: nombre y dirección. Al guardar, nace el borrador. */
export default async function NewDraftPage() {
  await requireSystemAdmin()
  return (
    <DraftWizardFrame>
      <StepComplejo action={createDraftAction} backHref={SUPER_ADMIN_SALES_PATHS.base} hideLink />
    </DraftWizardFrame>
  )
}
