import { StepComplejo } from '@/app/onboarding/components/StepComplejo'
import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import { SALES_BASE_PATH } from '@/modules/sales/draft-steps'
import { DraftWizardFrame } from '../_components/draft-wizard-frame'
import { createDraftAction } from '../actions'

export const dynamic = 'force-dynamic'

/** Paso 1 de un complejo nuevo: nombre y dirección. Al guardar, nace el borrador. */
export default async function NewDraftPage() {
  await requireSystemAdmin()
  return (
    <DraftWizardFrame>
      <StepComplejo action={createDraftAction} backHref={SALES_BASE_PATH} hideLink />
    </DraftWizardFrame>
  )
}
