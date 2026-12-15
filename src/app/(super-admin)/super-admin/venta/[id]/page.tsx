import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import { SUPER_ADMIN_SALES_PATHS } from '@/modules/sales/draft-steps'
import { DraftDetailView } from '@/app/_sales/draft-detail-view'
import { discardDraftAction, issueHandoffAction, revokeHandoffAction } from '../actions'

export const dynamic = 'force-dynamic'

export default async function DraftPage(props: { params: Promise<{ id: string }> }) {
  const auth = await requireSystemAdmin()
  const { id } = await props.params
  return (
    <DraftDetailView
      id={id}
      actor={{ kind: 'system_admin', systemAdminId: auth.admin.id }}
      paths={SUPER_ADMIN_SALES_PATHS}
      backLabel="Venta"
      actions={{
        issue: issueHandoffAction.bind(null, id),
        revoke: revokeHandoffAction.bind(null, id),
        discard: discardDraftAction.bind(null, id),
      }}
    />
  )
}
