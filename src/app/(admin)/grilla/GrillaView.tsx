'use client'

import { useEffect, type ComponentProps } from 'react'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { BookingGrid } from '@/components/booking/BookingGrid'
import { WeekGrid } from '@/components/booking/WeekGrid'
import type {
  RenderCanteenDialog,
  RenderChargeModal,
} from '@/components/booking/slot-panel/actions'
import type { CourtRow } from '@/modules/courts/court.types'
import type {
  CreateTabForBooking,
  ListCanteenCatalog,
  SellTicketForBooking,
} from './_components/BookingCanteenDialog'
import type { TrackStoryExport } from './_components/StoryShareDialog'

/**
 * Capa mínima entre la página (server) y la grilla (client) cuya razón de
 * existir es inyectar lo que sólo puede vivir bajo `@/app`.
 *
 * El diálogo de cantina reusa el `TicketPanel` de /caja/cantina, y desde el
 * paso 3 (docs/decisions/2026-09-24-navegacion-panel.md) tocar un turno abre
 * el MISMO modal de cobro de Hoy — los dos siguen viviendo donde ya vivían
 * (`app/(admin)/grilla/_components` y `app/(admin)/dashboard/_components`): un
 * componente de `@/components` que importa de `@/app` está en el lugar
 * equivocado. Y una Server Component no puede pasar un componente por prop
 * (sólo elementos y Server Actions), así que las dos fábricas se arman acá,
 * del lado del cliente, y bajan como `renderCanteenDialog`/`renderChargeModal`.
 */

const BookingCanteenDialog = dynamic(
  () => import('./_components/BookingCanteenDialog').then((m) => m.BookingCanteenDialog),
  { ssr: false },
)

const StoryShareDialog = dynamic(
  () => import('./_components/StoryShareDialog').then((m) => m.StoryShareDialog),
  { ssr: false },
)

const CobrarVariosDialog = dynamic(
  () =>
    import('@/app/(admin)/dashboard/_components/CobrarVariosDialog').then(
      (m) => m.CobrarVariosDialog,
    ),
  { ssr: false },
)

const HoyChargeModal = dynamic(
  () => import('@/app/(admin)/dashboard/_components/HoyChargeModal').then((m) => m.HoyChargeModal),
  { ssr: false },
)

type Props = Omit<
  ComponentProps<typeof BookingGrid>,
  'renderCanteenDialog' | 'renderChargeModal' | 'renderStoryDialog' | 'renderChargeMany'
> & {
  /** Sin esto la grilla funciona igual, sólo que el panel no ofrece cantina. */
  canteen?: {
    listCatalogAction: ListCanteenCatalog
    sellTicketAction: SellTicketForBooking
    createTabAction: CreateTabForBooking
  }
  /** Horas de anticipación de la política de cancelación, para el aviso de seña del modal. */
  cancellationPolicyHours: number
  lateCancelHours?: number
  /** La placa de turnos libres para historias. Sin esto la barra no ofrece el botón. */
  storyShare?: {
    slug: string
    bookingAdvanceDays: number
    trackAction: TrackStoryExport
  }
  /** Vista por semana de esta cancha (en vez de la vista por día). */
  week?: { court: CourtRow }
}

/**
 * Deja en la URL el día que se está mirando. Sin `?date` la página sigue al reloj:
 * pasado el cierre, el refresco que viene después de un cobro saltaría al día
 * siguiente y cerraría el modal justo al cobrar el último turno de la noche.
 *
 * Escucha la URL (`useSearchParams`): el link "Grilla" del menú vuelve a `/grilla`
 * sin remontar y sin que cambie ninguna otra cosa. Diferido porque en la
 * hidratación este efecto corre antes de que el router enganche `replaceState`.
 */
function usePinnedDate(date: string) {
  const hasDate = useSearchParams().has('date')
  useEffect(() => {
    if (hasDate) return
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href)
      if (url.searchParams.has('date')) return
      url.searchParams.set('date', date)
      window.history.replaceState(null, '', `${url.pathname}${url.search}`)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [date, hasDate])
}

export function GrillaView({
  canteen,
  cancellationPolicyHours,
  lateCancelHours = 0,
  storyShare,
  week,
  ...gridProps
}: Props) {
  usePinnedDate(gridProps.date)

  const renderCanteenDialog: RenderCanteenDialog | undefined = canteen
    ? ({ canNoteConsumo, ...args }) => (
        <BookingCanteenDialog
          {...args}
          listCatalogAction={canteen.listCatalogAction}
          sellTicketAction={canteen.sellTicketAction}
          createTabAction={canNoteConsumo ? canteen.createTabAction : undefined}
        />
      )
    : undefined

  // Sin acciones (stories/tests que no las cablean) el modal no puede ofrecer
  // nada de todos modos: mismo criterio que `slotPanelActions` opcional en
  // BookingGrid — no se ofrece detalle, no se rompe nada.
  const renderChargeModal: RenderChargeModal = (args) =>
    args.actions && (
      <HoyChargeModal
        booking={args.booking}
        courtName={args.courtName}
        courts={args.courts}
        dayBookings={args.dayBookings}
        daySlots={args.daySlots}
        nowMs={args.nowMs}
        isRefreshing={args.isRefreshing}
        hasEnded={args.hasEnded}
        actions={args.actions}
        renderCanteenDialog={args.renderCanteenDialog}
        onClose={args.onClose}
        onMutated={args.onMutated}
        cancellationPolicyHours={cancellationPolicyHours}
        lateCancelHours={lateCancelHours}
      />
    )

  // Vista por semana: una cancha, siete días. Comparte alta, panel y cobro con la del día.
  if (week) {
    return (
      <WeekGrid
        court={week.court}
        courts={gridProps.courts}
        initialBookings={gridProps.initialBookings}
        date={gridProps.date}
        tenantId={gridProps.tenantId}
        openingHours={gridProps.openingHours}
        closedDates={gridProps.closedDates}
        closesNextDay={gridProps.closesNextDay}
        action={gridProps.action}
        createAbonadoAction={gridProps.createAbonadoAction}
        checkAvailabilityAction={gridProps.checkAvailabilityAction}
        searchPlayersAction={gridProps.searchPlayersAction}
        slotPanelActions={gridProps.slotPanelActions}
        renderCanteenDialog={renderCanteenDialog}
        renderChargeModal={renderChargeModal}
      />
    )
  }

  return (
    <BookingGrid
      {...gridProps}
      renderStoryDialog={
        storyShare
          ? ({ onClose }) => (
              <StoryShareDialog
                slug={storyShare.slug}
                bookingAdvanceDays={storyShare.bookingAdvanceDays}
                trackAction={storyShare.trackAction}
                onClose={onClose}
              />
            )
          : undefined
      }
      renderCanteenDialog={renderCanteenDialog}
      // Sin acciones (stories/tests) no hay con qué cobrar: no se ofrece el botón.
      renderChargeMany={
        gridProps.slotPanelActions
          ? (args) => (
              <CobrarVariosDialog
                bookings={args.bookings}
                courts={args.courts}
                nowMs={args.nowMs}
                actions={gridProps.slotPanelActions!}
                onMutated={args.onMutated}
                onOpenBooking={args.onOpenBooking}
                onClose={args.onClose}
              />
            )
          : undefined
      }
      renderChargeModal={renderChargeModal}
    />
  )
}
