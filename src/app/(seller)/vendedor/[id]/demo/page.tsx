import type { Metadata } from 'next'
import { requireSeller, sellerSalesActor } from '@/modules/sellers/seller.guards'
import { SELLER_SALES_PATHS } from '@/modules/sales/draft-steps'
import { DraftDemoView } from '@/app/_sales/draft-demo-view'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Demo', robots: { index: false, follow: false } }

export default async function SellerDraftDemoPage(props: { params: Promise<{ id: string }> }) {
  const auth = await requireSeller()
  const { id } = await props.params
  return <DraftDemoView id={id} actor={sellerSalesActor(auth)} paths={SELLER_SALES_PATHS} />
}
