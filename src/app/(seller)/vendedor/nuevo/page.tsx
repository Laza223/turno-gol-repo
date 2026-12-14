import { StepComplejo } from '@/app/onboarding/components/StepComplejo'
import { requireSeller } from '@/modules/sellers/seller.guards'
import { SELLER_SALES_PATHS } from '@/modules/sales/draft-steps'
import { DraftWizardFrame } from '@/app/_sales/draft-wizard-frame'
import { createDraftAction } from '../actions'

export const dynamic = 'force-dynamic'

/** Paso 1 de un complejo nuevo: nombre y dirección. Al guardar, nace el borrador a su nombre. */
export default async function SellerNewDraftPage() {
  await requireSeller()
  return (
    <DraftWizardFrame>
      <StepComplejo action={createDraftAction} backHref={SELLER_SALES_PATHS.base} hideLink />
    </DraftWizardFrame>
  )
}
