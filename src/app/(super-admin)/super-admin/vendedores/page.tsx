import { IdentificationBadgeIcon } from '@phosphor-icons/react/ssr'
import { PageHeader } from '@/components/admin/PageHeader'
import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import { appLink } from '@/modules/notifications/templates/app-link'
import { isSellersEnabled } from '@/modules/sellers/seller.flags'
import { listSellers } from '@/modules/sellers/seller.service'
import { createSellerAction, setSellerActiveAction } from './actions'
import { CreateSellerForm } from './_components/create-seller-form'
import { SellerStatusButton } from './_components/seller-status-button'

export const dynamic = 'force-dynamic'

/**
 * Vendedores de TurnoGol (docs/decisions/2026-11-30-vendedores.md): quiénes son,
 * cuántos complejos tienen sin entregar y cuántos entregaron. Alta y baja acá.
 */
export default async function SellersPage() {
  await requireSystemAdmin()
  const enabled = await isSellersEnabled()

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        variant="plain"
        title="Vendedores"
        subtitle="Arman complejos en la visita y se los entregan al dueño. Ven solo los suyos."
        icon={
          <IdentificationBadgeIcon
            className="h-6 w-6 text-emerald-700 dark:text-emerald-400"
            aria-hidden="true"
          />
        }
      />
      {enabled ? (
        <SellersBody />
      ) : (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          Los vendedores están apagados. Cuando se prendan, acá los das de alta.
        </p>
      )}
    </div>
  )
}

async function SellersBody() {
  const sellers = await listSellers()
  return (
    <>
      <CreateSellerForm action={createSellerAction} loginUrl={appLink('/login')} />
      {sellers.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay vendedores.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {sellers.map((s) => {
            const name = `${s.firstName} ${s.lastName}`.trim()
            const active = s.status === 'active'
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground">
                    {name}
                    {!active && (
                      <span className="ml-2 text-sm text-muted-foreground">(desactivado)</span>
                    )}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {s.email} · {s.openDrafts} sin entregar · {s.handedOff} entregados
                  </p>
                </div>
                <SellerStatusButton
                  name={name}
                  active={active}
                  action={setSellerActiveAction.bind(null, s.id, !active)}
                />
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
