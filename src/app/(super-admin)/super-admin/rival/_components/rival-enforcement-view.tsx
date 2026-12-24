'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import type { SuspensionDays, SuspensionReason } from '@/modules/rival/suspension.types'
import type {
  CurrentSuspension,
  LinkedBooking,
} from '@/modules/super-admin/rival-enforcement.service'
import type { ActionResult } from '@/shared/types/action-result'
import { EmptyHint, PulsoSection } from '../../_components/pulso/pulso-section'
import { formatShortDateTime } from '../../_components/sa-format'
import { SuspendDialog } from './suspend-dialog'
import { SUSPENSION_REASON_LABELS } from './suspension-labels'

type Actions = {
  release: (input: { matchdayId: string; bookingId: string }) => Promise<ActionResult>
  suspend: (input: {
    playerId: string
    days: SuspensionDays
    reason: SuspensionReason
  }) => Promise<ActionResult>
  lift: (input: { suspensionId: string }) => Promise<ActionResult>
}

type Asking =
  | { kind: 'release'; booking: LinkedBooking }
  | { kind: 'suspend'; booking: LinkedBooking }
  | { kind: 'lift'; suspension: CurrentSuspension }

const ROW = 'space-y-3 px-4 py-4 sm:px-6'
const LIST = '-mx-4 divide-y divide-border sm:-mx-6'

/** Turnos de la grilla tomados en RIVAL (para soltar uno ajeno) y las suspensiones vigentes. */
export function RivalEnforcementView({
  bookings,
  suspensions,
  query,
  actions,
}: {
  bookings: LinkedBooking[]
  suspensions: CurrentSuspension[]
  /** Lo que se buscó (`?turno=`). */
  query: string
  actions: Actions
}) {
  const router = useRouter()
  const [asking, setAsking] = useState<Asking | null>(null)

  /** Cierra si salió bien y vuelve a leer siempre: si falló, la lista puede estar vieja. */
  async function settle(work: Promise<ActionResult>): Promise<ActionResult> {
    const res = await work
    if (res.success) setAsking(null)
    router.refresh()
    return res
  }

  return (
    <>
      <PulsoSection title="Turnos tomados en RIVAL">
        <form method="get" className="mb-3 flex items-end gap-2">
          <label className="min-w-0 flex-1 space-y-1 text-sm text-muted-foreground">
            <span>Complejo o nombre anotado</span>
            <Input name="turno" type="search" defaultValue={query} maxLength={80} />
          </label>
          <Button type="submit" variant="outline" className="min-h-11">
            Buscar
          </Button>
        </form>
        {bookings.length === 0 ? (
          <EmptyHint
            text={
              query
                ? 'No hay turnos tomados con esa búsqueda.'
                : 'Nadie vinculó un turno cargado por un complejo.'
            }
          />
        ) : (
          <ul className={LIST}>
            {bookings.map((b) => (
              <li key={b.matchdayId} className={ROW}>
                <div>
                  <p className="break-words font-medium text-foreground">
                    Anotado como {b.bookedAs}
                  </p>
                  <p className="break-words text-sm text-foreground">
                    Lo usa {b.creatorNickname}, cuenta de {b.creatorName}
                    {b.creatorSuspended ? ' (suspendida)' : ''}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {b.tenantName} · {b.courtName} · {formatShortDateTime(b.startsAt)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    className="min-h-11"
                    onClick={() => setAsking({ kind: 'release', booking: b })}
                  >
                    Soltar turno
                  </Button>
                  {b.creatorSuspended ? null : (
                    <Button
                      variant="ghost"
                      className="min-h-11"
                      onClick={() => setAsking({ kind: 'suspend', booking: b })}
                    >
                      Suspender
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </PulsoSection>

      {suspensions.length > 0 ? (
        <PulsoSection title="Suspendidos en RIVAL">
          <ul className={LIST}>
            {suspensions.map((s) => (
              <li key={s.id} className={ROW}>
                <div>
                  <p className="break-words font-medium text-foreground">
                    {s.nickname}, cuenta de {s.accountName}
                  </p>
                  <p className="text-sm text-foreground">{SUSPENSION_REASON_LABELS[s.reason]}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {s.endsAt ? `Hasta ${formatShortDateTime(s.endsAt)}` : 'Hasta que la levantes'}
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setAsking({ kind: 'lift', suspension: s })}
                >
                  Levantar suspensión
                </Button>
              </li>
            ))}
          </ul>
        </PulsoSection>
      ) : null}

      {asking?.kind === 'release' ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAsking(null)}
          title={`Soltar el turno de ${asking.booking.bookedAs}`}
          consequences={[
            'La reserva y la grilla del complejo no cambian.',
            'El partido sigue, sin turno, y su aviso se cierra.',
            `${asking.booking.creatorNickname} no lo puede volver a tomar. Quien lo reservó, sí.`,
          ]}
          confirmLabel="Soltar turno"
          variant="destructive"
          onConfirm={() =>
            settle(
              actions.release({
                matchdayId: asking.booking.matchdayId,
                bookingId: asking.booking.bookingId,
              }),
            )
          }
        />
      ) : null}
      {asking?.kind === 'suspend' ? (
        <SuspendDialog
          name={asking.booking.creatorNickname}
          onClose={() => setAsking(null)}
          onSuspend={(days, reason) =>
            settle(actions.suspend({ playerId: asking.booking.creatorId, days, reason }))
          }
        />
      ) : null}
      {asking?.kind === 'lift' ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAsking(null)}
          title={`Levantar la suspensión de ${asking.suspension.nickname}`}
          description="Vuelve a usar RIVAL ahora mismo."
          confirmLabel="Levantar"
          onConfirm={() => settle(actions.lift({ suspensionId: asking.suspension.id }))}
        />
      ) : null}
    </>
  )
}
