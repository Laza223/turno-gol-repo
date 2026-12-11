import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon, TrophyIcon } from '@phosphor-icons/react/ssr'
import { PageHeader } from '@/components/admin/PageHeader'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { isFeatureEnabled } from '@/shared/feature-flags'
import { TOURNAMENTS_FLAG } from '@/modules/tournaments/tournament.flags'
import { createTournamentAction } from '../actions'
import { TorneoForm } from './TorneoForm'

export default async function NuevoTorneoPage() {
  // `requireOperatorStaff` y no `requireAdminStaff` pese a ser solo-dueño: el
  // rebote del manager va a `/torneos` (mantener el contexto del módulo), no al
  // `/dashboard` que impone `requireAdminStaff`.
  const auth = await requireOperatorStaff({ allowReadOnly: true })
  if (!auth.ok) redirect(auth.reason === 'plan' ? '/reactivar' : '/login')
  const { tenant, role } = auth

  if (!(await isFeatureEnabled(TOURNAMENTS_FLAG, tenant.id))) notFound()
  // Crear un torneo es configuración: solo el dueño. La action lo re-chequea
  // con requireAdminStaffAction — esto es para no mostrar un form que va a fallar.
  if (role !== 'admin') redirect('/torneos')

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
        title="Nuevo torneo"
        subtitle="Los horarios y los equipos se cargan después"
        icon={<TrophyIcon className="h-6 w-6" aria-hidden="true" />}
      />

      <div className="max-w-2xl">
        <TorneoForm action={createTournamentAction} />
      </div>
    </div>
  )
}
