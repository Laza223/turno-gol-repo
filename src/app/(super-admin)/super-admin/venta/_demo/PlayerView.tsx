'use client'

import { Suspense, useMemo, useState, type ReactNode } from 'react'
import { ArrowLeftIcon, BellIcon } from '@phosphor-icons/react/ssr'
import ComplexHero from '@/app/(public)/[slug]/components/ComplexHero'
import ReserveSection, { ReserveSkeleton } from '@/app/(public)/[slug]/components/ReserveSection'
import type { ReservePick } from '@/app/(public)/[slug]/components/ReserveBar'
import type { AvailabilitySource } from '@/app/(public)/[slug]/components/reserve-data'
import BookingSummary, {
  type BookingSummaryData,
} from '@/app/(public)/[slug]/reservar/components/BookingSummary'
import { SuccessTicket, type SuccessPassData } from '@/app/reserva/[bookingId]/exito/SuccessTicket'
import ReservaShell from '@/components/booking/ReservaDarkShell'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RESULT_ALT, RESULT_GO } from '@/components/world/portal-result-classes'
import { PortalWorld } from '@/components/world/PortalWorld'
import { replaceReserveUrl } from '@/lib/booking/reserve-url'
import { reserveOnline } from '@/modules/sales-demo/demo-engine'
import type { DemoStore } from '@/modules/sales-demo/demo-store'
import { dayAvailability, weekAvailability } from '@/modules/sales-demo/demo-views'
import type { DemoBooking, DemoState } from '@/modules/sales-demo/demo.types'
import { SLOT_DURATION_MINUTES } from '@/shared/constants'
import { endLabelFromMins, hhmmToMins } from '@/shared/time/operating-day'

/**
 * El lado del jugador: la ficha del complejo con su reserva, los componentes reales
 * del portal. "Reservar" no va a `/reservar`: muestra la confirmación en su lugar
 * (como esa página, sin pedir cuenta) y el turno entra a la demo, donde el dueño lo
 * ve llegar.
 */
export function PlayerView({
  store,
  state,
  onReserved,
  onShowOwner,
}: {
  store: DemoStore
  state: DemoState
  onReserved: (booking: DemoBooking) => void
  onShowOwner: () => void
}) {
  const tenant = state.tenant
  const formats = useMemo(
    () => [...new Set(state.courts.map((c) => c.format))].sort((a, b) => a - b),
    [state.courts],
  )
  // Una fuente nueva por cada estado: una reserva recién hecha deja de figurar libre.
  const availability = useMemo<AvailabilitySource>(
    () => ({
      day: (date) => dayAvailability(state, date, store.now()),
      week: (start) => weekAvailability(state, start, store.now()),
    }),
    [state, store],
  )
  const [pick, setPick] = useState<ReservePick | null>(null)
  const [done, setDone] = useState<DemoBooking | null>(null)

  if (done) {
    return (
      <PortalWorld>
        <GlassFrame>
          <ReservaShell className="rv-done pt-6">
            <SuccessTicket pass={passOf(state, done)} />
            <div className="rv-acts">
              <button type="button" onClick={onShowOwner} className={RESULT_GO}>
                <BellIcon className="size-5 shrink-0" aria-hidden />
                Ver cómo le llega al dueño
              </button>
              <button type="button" onClick={() => setDone(null)} className={RESULT_ALT}>
                Reservar otro turno
              </button>
            </div>
          </ReservaShell>
        </GlassFrame>
      </PortalWorld>
    )
  }

  if (pick) {
    return (
      <PortalWorld>
        <GlassFrame>
          <ConfirmScreen
            state={state}
            pick={pick}
            nowMs={store.now()}
            // Vuelve a la ficha con la hora elegida, como el "Volver" de `/reservar`.
            onBack={() => setPick(null)}
            onConfirm={(playerName) => {
              const result = store.run((s, now) =>
                reserveOnline(
                  s,
                  { courtId: pick.courtId, date: pick.date, time: pick.time, playerName },
                  now,
                ),
              )
              if (!result.success) return result.error
              // La ficha arranca de cero la próxima vez: la hora ya no está libre.
              replaceReserveUrl({ hora: null })
              setPick(null)
              setDone(result.booking)
              onReserved(result.booking)
              return null
            }}
          />
        </GlassFrame>
      </PortalWorld>
    )
  }

  return (
    <PortalWorld>
      <GlassFrame>
        <div className="mx-auto max-w-[480px] px-4 pb-10 pt-4">
          <ComplexHero
            tenant={tenant}
            courtCount={state.courts.length}
            formats={formats}
            avgRating={0}
            reviewCount={0}
            socialActions={false}
          />
          <Suspense fallback={<ReserveSkeleton />}>
            <ReserveSection
              tenant={tenant}
              formats={formats}
              availability={availability}
              onReserve={setPick}
            />
          </Suspense>
        </div>
      </GlassFrame>
    </PortalWorld>
  )
}

/**
 * El marco del portal de vidrio: lo que en el producto pone `PortalFrame` alrededor de la ficha,
 * `/reservar` y la reserva confirmada (`data-portal-glass` prende sus estilos).
 */
function GlassFrame({ children }: { children: ReactNode }) {
  return (
    <div data-portal-glass className="portal-ambient min-h-full text-portal-ink">
      {children}
    </div>
  )
}

function summaryOf(
  state: DemoState,
  b: Pick<DemoBooking, 'courtId' | 'date' | 'timeStart' | 'timeEnd' | 'priceSnapshot'>,
): BookingSummaryData {
  const court = state.courts.find((c) => c.id === b.courtId)
  return {
    tenantName: state.tenant.name,
    address: state.tenant.address || undefined,
    city: state.tenant.city,
    courtName: court?.name ?? '',
    courtFormat: court?.format,
    date: b.date,
    timeStart: b.timeStart,
    timeEnd: b.timeEnd,
    price: b.priceSnapshot,
    depositAmount: 0,
    payNote: 'Pagás en el complejo',
  }
}

/** El pase de la reserva confirmada: sin seña y sin "Cómo llegar" (la demo no saca a nadie de la pantalla). */
function passOf(state: DemoState, b: DemoBooking): SuccessPassData {
  const summary = summaryOf(state, b)
  return {
    tenantName: summary.tenantName,
    courtName: summary.courtName,
    courtFormat: summary.courtFormat,
    where: [summary.address, summary.city].filter(Boolean).join(', '),
    directionsHref: null,
    date: summary.date,
    timeStart: summary.timeStart,
    timeEnd: summary.timeEnd,
    price: summary.price,
    depositPaid: 0,
    hidePrices: false,
  }
}

/** La confirmación del turno, en lugar de la pantalla de `/reservar` (que pide cuenta). */
function ConfirmScreen({
  state,
  pick,
  nowMs,
  onBack,
  onConfirm,
}: {
  state: DemoState
  pick: ReservePick
  nowMs: number
  onBack: () => void
  /** Devuelve el error para mostrar, o `null` si quedó reservado. */
  onConfirm: (playerName: string) => string | null
}) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const timeEnd = endLabelFromMins(hhmmToMins(pick.time) + SLOT_DURATION_MINUTES)
  const slot = dayAvailability(state, pick.date, nowMs)
    .courts.find((c) => c.id === pick.courtId)
    ?.slots.find((s) => s.time === pick.time)

  return (
    <ReservaShell className="pt-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-11 items-center gap-1 self-start text-sm font-medium"
      >
        <ArrowLeftIcon className="size-4" aria-hidden />
        Volver
      </button>
      <h1 className="rv-h1">Confirmá tu turno</h1>
      <BookingSummary
        data={summaryOf(state, {
          courtId: pick.courtId,
          date: pick.date,
          timeStart: pick.time,
          timeEnd,
          priceSnapshot: slot?.price ?? 0,
        })}
      />
      <form
        className="w-full space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          setError(onConfirm(name.trim() || 'Jugador'))
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="demo-player-name">Tu nombre</Label>
          <Input
            id="demo-player-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            maxLength={40}
            className="text-base"
          />
        </div>
        <p className="rv-small">
          En tu complejo, el jugador entra con su mail o con Google una sola vez.
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <button type="submit" className={RESULT_GO}>
          Confirmar reserva
        </button>
      </form>
    </ReservaShell>
  )
}
