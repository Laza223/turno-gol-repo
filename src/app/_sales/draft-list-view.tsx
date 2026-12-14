import Link from 'next/link'
import { CaretRightIcon, PlusIcon, StorefrontIcon } from '@phosphor-icons/react/ssr'
import { PageHeader } from '@/components/admin/PageHeader'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { listDraftTenants } from '@/modules/sales/draft.service'
import type { SalesPaths } from '@/modules/sales/draft-steps'
import type { SalesActor } from '@/modules/sales/sales-actor'
import { formatDateWithYear } from '@/app/(super-admin)/super-admin/_components/sa-format'

/**
 * Los complejos cargados en la visita que todavía no tienen dueño
 * (docs/decisions/2026-11-30-vendedores.md). Nadie de afuera los ve. El super admin
 * ve todos (con quién los armó); un vendedor, solo los suyos.
 */
export async function DraftListView({
  actor,
  paths,
  title,
}: {
  actor: SalesActor
  paths: SalesPaths
  title: string
}) {
  const drafts = await listDraftTenants(actor)
  const showSeller = actor.kind === 'system_admin'

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        variant="plain"
        title={title}
        subtitle="Complejos cargados en la visita. No los ve nadie hasta que se los entregás al dueño."
        icon={
          <StorefrontIcon
            className="h-6 w-6 text-emerald-700 dark:text-emerald-400"
            aria-hidden="true"
          />
        }
      />

      <Link
        href={paths.newDraft}
        className={cn(buttonVariants(), 'h-12 w-full text-base sm:w-auto')}
      >
        <PlusIcon className="h-5 w-5" aria-hidden="true" />
        Nuevo complejo
      </Link>

      {drafts.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Todavía no cargaste ninguno. Tocá &ldquo;Nuevo complejo&rdquo; para empezar.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {drafts.map((d) => (
            <li key={d.id}>
              <Link
                href={paths.draft(d.id)}
                className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-accent"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground">{d.name}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {d.city} · {d.courtCount === 1 ? '1 cancha' : `${d.courtCount} canchas`} ·
                    cargado el {formatDateWithYear(d.createdAt)}
                    {showSeller && d.sellerName && ` · por ${d.sellerName}`}
                  </p>
                </div>
                <CaretRightIcon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
