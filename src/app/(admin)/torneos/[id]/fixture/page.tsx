import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon, TrophyIcon } from '@phosphor-icons/react/ssr'
import { PageHeader } from '@/components/admin/PageHeader'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { withTenantContext } from '@/shared/db/client'
import { isFeatureEnabled } from '@/shared/feature-flags'
import { TOURNAMENTS_FLAG } from '@/modules/tournaments/tournament.flags'
import { getTournament } from '@/modules/tournaments/tournament.service'
import { listFixture, listStages } from '@/modules/tournaments/tournament-fixture.service'
import { listTournamentSlots } from '@/modules/tournaments/tournament-slots.service'
import { listCourts } from '@/modules/courts/court.service'
import { TournamentNotFoundError } from '@/modules/tournaments/tournament.errors'
import { clearFixtureAction, generateFixtureAction, rescheduleMatchAction } from '../../actions'
import { FORMAT_SHORT, formatDateRange } from '../../torneos-lib'
import { TorneoTabs } from '../TorneoTabs'
import { FixturePanel } from './FixturePanel'

export default async function TorneoFixturePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params

  const auth = await requireOperatorStaff({ allowReadOnly: true })
  if (!auth.ok) redirect(auth.reason === 'plan' ? '/reactivar' : '/login')
  const { tenant } = auth

  if (!(await isFeatureEnabled(TOURNAMENTS_FLAG, tenant.id))) notFound()

  let data
  try {
    data = await withTenantContext(tenant.id, async (tx) => {
      // `getTournament` no alimenta a las otras cuatro (todas toman `id`
      // directo), así que va adentro del mismo Promise.all: esperarlo primero
      // le sumaba un round-trip a la carga de la pantalla. Si el torneo no
      // existe, su rechazo sigue saliendo por el catch de abajo.
      // `slots` y `courts` son para la Planilla: los destinos legales de un
      // partido son exactamente las horas que el torneo posee.
      const [tournament, stages, matches, slots, courts] = await Promise.all([
        getTournament(tenant.id, id, tx),
        listStages(tenant.id, id, tx),
        listFixture(tenant.id, id, tx),
        listTournamentSlots(tenant.id, id, tx),
        listCourts(tenant.id, tx),
      ])
      return { tournament, stages, matches, slots, courts }
    })
  } catch (err) {
    if (err instanceof TournamentNotFoundError) notFound()
    throw err
  }

  const { tournament, stages, matches, slots, courts } = data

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
      />

      <TorneoTabs tournamentId={tournament.id} active={`/torneos/${tournament.id}/fixture`} />

      <FixturePanel
        tournamentId={tournament.id}
        format={tournament.format}
        stages={stages}
        matches={matches}
        slots={slots}
        courts={courts.map((c) => ({ id: c.id, name: c.name }))}
        matchDurationMinutes={tournament.matchDurationMinutes}
        restBetweenMatchesMinutes={tournament.restBetweenMatchesMinutes}
        generateAction={generateFixtureAction}
        clearAction={clearFixtureAction}
        rescheduleAction={rescheduleMatchAction}
      />
    </div>
  )
}
