import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon, LockIcon, TrophyIcon } from '@phosphor-icons/react/ssr'
import { PageHeader } from '@/components/admin/PageHeader'
import { formatArs } from '@/lib/format'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { withTenantContext } from '@/shared/db/client'
import { isFeatureEnabled } from '@/shared/feature-flags'
import { TOURNAMENTS_FLAG } from '@/modules/tournaments/tournament.flags'
import { getTournament } from '@/modules/tournaments/tournament.service'
import { listTeamPlayersByTeams, listTeams } from '@/modules/tournaments/tournament-team.service'
import { listTournamentSlots } from '@/modules/tournaments/tournament-slots.service'
import { TournamentNotFoundError } from '@/modules/tournaments/tournament.errors'
import { listCourts } from '@/modules/courts/court.service'
import {
  addTeamAction,
  addTeamPlayerAction,
  deleteTournamentAction,
  releaseSlotsAction,
  removeTeamAction,
  removeTeamPlayerAction,
  reserveSlotsAction,
  searchPlayersForCaptainAction,
  updateTeamAction,
  updateTournamentAction,
} from '../actions'
import { StatusBadge } from '@/components/ui/status-badge'
import { TOURNAMENT_STATUS_VISUAL } from '@/lib/tournaments/status-visual'
import { FORMAT_SHORT, formatDateRange } from '../torneos-lib'
import { BorrarTorneo } from './BorrarTorneo'
import { CancelarTorneo } from './CancelarTorneo'
import { PortalPanel } from './PortalPanel'
import { SlotsPanel } from './SlotsPanel'
import { TeamsPanel } from './TeamsPanel'
import { TorneoTabs } from './TorneoTabs'

export default async function TorneoDetailPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params

  // El rol define si se puede publicar; el panel igual muestra el estado. Lo
  // devuelve el guard, sin una segunda lectura de tenant_staff_members.
  const auth = await requireOperatorStaff({ allowReadOnly: true })
  if (!auth.ok) redirect(auth.reason === 'plan' ? '/reactivar' : '/login')
  const { tenant, role } = auth

  if (!(await isFeatureEnabled(TOURNAMENTS_FLAG, tenant.id))) notFound()

  // Todo en UNA transacción, en paralelo adentro.
  let data
  try {
    data = await withTenantContext(tenant.id, async (tx) => {
      const tournament = await getTournament(tenant.id, id, tx)
      const [teams, slots, courts] = await Promise.all([
        listTeams(tenant.id, id, tx),
        listTournamentSlots(tenant.id, id, tx),
        listCourts(tenant.id, tx),
      ])
      // Plantel de cada equipo, para la UI de altas/bajas de jugadores. Una
      // sola query para todos: antes era una por equipo (N+1), y el
      // `Promise.all` que las envolvía no las paralelizaba porque comparten el
      // mismo `tx`.
      const rosters = await listTeamPlayersByTeams(
        tenant.id,
        teams.map((t) => t.id),
        tx,
      )
      return { tournament, teams, slots, courts, rosters }
    })
  } catch (err) {
    if (err instanceof TournamentNotFoundError) notFound()
    throw err
  }

  const { tournament, teams, slots, courts, rosters } = data
  const courtNames = Object.fromEntries(courts.map((c) => [c.id, c.name]))

  return (
    <div className="space-y-3 lg:space-y-6">
      <Link
        href="/torneos"
        className="inline-flex max-lg:hidden items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
        Volver a Torneos
      </Link>

      <PageHeader
        topBar
        topBarBack={{ href: '/torneos', label: 'Torneos' }}
        title={tournament.name}
        subtitle={`${FORMAT_SHORT[tournament.format]} · ${formatDateRange(tournament.startsOn, tournament.endsOn)}`}
        icon={<TrophyIcon className="h-6 w-6" aria-hidden="true" />}
        actions={
          <div className="flex items-center gap-3">
            {tournament.inscriptionFee > 0 && (
              <span className="text-sm text-muted-foreground tabular-nums">
                Inscripción {formatArs(tournament.inscriptionFee)}
              </span>
            )}
            <StatusBadge
              visual={TOURNAMENT_STATUS_VISUAL[tournament.status]}
              className="px-2.5 py-1"
            />
          </div>
        }
      />

      <TorneoTabs tournamentId={tournament.id} active={`/torneos/${tournament.id}`} />

      {/* `min-[1440px]` y no `lg`: los formularios de TeamsPanel arman sus columnas por
          viewport (`sm:grid-cols-[1fr_5rem_8rem_auto]`), y en media columna a 1024–1200px
          el nombre del jugador queda de 24–130px. */}
      <div className="grid grid-cols-1 gap-3 lg:gap-6 min-[1440px]:grid-cols-2 min-[1440px]:items-start">
        <TeamsPanel
          tournamentId={tournament.id}
          teams={teams}
          maxTeams={tournament.maxTeams}
          rosters={rosters}
          addAction={addTeamAction}
          removeAction={removeTeamAction}
          updateAction={updateTeamAction}
          searchCaptainAction={searchPlayersForCaptainAction}
          addPlayerAction={addTeamPlayerAction}
          removePlayerAction={removeTeamPlayerAction}
        />

        <div className="space-y-3 lg:space-y-6">
          <SlotsPanel
            tournamentId={tournament.id}
            courts={courts.map((c) => ({ id: c.id, name: c.name }))}
            slots={slots}
            courtNames={courtNames}
            reserveAction={reserveSlotsAction}
            releaseAction={releaseSlotsAction}
          />

          <PortalPanel
            tournamentId={tournament.id}
            slug={tournament.slug}
            tenantSlug={tenant.slug}
            status={tournament.status}
            isPublic={tournament.isPublic}
            canPublish={role === 'admin'}
            setVisibilityAction={updateTournamentAction}
            openRegistrationAction={updateTournamentAction}
          />
        </div>
      </div>

      {/* Borrar solo aplica en borrador: después el torneo se cancela, no se
          borra (`deleteTournament`, tournament.service.ts). Fuera de ese estado
          no se ofrece nada, para no enseñar un camino que no existe. Para el
          manager, en cambio, el botón se BLOQUEA en vez de desaparecer —
          mismo patrón candado+tooltip que "Crear el primero" en
          torneos/page.tsx (MASTER §12 CHK-admin: nunca desaparición). */}
      {tournament.status === 'draft' && (
        <div className="pt-2">
          {role === 'admin' ? (
            <BorrarTorneo
              tournamentId={tournament.id}
              tournamentName={tournament.name}
              teamCount={teams.length}
              slotCount={slots.length}
              deleteAction={deleteTournamentAction}
            />
          ) : (
            <span
              className="inline-flex items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground"
              title="Solo el dueño puede borrar torneos"
            >
              <LockIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Borrar este torneo
              <span className="sr-only">, solo el dueño puede hacerlo</span>
            </span>
          )}
        </div>
      )}

      {/* H166: fuera de 'draft' no había ninguna baja — el torneo quedaba
          para siempre sin forma de sacarlo de circulación. `registration` e
          `in_progress` son justo los dos estados que `deleteTournament`
          excluye (`TournamentNotDeletableError`): acá se cierra ese hueco.
          'finished'/'canceled' no ofrecen nada, ya terminaron su ciclo. El
          candado por rol vive DENTRO de CancelarTorneo (patrón
          CorteZonasCard), a diferencia de BorrarTorneo arriba. */}
      {(tournament.status === 'registration' || tournament.status === 'in_progress') && (
        <div className="pt-2">
          <CancelarTorneo
            tournamentId={tournament.id}
            tournamentName={tournament.name}
            canCancel={role === 'admin'}
            cancelAction={updateTournamentAction}
          />
        </div>
      )}
    </div>
  )
}
