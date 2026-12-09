import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import { listCourts } from '@/modules/courts/court.service'
import { getDraftTenant } from '@/modules/sales/draft.service'
import { SALES_BASE_PATH } from '@/modules/sales/draft-steps'
import { demoConfigFromDraft } from '@/modules/sales-demo/demo-config'
import { withTenantContext } from '@/shared/db/client'
import { DemoLoader } from '../../_demo/DemoLoader'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Demo', robots: { index: false, follow: false } }

/**
 * La demo de venta del borrador (plan del modo venta, bloque 2). Es la ÚNICA
 * lectura: la configuración del complejo, una vez. De acá en adelante todo pasa
 * en memoria del navegador y nada se escribe (`_demo/`, regla de lint
 * `turnogol/demo-de-venta-*` y la guardia del navegador).
 */
export default async function DraftDemoPage(props: { params: Promise<{ id: string }> }) {
  await requireSystemAdmin()
  const { id } = await props.params
  const tenant = await getDraftTenant(id)
  if (!tenant) notFound()
  const courts = await withTenantContext(id, (tx) => listCourts(id, tx))
  return (
    <DemoLoader
      config={demoConfigFromDraft(tenant, courts)}
      exitHref={`${SALES_BASE_PATH}/${id}`}
    />
  )
}
