'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { Mail, X } from 'lucide-react'
import { HoyHeaderSlot } from '@/app/(admin)/dashboard/HoyHeaderSlot'
import { HoyChargeModal } from '@/app/(admin)/dashboard/_components/HoyChargeModal'
import { HoyShell } from '@/app/(admin)/dashboard/_components/HoyShell'
import { VenderProvider } from '@/app/(admin)/dashboard/_components/VenderProvider'
import { BookingCanteenDialog } from '@/app/(admin)/grilla/_components/BookingCanteenDialog'
import { StoryShareDialog } from '@/app/(admin)/grilla/_components/StoryShareDialog'
import { NightLedger } from '@/app/(admin)/caja/cuentas/NightLedger'
import { NightSummary } from '@/app/(admin)/caja/cuentas/NightSummary'
import { toLedgerRow } from '@/app/(admin)/caja/cuentas/ledger'
import { BookingGrid } from '@/components/booking/BookingGrid'
import type {
  RenderCanteenDialog,
  RenderChargeModal,
} from '@/components/booking/slot-panel/actions'
import { AdminBottomNav } from '@/components/layout/admin-bottom-nav'
import { AdminHeader } from '@/components/layout/admin-header'
import { cn } from '@/lib/utils'
import { daySlotsFor } from '@/lib/dashboard/day-bookings'
import { dayLabelsArt } from '@/lib/dashboard/day-labels'
import type { DemoActions } from '@/modules/sales-demo/demo-actions'
import type { DemoStore } from '@/modules/sales-demo/demo-store'
import { operatingToday } from '@/modules/sales-demo/demo-time'
import {
  cashFlowList,
  dayAvailability,
  daySummary,
  gridBookings,
  todayBookings,
} from '@/modules/sales-demo/demo-views'
import type { DemoBooking, DemoState } from '@/modules/sales-demo/demo.types'
import { renderAdminNewBooking } from '@/modules/notifications/templates/admin-new-booking'

type Tab = 'hoy' | 'grilla' | 'caja'

/** Las rutas que usa la barra del panel, pasadas a pestañas de la demo. */
const TAB_PATH: Record<Tab, string> = {
  hoy: '/dashboard',
  grilla: '/grilla',
  caja: '/caja/cuentas',
}

function tabOf(href: string): Tab | null {
  const found = (Object.entries(TAB_PATH) as Array<[Tab, string]>).find(([, path]) =>
    href.startsWith(path),
  )
  return found?.[0] ?? null
}

/**
 * El lado del dueño: Hoy, Grilla y Caja con las pantallas reales del panel,
 * alimentadas por el motor en memoria. Lo que el panel hace con el router
 * (cambiar de pestaña o de día) acá es estado local.
 */
export function OwnerView({
  store,
  state,
  actions,
  notice,
  onDismissNotice,
}: {
  store: DemoStore
  state: DemoState
  actions: DemoActions
  notice: DemoBooking | null
  onDismissNotice: () => void
}) {
  const nowMs = store.now()
  const today = operatingToday(state.tenant, nowMs)
  const [tab, setTab] = useState<Tab>(notice ? 'grilla' : 'hoy')
  const [gridDate, setGridDate] = useState(notice?.date ?? today)
  const hasCanteen = state.products.length > 0

  const goTo = (next: Tab) => {
    setTab(next)
    if (next === 'grilla' && notice) setGridDate(notice.date)
  }

  const content = (
    <div className="min-h-full shell-bg">
      <AdminHeader tenantName={state.tenant.name} homeHref={null} />
      <AdminBottomNav
        nav={{ pathname: TAB_PATH[tab], onNavigate: (href) => tabOf(href) && goTo(tabOf(href)!) }}
        onOpenMore={() => {}}
        moreOpen={false}
        staffRole="admin"
      />
      <div className="content-area-gradient min-h-full pt-[3.75rem]">
        <DesktopTabs tab={tab} onTab={goTo} />
        <main className="mx-auto w-full max-w-[1600px] space-y-3 px-4 pb-[5.5rem] pt-2 sm:px-6 lg:pb-8">
          {notice && (
            <NewBookingNotice state={state} booking={notice} onDismiss={onDismissNotice} />
          )}
          {tab === 'hoy' && <HoyTab state={state} actions={actions} nowMs={nowMs} today={today} />}
          {tab === 'grilla' && (
            <GridTab
              state={state}
              actions={actions}
              date={gridDate}
              onDate={setGridDate}
              nowMs={nowMs}
            />
          )}
          {tab === 'caja' && <CajaTab state={state} today={today} />}
        </main>
      </div>
    </div>
  )

  if (!hasCanteen) return content
  return (
    <VenderProvider
      loadCatalogAction={actions.vender.loadCatalogAction}
      sellTicketAction={actions.vender.sellTicketAction}
      createTabAction={actions.vender.createTabAction}
    >
      {content}
    </VenderProvider>
  )
}

/** En la compu no está la barra de abajo: las mismas tres pestañas arriba. */
function DesktopTabs({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const item = (value: Tab, label: string) => (
    <button
      type="button"
      onClick={() => onTab(value)}
      aria-current={tab === value ? 'page' : undefined}
      className={cn(
        'h-10 rounded-full px-4 text-sm font-medium',
        tab === value ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground',
      )}
    >
      {label}
    </button>
  )
  return (
    <nav aria-label="Pantallas del panel" className="hidden gap-1 px-8 pt-4 lg:flex">
      {item('hoy', 'Hoy')}
      {item('grilla', 'Grilla')}
      {item('caja', 'Caja')}
    </nav>
  )
}

/** El aviso que le llega al dueño por mail cuando un jugador reserva, con el asunto real. */
function NewBookingNotice({
  state,
  booking,
  onDismiss,
}: {
  state: DemoState
  booking: DemoBooking
  onDismiss: () => void
}) {
  const court = state.courts.find((c) => c.id === booking.courtId)
  const { subject } = renderAdminNewBooking({
    courtName: court?.name ?? '',
    date: booking.date.split('-').reverse().join('/'),
    timeStart: booking.timeStart,
    timeEnd: booking.timeEnd,
    playerName: booking.guestName ?? 'Jugador',
  })
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-xl border border-emerald-600/30 bg-emerald-50 p-3 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-50"
    >
      <Mail className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Te llegó un mail</p>
        <p className="text-sm">{subject}</p>
        <p className="mt-0.5 text-xs opacity-80">Y el turno ya está en la grilla.</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Cerrar aviso"
        className="flex size-8 shrink-0 items-center justify-center rounded-full"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}

function courtsOf(state: DemoState) {
  return state.courts.map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    capacity: c.capacity,
    pricing: c.pricing,
  }))
}

function HoyTab({
  state,
  actions,
  nowMs,
  today,
}: {
  state: DemoState
  actions: DemoActions
  nowMs: number
  today: string
}) {
  const labels = dayLabelsArt(today)
  const daySlots = daySlotsFor(today, state.tenant.openingHours, [], state.tenant.closesNextDay)
  const bookings = useMemo(() => todayBookings(state, nowMs), [state, nowMs])
  return (
    <>
      <HoyHeaderSlot dateLabel={labels.medium} shortDateLabel={labels.short} />
      <h1 className="sr-only">Hoy</h1>
      <HoyShell
        bookings={bookings}
        earlier={{ bookings: [], count: 0, pendingCents: 0 }}
        courts={courtsOf(state)}
        daySlots={daySlots}
        dayIsClosed={daySlots.length === 0}
        canManageCourts={false}
        serverNowMs={nowMs}
        cancellationPolicyHours={state.tenant.cancellationHoursBefore}
        actions={actions.slotPanel}
        canteen={state.products.length > 0 ? actions.bookingCanteen : undefined}
      />
    </>
  )
}

function GridTab({
  state,
  actions,
  date,
  onDate,
  nowMs,
}: {
  state: DemoState
  actions: DemoActions
  date: string
  onDate: (date: string) => void
  nowMs: number
}) {
  const bookings = useMemo(() => gridBookings(state, date), [state, date])
  const canteen = state.products.length > 0 ? actions.bookingCanteen : null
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
        cancellationPolicyHours={state.tenant.cancellationHoursBefore}
      />
    )
  return (
    // La grilla resuelve su propio scroll: necesita un alto fijo, como en el panel.
    <div className="flex h-[calc(100dvh-3rem-3.75rem-6rem)] min-h-[420px] flex-col">
      <BookingGrid
        courts={state.courts}
        initialBookings={bookings}
        controlledBookings={bookings}
        date={date}
        onNavigateDate={onDate}
        tenantId={state.tenant.id}
        openingHours={state.tenant.openingHours}
        closedDates={[]}
        closesNextDay={state.tenant.closesNextDay}
        action={actions.createBooking}
        createAbonadoAction={actions.createAbonado}
        slotPanelActions={actions.slotPanel}
        renderCanteenDialog={renderCanteenDialog}
        renderChargeModal={renderChargeModal}
        renderStoryDialog={({ onClose }) => (
          <StoryShareDialog
            slug={state.tenant.slug}
            bookingAdvanceDays={state.tenant.bookingAdvanceDays}
            onClose={onClose}
            source={{
              tenant: state.tenant,
              day: (day) => dayAvailability(state, day, nowMs),
            }}
          />
        )}
      />
    </div>
  )
}

function CajaTab({ state, today }: { state: DemoState; today: string }) {
  const labels = dayLabelsArt(today)
  const rows = cashFlowList(state, today)
  return (
    <Section>
      <h1 className="sr-only">Caja</h1>
      <NightSummary heading={`Hoy, ${labels.medium}`} summary={daySummary(state, today)} />
      <NightLedger
        rows={rows.map(toLedgerRow)}
        total={rows.length}
        emptyTitle="Todavía no entró plata hoy"
        emptyDescription="Cuando cobres un turno o vendas algo, aparece acá."
      />
    </Section>
  )
}

function Section({ children }: { children: ReactNode }) {
  return <div className="space-y-4">{children}</div>
}
