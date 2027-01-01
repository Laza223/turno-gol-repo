import { MapPinIcon } from '@phosphor-icons/react/ssr'
import { PageHeader } from '@/components/admin/PageHeader'
import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import {
  listVenueRequestsForAdmin,
  type AdminVenueRequestsSnapshot,
  type VenueRequestSource,
} from '@/modules/venue-requests/venue-request.service'
import { logger } from '@/shared/lib/logger'
import { withTimeout } from '@/shared/utils/async'
import { TONE_BADGE } from '@/lib/status-tone'
import { cn } from '@/lib/utils'
import { PulsoUnavailable } from '../_components/pulso/pulso-unavailable'

export const dynamic = 'force-dynamic'

const READ_TIMEOUT_MS = 12_000

const SOURCE_LABEL: Record<VenueRequestSource, string> = {
  public: 'Para jugadores',
  rival: 'RIVAL',
}

function formatArtDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

async function readSnapshot(): Promise<AdminVenueRequestsSnapshot | null> {
  try {
    return await withTimeout(
      listVenueRequestsForAdmin(),
      READ_TIMEOUT_MS,
      'Los pedidos de complejos tardaron demasiado.',
    )
  } catch (err) {
    logger.error('super-admin pedidos: lectura no disponible', {
      module: 'super-admin',
      error: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

export default async function SuperAdminPedidosPage() {
  await requireSystemAdmin()
  const snapshot = await readSnapshot()

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Pedidos de complejos"
        subtitle="Complejos que pidieron los jugadores desde /para-jugadores y RIVAL."
        icon={
          <MapPinIcon
            className="h-6 w-6 text-emerald-700 dark:text-emerald-300"
            aria-hidden="true"
          />
        }
      />

      {!snapshot ? (
        <PulsoUnavailable />
      ) : snapshot.total === 0 ? (
        <section className="rounded-xl border border-border bg-card p-6 text-center">
          <p className="text-base font-semibold text-foreground">Todavía no hay pedidos</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Cuando un jugador pida su complejo favorito desde /para-jugadores o RIVAL, va a aparecer
            acá agrupado por complejo y localidad.
          </p>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Ranking agrupado por complejo + localidad */}
          <section className="rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3.5 sm:px-5">
              <div>
                <h2 className="text-base font-semibold text-foreground">Más pedidos</h2>
                <p className="text-xs text-muted-foreground">
                  {snapshot.total}{' '}
                  {snapshot.total === 1 ? 'pedido registrado' : 'pedidos registrados'} en{' '}
                  {snapshot.grouped.length}{' '}
                  {snapshot.grouped.length === 1 ? 'complejo' : 'complejos'}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  <tr>
                    <th className="px-4 py-3 sm:px-5">Complejo</th>
                    <th className="px-4 py-3">Localidad</th>
                    <th className="px-4 py-3">Instagram</th>
                    <th className="px-4 py-3">Origen</th>
                    <th className="px-4 py-3 text-right">Pedidos</th>
                    <th className="px-4 py-3 text-right sm:px-5">Último</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {snapshot.grouped.map((row) => (
                    <tr key={`${row.venueName.toLowerCase()}::${row.city.toLowerCase()}`}>
                      <td className="px-4 py-3 font-medium text-foreground sm:px-5">
                        {row.venueName}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{row.city}</td>
                      <td className="px-4 py-3">
                        {row.instagram ? (
                          <a
                            href={`https://instagram.com/${row.instagram}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-emerald-700 underline-offset-4 hover:underline dark:text-emerald-400"
                          >
                            @{row.instagram}
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {row.sources.map((src) => (
                            <span
                              key={src}
                              className={cn(
                                'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                                src === 'public' ? TONE_BADGE.brand : TONE_BADGE.neutral,
                              )}
                            >
                              {SOURCE_LABEL[src]}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                        {row.count}
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums text-muted-foreground sm:px-5">
                        {formatArtDate(row.lastRequestedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
