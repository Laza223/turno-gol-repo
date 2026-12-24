import { SwordIcon } from '@phosphor-icons/react/ssr'
import { PageHeader } from '@/components/admin/PageHeader'
import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import {
  getRivalMonitor,
  listRivalReports,
  type RivalMonitor,
  type RivalReportedMatch,
} from '@/modules/super-admin/rival-monitor.service'
import { listReviewQueue, type ReviewQueue } from '@/modules/super-admin/rival-review.service'
import {
  listLinkedBookings,
  listSuspensions,
  type CurrentSuspension,
  type LinkedBooking,
} from '@/modules/super-admin/rival-enforcement.service'
import { logger } from '@/shared/lib/logger'
import { withTimeout } from '@/shared/utils/async'
import { PulsoUnavailable } from '../_components/pulso/pulso-unavailable'
import { RivalEnforcementView } from './_components/rival-enforcement-view'
import { RivalMonitorView } from './_components/rival-monitor-view'
import { RivalReviewView } from './_components/rival-review-view'
import {
  hideRivalMatchAction,
  liftRivalSuspensionAction,
  releaseRivalBookingAction,
  removeRivalAvatarAction,
  restoreRivalMatchAction,
  reviewRivalReportAction,
  reviewRivalSearchAction,
  suspendRivalPlayerAction,
} from './actions'

// Datos en vivo — nunca servir un snapshot cacheado del build.
export const dynamic = 'force-dynamic'

// Mismo criterio que el Pulso: una lectura que no vuelve no deja la página colgada.
const READ_TIMEOUT_MS = 12_000

async function readAll(): Promise<{
  monitor: RivalMonitor
  reports: RivalReportedMatch[]
} | null> {
  try {
    const [monitor, reports] = await withTimeout(
      Promise.all([getRivalMonitor(), listRivalReports()]),
      READ_TIMEOUT_MS,
      'El panel de RIVAL tardó demasiado.',
    )
    return { monitor, reports }
  } catch (err) {
    logger.error('super-admin rival: panel no disponible', {
      error: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

/** Aparte del panel: si las métricas fallan, lo que hay para revisar se ve igual, y al revés. */
async function readQueue(): Promise<ReviewQueue | null> {
  try {
    return await withTimeout(listReviewQueue(), READ_TIMEOUT_MS, 'La revisión tardó demasiado.')
  } catch (err) {
    logger.error('super-admin rival: revisión no disponible', {
      error: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

async function readEnforcement(
  q: string | null,
): Promise<{ bookings: LinkedBooking[]; suspensions: CurrentSuspension[] } | null> {
  try {
    const [bookings, suspensions] = await withTimeout(
      Promise.all([listLinkedBookings(q), listSuspensions()]),
      READ_TIMEOUT_MS,
      'Los turnos tomados tardaron demasiado.',
    )
    return { bookings, suspensions }
  } catch (err) {
    logger.error('super-admin rival: turnos y suspensiones no disponibles', {
      error: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

export default async function SuperAdminRivalPage(props: {
  searchParams: Promise<{ turno?: string | string[] }>
}) {
  // El layout ya lo chequea, pero un pedido RSC puede traer solo el segmento de la page.
  await requireSystemAdmin()
  const { turno } = await props.searchParams
  const query = typeof turno === 'string' ? turno.trim().slice(0, 80) : ''
  const [data, queue, enforcement] = await Promise.all([
    readAll(),
    readQueue(),
    readEnforcement(query === '' ? null : query),
  ])

  return (
    <div className="space-y-3 lg:space-y-6">
      <PageHeader
        title="RIVAL"
        subtitle="Cómo anda y qué hay que moderar."
        icon={
          <SwordIcon
            className="h-6 w-6 text-emerald-700 dark:text-emerald-300"
            aria-hidden="true"
          />
        }
      />
      {queue ? (
        <RivalReviewView
          queue={queue}
          actions={{
            review: reviewRivalReportAction,
            reviewSearch: reviewRivalSearchAction,
            suspend: suspendRivalPlayerAction,
          }}
        />
      ) : (
        <PulsoUnavailable />
      )}
      {enforcement ? (
        <RivalEnforcementView
          bookings={enforcement.bookings}
          suspensions={enforcement.suspensions}
          query={query}
          actions={{
            release: releaseRivalBookingAction,
            suspend: suspendRivalPlayerAction,
            lift: liftRivalSuspensionAction,
          }}
        />
      ) : (
        <PulsoUnavailable />
      )}
      {data ? (
        <RivalMonitorView
          monitor={data.monitor}
          reports={data.reports}
          actions={{
            hide: hideRivalMatchAction,
            restore: restoreRivalMatchAction,
            removeAvatar: removeRivalAvatarAction,
          }}
        />
      ) : (
        <PulsoUnavailable />
      )}
    </div>
  )
}
