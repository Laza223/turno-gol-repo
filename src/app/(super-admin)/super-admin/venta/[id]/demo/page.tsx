import type { Metadata } from 'next'
import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import { SUPER_ADMIN_SALES_PATHS } from '@/modules/sales/draft-steps'
import { DraftDemoView } from '@/app/_sales/draft-demo-view'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Demo', robots: { index: false, follow: false } }

export default async function DraftDemoPage(props: { params: Promise<{ id: string }> }) {
  const auth = await requireSystemAdmin()
  const { id } = await props.params
  return (
    <DraftDemoView
      id={id}
      actor={{ kind: 'system_admin', systemAdminId: auth.admin.id }}
      paths={SUPER_ADMIN_SALES_PATHS}
    />
  )
}
