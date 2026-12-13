import { requireSeller, sellerSalesActor } from '@/modules/sellers/seller.guards'
import { SELLER_SALES_PATHS } from '@/modules/sales/draft-steps'
import { DraftDetailView } from '@/app/_sales/draft-detail-view'
import { discardDraftAction, issueHandoffAction, revokeHandoffAction } from '../actions'

export const dynamic = 'force-dynamic'

/** Ficha de un borrador del vendedor. El de otro vendedor da 404. */
export default async function SellerDraftPage(props: { params: Promise<{ id: string }> }) {
  const auth = await requireSeller()
  const { id } = await props.params
  return (
    <DraftDetailView
      id={id}
      actor={sellerSalesActor(auth)}
      paths={SELLER_SALES_PATHS}
      backLabel="Mis complejos"
      actions={{
        issue: issueHandoffAction.bind(null, id),
        revoke: revokeHandoffAction.bind(null, id),
        discard: discardDraftAction.bind(null, id),
      }}
    />
  )
}
