import { requireSeller, sellerSalesActor } from '@/modules/sellers/seller.guards'
import { SELLER_SALES_PATHS } from '@/modules/sales/draft-steps'
import { DraftListView } from '@/app/_sales/draft-list-view'

export const dynamic = 'force-dynamic'

/** Panel del vendedor: sus complejos sin entregar. Solo los suyos. */
export default async function SellerHomePage() {
  const auth = await requireSeller()
  return (
    <DraftListView
      actor={sellerSalesActor(auth)}
      paths={SELLER_SALES_PATHS}
      title="Tus complejos"
    />
  )
}
