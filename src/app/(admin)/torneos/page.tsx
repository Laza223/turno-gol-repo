import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { LockIcon, PlusIcon, TrophyIcon } from '@phosphor-icons/react/ssr'
import { PageHeader } from '@/components/admin/PageHeader'
import { EmptyState } from '@/components/ui/empty-state'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { withTenantContext } from '@/shared/db/client'
import { isFeatureEnabled } from '@/shared/feature-flags'
import { TOURNAMENTS_FLAG } from '@/modules/tournaments/tournament.flags'
import { listTournaments } from '@/modules/tournaments/tournament.service'
import { listTournamentPendingTotals } from '@/modules/tournaments/tournament-payment.service'
import { formatArs } from '@/lib/format'
import { StatusBadge } from '@/components/ui/status-badge'
import { TOURNAMENT_STATUS_VISUAL } from '@/lib/tournaments/status-visual'
import { FORMAT_SHORT, formatDateRange } from './torneos-lib'

export default async function TorneosPage() {
  // Crear un torneo es configuración: solo el dueño (mismo criterio que
  // /torneos/nuevo, que ya rebota server-side al manager). El botón se oculta
  // según `role` para no mandarlo a un rebote sin explicación — y el rol lo
  // devuelve el guard, sin una segunda lectura de tenant_staff_members.
  const auth = await requireOperatorStaff({ allowReadOnly: true })
  if (!auth.ok) redirect(auth.reason === 'plan' ? '/reactivar' : '/login')
  const { tenant, role } = auth

  // La ruta también está detrás del flag: esconder el item del menú no alcanza,
  // alguien puede entrar por URL.
  if (!(await isFeatureEnabled(TOURNAMENTS_FLAG, tenant.id))) notFound()

  const { tournaments, pendingTotals } = await withTenantContext(tenant.id, async (tx) => ({
    tournaments: await listTournaments(tenant.id, tx),
    pendingTotals: await listTournamentPendingTotals(tenant.id, tx),
  }))

  const total = tournaments.length

  return (
    <div className="space-y-3 lg:space-y-6">
      <PageHeader
        topBar
        title="Torneos"
        subtitle={total === 1 ? '1 torneo' : `${total} torneos`}
        icon={<TrophyIcon className="h-6 w-6" aria-hidden="true" />}
        actions={
          role === 'admin' ? (
            <Link
              href="/torneos/nuevo"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-xs transition-[background-color,scale] hover:bg-primary/90 active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <PlusIcon className="h-4 w-4" aria-hidden="true" />
              Nuevo torneo
            </Link>
          ) : undefined
        }
      />

      {total === 0 ? (
        <EmptyState
          icon={TrophyIcon}
          title="Todavía no hay torneos"
          description="Creá un torneo para reservarle los horarios en la grilla, anotar los equipos y armar el fixture."
          action={
            role === 'admin' ? (
              <Link
                href="/torneos/nuevo"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
              >
                <PlusIcon className="h-4 w-4" aria-hidden="true" />
                Crear el primero
              </Link>
            ) : (
              // MEJORA-UX QA: para el manager, "Crear el primero" quedaba
              // habilitado y llevaba a un rebote silencioso server-side (el
              // botón del header de arriba SÍ estaba bien condicionado). Mismo
              // patrón "candado, no desaparición" que ya usa el módulo en
              // CorteZonasCard.tsx — un `<span>`, no un link, con el motivo en
              // `title` y también anunciado a lectores de pantalla.
              <span
                className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground"
                title="Solo el dueño puede crear torneos"
              >
                <LockIcon className="h-4 w-4" aria-hidden="true" />
                Crear el primero
                <span className="sr-only">, solo el dueño puede hacerlo</span>
              </span>
            )
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {tournaments.map((t, i) => (
            // Delay capeado: sin cota, en listas largas los últimos ítems quedan
            // invisibles (opacity 0) más de un segundo aunque ya sean focuseables.
            <li
              key={t.id}
              className="card-entrance"
              style={{ animationDelay: `${80 + Math.min(i, 8) * 50}ms` }}
            >
              <Link
                href={`/torneos/${t.id}`}
                className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-accent/40 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">{t.name}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {FORMAT_SHORT[t.format]} · {formatDateRange(t.startsOn, t.endsOn)}
                  </p>
                </div>
                <span className="flex w-fit shrink-0 items-center gap-2">
                  {(pendingTotals[t.id] ?? 0) > 0 && (
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium tabular-nums text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                      Pendiente: {formatArs(pendingTotals[t.id]!)}
                    </span>
                  )}
                  <StatusBadge
                    visual={TOURNAMENT_STATUS_VISUAL[t.status]}
                    className="px-2.5 py-1"
                  />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
