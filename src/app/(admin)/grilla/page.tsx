import { redirect } from 'next/navigation'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { getStoryShareAdvanceDays } from '@/modules/tenants/public.service'
import {
  SETTINGS_ADMIN_ONLY_NOTICE,
  SETTINGS_ADMIN_ONLY_NOTICE_TITLE,
  SETTINGS_ADMIN_ONLY_NOTICE_DESCRIPTION,
} from '@/modules/staff/roles'
import { withTenantContext } from '@/shared/db/client'
import { listCourts } from '@/modules/courts/court.service'
import { safeDateParam } from '@/shared/validation/calendar-date'
import type { GridBooking } from '@/components/booking/BookingGrid'
import { GrillaView } from './GrillaView'
import { GrillaTabs } from './GrillaTabs'
import { GrillaViewSwitch } from './GrillaViewSwitch'
import { addDays } from '@/lib/booking/grid-cells'
import { trackStoryExportAction } from './actions'
import { SettingsAccessNotice } from '@/app/(admin)/settings/SettingsAccessNotice'
import {
  createBookingAction,
  createMultiDateEventAction,
  createDayBlockAction,
  settleBookingsBatchAction,
  voidSettlementAction,
  getSettlementVoidScopeAction,
  checkSlotAvailabilityAction,
  searchBookingPlayersAction,
  addBookingChargeAction,
  completeAndChargeBookingAction,
  confirmDepositPaymentAction,
  markNoShowAction,
  revertNoShowAction,
  listRescheduleSlotsAction,
  rescheduleBookingAction,
  cancelBookingAction,
  releaseBlockAction,
  editBookingAction,
  listBookingChargesAction,
  voidBookingChargeAction,
} from '@/app/(admin)/reservas/actions'
import {
  closeMatchCallAction,
  getMatchCallDetailAction,
  publishMatchCallAction,
  trackMatchCallShareAction,
} from '@/app/(admin)/grilla/match-call-actions'
import { isMatchCallsEnabled } from '@/modules/match-calls/match-call.flags'
import { getBookingEditDetailAction } from '@/app/(admin)/reservas/edit-detail-actions'
import {
  createAbonadoAction,
  settleAbonadoPeriodAction,
  getAbonadoBillingOverviewAction,
} from '@/app/(admin)/abonados/actions'
import {
  chargeDebtAction,
  undoWriteOffAction,
  writeOffBookingAction,
} from '@/app/(admin)/caja/deudas/actions'
import {
  cancelTabAction,
  createTabAction,
  listBookingConsumosAction,
  listCanteenForBookingAction,
  settleTabAction,
} from '@/app/(admin)/caja/cantina/actions'
import { listCourtRangeGridBookings, listDayGridBookings } from '@/app/(admin)/reservas/queries'
import { nightCutoffMins, operatingDateOf } from '@/shared/time/operating-day'
import { DEFAULT_CANCELLATION_HOURS_BEFORE } from '@/shared/constants'

export default async function GrillaPage(props: {
  searchParams: Promise<{ date?: string; notice?: string; view?: string; court?: string }>
}) {
  const searchParams = await props.searchParams
  // `/onboarding` y no `/login` en el rechazo: es el destino que esta página ya
  // tenía para "sin complejo resuelto" y se preserva tal cual.
  const auth = await requireOperatorStaff({ allowReadOnly: true })
  if (!auth.ok) redirect(auth.reason === 'plan' ? '/reactivar' : '/onboarding')
  const { tenant } = auth

  // Sin `?date` abre en la noche que se está trabajando, no en el día del
  // calendario: igual que Hoy y Caja.
  const today = operatingDateOf(
    new Date(),
    nightCutoffMins(tenant.openingHours, tenant.closesNextDay),
  )
  const dateStr = safeDateParam(searchParams.date, today)

  // H163: `?notice=` viene del rebote de settings/layout.tsx cuando un
  // manager entra a Configuración. Único código soportado por ahora — si
  // aparece otro motivo de rebote con aviso, se suma acá.
  const showAdminOnlyNotice = searchParams.notice === SETTINGS_ADMIN_ONLY_NOTICE

  // Vista por semana (`?view=week&court=<id>`): UNA cancha, siete días. La cancha
  // sale del link si es una de las del complejo; si no, la primera en línea.
  const wantsWeek = searchParams.view === 'week'
  // La semana arranca en el día elegido (hoy, si no vino fecha), no en el lunes (G5).
  const weekStart = dateStr

  const [{ courts, dayBookings, weekCourt }, storyDays, matchCallsEnabled] = await Promise.all([
    withTenantContext(tenant.id, async (tx) => {
      const courtList = await listCourts(tenant.id, tx)
      const weekCourt = wantsWeek
        ? (courtList.find((c) => c.id === searchParams.court) ??
          courtList.find((c) => c.status === 'online') ??
          courtList[0])
        : undefined
      const bookingRows = weekCourt
        ? await listCourtRangeGridBookings(
            tenant.id,
            weekCourt.id,
            weekStart,
            addDays(weekStart, 6),
            tx,
          )
        : await listDayGridBookings(tenant.id, dateStr, tx)
      return { courts: courtList, dayBookings: bookingRows, weekCourt }
    }),
    getStoryShareAdvanceDays(tenant),
    isMatchCallsEnabled(),
  ])
  // Cancha que ofrece el selector aunque se esté mirando el día (para pasar a la semana).
  const switchCourtId =
    weekCourt?.id ?? courts.find((c) => c.status === 'online')?.id ?? courts[0]?.id

  // El loader compartido con Hoy trae también los instantes físicos del turno:
  // desde el paso 3 (docs/producto/reservas-y-grilla.md) la Grilla
  // los necesita para abrir el mismo modal de cobro de Hoy, con el mismo
  // mapeo a milisegundos que dashboard/page.tsx.
  const initialBookings: GridBooking[] = dayBookings.map(({ startsAt, endsAt, ...booking }) => ({
    ...booking,
    startsAtMs: startsAt.getTime(),
    endsAtMs: endsAt.getTime(),
  }))

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-4 h-full">
      <SettingsAccessNotice
        title={showAdminOnlyNotice ? SETTINGS_ADMIN_ONLY_NOTICE_TITLE : undefined}
        description={showAdminOnlyNotice ? SETTINGS_ADMIN_ONLY_NOTICE_DESCRIPTION : undefined}
      />
      <GrillaTabs active={weekCourt ? 'week' : 'day'} date={dateStr} courtId={switchCourtId} />
      {switchCourtId && (
        <GrillaViewSwitch
          view={weekCourt ? 'week' : 'day'}
          date={dateStr}
          courtId={switchCourtId}
          courts={courts.map((c) => ({ id: c.id, name: c.name }))}
        />
      )}
      <GrillaView
        key={weekCourt ? `week:${weekCourt.id}:${weekStart}` : dateStr}
        week={weekCourt ? { court: weekCourt } : undefined}
        courts={courts}
        initialBookings={initialBookings}
        date={dateStr}
        tenantId={tenant.id}
        openingHours={tenant.openingHours}
        closedDates={tenant.closedDates ?? []}
        closesNextDay={tenant.closesNextDay}
        cancellationPolicyHours={
          tenant.settings.cancellation_policy?.hours_before ?? DEFAULT_CANCELLATION_HOURS_BEFORE
        }
        lateCancelHours={tenant.settings.late_cancel_hours ?? 0}
        action={createBookingAction}
        createAbonadoAction={createAbonadoAction}
        createMultiDateEventAction={createMultiDateEventAction}
        createDayBlockAction={createDayBlockAction}
        checkAvailabilityAction={checkSlotAvailabilityAction}
        searchPlayersAction={searchBookingPlayersAction}
        slotPanelActions={{
          matchCall: matchCallsEnabled
            ? {
                getDetailAction: getMatchCallDetailAction,
                publishAction: publishMatchCallAction,
                closeAction: closeMatchCallAction,
                trackShareAction: trackMatchCallShareAction,
              }
            : undefined,
          chargeDebtAction,
          writeOffBookingAction,
          undoWriteOffAction,
          completeAndChargeBookingAction,
          addBookingChargeAction,
          confirmDepositPaymentAction,
          markNoShowAction,
          revertNoShowAction,
          listRescheduleSlotsAction,
          rescheduleBookingAction,
          listBookingConsumosAction,
          settleTabAction,
          cancelTabAction,
          listBookingChargesAction,
          voidBookingChargeAction,
          cancelBookingAction,
          releaseBlockAction,
          editBookingAction,
          getBookingEditDetailAction,
          settleBookingsBatchAction,
          voidSettlementAction,
          getSettlementVoidScopeAction,
          settleAbonadoPeriodAction,
          getAbonadoBillingOverviewAction,
        }}
        storyShare={
          storyDays === null
            ? undefined
            : {
                slug: tenant.slug,
                bookingAdvanceDays: storyDays,
                trackAction: trackStoryExportAction,
              }
        }
        canteen={{
          listCatalogAction: listCanteenForBookingAction,
          createTabAction,
        }}
      />
    </div>
  )
}
