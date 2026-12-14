import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import { SUPER_ADMIN_SALES_PATHS } from '@/modules/sales/draft-steps'
import { DraftStepView } from '@/app/_sales/draft-step-view'
import {
  saveDraftCourtsAction,
  saveDraftPricesAction,
  saveDraftProfileAction,
  saveDraftScheduleAction,
  updateDraftIdentityAction,
} from '../../actions'

export const dynamic = 'force-dynamic'

export default async function DraftStepPage(props: {
  params: Promise<{ id: string; paso: string }>
}) {
  const auth = await requireSystemAdmin()
  const { id, paso } = await props.params
  return (
    <DraftStepView
      id={id}
      paso={paso}
      actor={{ kind: 'system_admin', systemAdminId: auth.admin.id }}
      paths={SUPER_ADMIN_SALES_PATHS}
      actions={{
        identity: updateDraftIdentityAction.bind(null, id),
        courts: saveDraftCourtsAction.bind(null, id),
        schedule: saveDraftScheduleAction.bind(null, id),
        prices: saveDraftPricesAction.bind(null, id),
        profile: saveDraftProfileAction.bind(null, id),
      }}
    />
  )
}
