import { notFound } from 'next/navigation'
import { listCourts } from '@/modules/courts/court.service'
import { getDraftTenant } from '@/modules/sales/draft.service'
import type { SalesPaths } from '@/modules/sales/draft-steps'
import type { SalesActor } from '@/modules/sales/sales-actor'
import { demoConfigFromDraft } from '@/modules/sales-demo/demo-config'
import { withTenantContext } from '@/shared/db/client'
import { DemoLoader } from '@/app/(super-admin)/super-admin/venta/_demo/DemoLoader'

/**
 * La demo de venta del borrador (plan del modo venta, bloque 2). Es la ÚNICA
 * lectura: la configuración del complejo, una vez. De acá en adelante todo pasa
 * en memoria del navegador y nada se escribe (`_demo/`, regla de lint
 * `turnogol/demo-de-venta-*` y la guardia del navegador).
 */
export async function DraftDemoView({
  id,
  actor,
  paths,
}: {
  id: string
  actor: SalesActor
  paths: SalesPaths
}) {
  const tenant = await getDraftTenant(id, actor)
  if (!tenant) notFound()
  const courts = await withTenantContext(id, (tx) => listCourts(id, tx))
  return <DemoLoader config={demoConfigFromDraft(tenant, courts)} exitHref={paths.draft(id)} />
}
