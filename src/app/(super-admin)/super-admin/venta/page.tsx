import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import { SUPER_ADMIN_SALES_PATHS } from '@/modules/sales/draft-steps'
import { DraftListView } from '@/app/_sales/draft-list-view'

export const dynamic = 'force-dynamic'

/** Modo venta del super admin: todos los borradores, de TurnoGol y de los vendedores. */
export default async function SalesPage() {
  const auth = await requireSystemAdmin()
  return (
    <DraftListView
      actor={{ kind: 'system_admin', systemAdminId: auth.admin.id }}
      paths={SUPER_ADMIN_SALES_PATHS}
      title="Venta"
    />
  )
}
