import { redirect } from 'next/navigation'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { getStoryShareAdvanceDays } from '@/modules/tenants/public.service'
import { withTenantContext } from '@/shared/db/client'
import { nightCutoffMins, operatingDateOf } from '@/shared/time/operating-day'
import { addDays, artTodayStr } from '@/shared/dates/art'
import { navidadGreeting } from '@/shared/season/navidad'
import { SantaHat } from '@/components/season/santa-hat'
import { daySlotsFor } from '@/lib/dashboard/day-bookings'
import { dayLabelsArt } from '@/lib/dashboard/day-labels'
import { getHoyData } from '@/modules/home/home.service'
import { listCourts } from '@/modules/courts/court.service'
import { OnboardingChecklist } from '@/components/dashboard/onboarding-checklist'
import { DashboardTour } from '@/components/dashboard/dashboard-tour'
import { WhileYouWereAway } from '@/components/dashboard/WhileYouWereAway'
import { NeedsAttention } from '@/components/dashboard/NeedsAttention'
import { ReferralShareBanner } from '@/components/dashboard/ReferralShareBanner'
import { shouldShowReferralBanner } from '@/lib/dashboard/referral-banner'
import { absoluteUrl } from '@/lib/seo/metadata'
import { DEFAULT_CANCELLATION_HOURS_BEFORE } from '@/shared/constants'
import { listDayGridBookings, listUnpaidGridBookingsBefore } from '@/app/(admin)/reservas/queries'
import { mediumDateLabel } from '@/app/(admin)/caja/caja-lib'
import {
  addBookingChargeAction,
  cancelBookingAction,
  completeAndChargeBookingAction,
  confirmDepositPaymentAction,
  editBookingAction,
  getSettlementVoidScopeAction,
  listRescheduleSlotsAction,
  markNoShowAction,
  releaseBlockAction,
  rescheduleBookingAction,
  revertNoShowAction,
  settleBookingsBatchAction,
  voidSettlementAction,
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
  settleAbonadoPeriodAction,
  getAbonadoBillingOverviewAction,
} from '@/app/(admin)/abonados/actions'
import {
  chargeDebtAction,
  undoWriteOffAction,
  writeOffBookingAction,
} from '@/app/(admin)/caja/deudas/actions'
import { trackStoryExportAction } from '@/app/(admin)/grilla/actions'
import {
  cancelTabAction,
  createTabAction,
  listBookingConsumosAction,
  listCanteenForBookingAction,
  settleTabAction,
} from '@/app/(admin)/caja/cantina/actions'
import { HoyHeaderSlot } from './HoyHeaderSlot'
import { HoyShell } from './_components/HoyShell'
import { FreeTurnsShareCard } from './_components/FreeTurnsShareCard'
import { getChecklistState, getTenantReferralCode } from './queries'
import {
  markPublicLinkSharedAction,
  markTourSeenAction,
  markChecklistDismissedAction,
  markReferralBannerDismissedAction,
} from './actions'

/** Fecha del día operativo en formato medio §8.3, "mié 2 de julio", y corta, "mié 2 jul", para
 * el teléfono (nunca ISO ni coma). Armado por partes: el string completo del
 * locale varía entre versiones de ICU (coma, "de" incluido o no, "sept." con
 * punto) y acá el formato es contrato de diseño. */
/**
 * Cuántos turnos no cobrados de días anteriores baja Hoy. El total y la cantidad
 * se cuentan sobre todos; la lista es para cobrar, y más allá de esto el resto
 * está en Caja › Cuentas.
 */
const EARLIER_UNPAID_LIMIT = 50

export default async function DashboardPage() {
  // B10 — `requireOperatorStaff` y no `requireAdminStaff`: `requireAdminStaff`
  // rebota al manager A `/dashboard`, que es ESTA página, así que sería un loop
  // de redirects. El guard operator deja pasar a los dos y devuelve el rol ya
  // leído, que es lo que hace falta para decidir qué bloques ve cada uno.
  const auth = await requireOperatorStaff({ allowReadOnly: true })
  if (!auth.ok) redirect(auth.reason === 'plan' ? '/reactivar' : '/login')
  const { tenant, role } = auth

  // Hoy es la pantalla del mostrador y la ve también el Encargado (decisión del
  // dueño, 2026-09-19: docs/producto/caja-y-cantina.md). Antes
  // era solo del admin (D5) y el manager rebotaba a /grilla. Lo que sigue siendo
  // solo del dueño es la configuración: el checklist de arranque y el tour.
  const isAdmin = role === 'admin'
  const wantsChecklist = isAdmin && !tenant.settings.checklist_dismissed_at

  const cutoffMins = nightCutoffMins(tenant.openingHours, tenant.closesNextDay)
  // Un solo reloj para todo el render: el día operativo y el "hace N min" de
  // cada alerta tienen que salir del mismo instante, o una alerta creada entre
  // las dos lecturas se dibuja con un relativo negativo.
  const now = new Date()
  const date = operatingDateOf(now, cutoffMins)
  // Navidad 2026: saludo de TurnoGol el 24, 25 y 31/12 y el 1/1 (día de calendario, no operativo).
  const greeting = navidadGreeting(artTodayStr())

  // El código de referido se pide solo cuando podría mostrarse: rol y descarte
  // ya se saben sin ir a la base (mismo criterio que `wantsChecklist`), así que
  // solo falta el código para decidir del todo.
  const wantsReferralCode = isAdmin && !tenant.settings.referral_banner_dismissed_at

  const [
    { data, courts, dayBookings, earlierUnpaid },
    checklistState,
    referralCode,
    storyDays,
    matchCallsEnabled,
  ] = await Promise.all([
    withTenantContext(tenant.id, async (tx) => {
      // La cola de cobro sale del MISMO loader que la Grilla (`listDayGridBookings`):
      // el "falta cobrar" de cada fila es el número de la Grilla, del detalle y de Caja.
      const [hoy, courtRows, bookingRows, earlierRows] = await Promise.all([
        getHoyData(tenant.id, tx, {
          date,
          cutoffMins,
          openingHours: tenant.openingHours,
          closedDates: tenant.closedDates,
          closesNextDay: tenant.closesNextDay,
          mpDisconnectedAt: tenant.mpDisconnectedAt,
        }),
        listCourts(tenant.id, tx),
        listDayGridBookings(tenant.id, date, tx),
        // Lo que se jugó en días anteriores y nadie cobró, con el mismo cálculo de
        // saldo que Caja › Cuentas: Hoy lo muestra debajo de "Cobrar ahora".
        listUnpaidGridBookingsBefore(tenant.id, date, tx, {
          limit: EARLIER_UNPAID_LIMIT,
          now,
        }),
      ])
      return {
        data: hoy,
        courts: courtRows,
        dayBookings: bookingRows,
        earlierUnpaid: earlierRows,
      }
    }),
    // El checklist de arranque es solo del dueño: al Encargado no se le pagan sus queries.
    // Y si el dueño ya lo descartó tampoco: Hoy se refresca cada minuto y no tiene
    // sentido consultar siete pasos para no dibujarlos.
    wantsChecklist ? getChecklistState(tenant, tenant.settings, !!tenant.mpConnectedAt) : null,
    wantsReferralCode ? getTenantReferralCode(tenant.id) : null,
    getStoryShareAdvanceDays(tenant),
    isMatchCallsEnabled(),
  ])

  // Todos los pasos de la checklist, no solo 2 de 7 (bug: antes el complejo
  // podía dar "por terminado" el onboarding con canchas/horarios sin cargar).
  const allDone = checklistState === null || Object.values(checklistState).every(Boolean)
  const showChecklist = wantsChecklist && !allDone
  const showTour =
    isAdmin && tenant.settings.onboarding_completed === true && !tenant.settings.admin_tour_seen_at
  const showReferralBanner = shouldShowReferralBanner({
    role,
    referralCode,
    dismissedAt: tenant.settings.referral_banner_dismissed_at,
  })

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? ''
  const { whileYouWereAway, needsAttention } = data

  // `dayIsClosed` se recalcula acá (función pura, sin DB) porque getHoyData no
  // distingue "día cerrado" de "0 disponible": los dos casos llegan con
  // `available = 0` y se leen distinto en pantalla.
  const daySlots = daySlotsFor(
    date,
    tenant.openingHours,
    tenant.closedDates ?? [],
    tenant.closesNextDay,
  )
  const dayIsClosed = daySlots.length === 0

  // Lo que baja al cliente: canchas sin fotos ni datos de más, y los turnos con
  // sus instantes físicos en milisegundos (fuente de "ya terminó").
  const hoyCourts = courts.map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    capacity: c.capacity,
    pricing: c.pricing,
  }))
  // El rótulo nombra el día cuyos turnos se muestran, no el del calendario.
  const today = dayLabelsArt(date)
  const hoyBookings = dayBookings.map(({ startsAt, endsAt, ...booking }) => ({
    ...booking,
    startsAtMs: startsAt.getTime(),
    endsAtMs: endsAt.getTime(),
  }))
  // El día de cada turno no cobrado, escrito para la pantalla: "ayer" o "lun 22
  // de septiembre" (nunca la fecha ISO).
  const yesterday = addDays(date, -1)
  const earlier = {
    bookings: earlierUnpaid.bookings.map(({ startsAt, endsAt, ...booking }) => ({
      ...booking,
      startsAtMs: startsAt.getTime(),
      endsAtMs: endsAt.getTime(),
      dayLabel: booking.date === yesterday ? 'ayer' : mediumDateLabel(booking.date),
    })),
    count: earlierUnpaid.count,
    pendingCents: earlierUnpaid.pendingCents,
  }

  return (
    // Una sola columna a todo el ancho (2026-09-25): la venta dejó de ser una columna
    // fija a la derecha y pasó a un modal que abre "Vender" o la tecla V (desde
    // 2026-10-26 el modal vive en el layout del panel).
    <div className="min-w-0 space-y-3 lg:space-y-4">
      {showTour && <DashboardTour action={markTourSeenAction} />}

      {/* La banda `PageHeader` se fue (rediseño 2026-09-12): el riel ya dice
          "Hoy" y la fecha cuelga del hueco de la barra superior, que es la
          regla del armazón desde MASTER §6.8 y lo que ya hicieron la Grilla y
          Configuración. En 375px eso devuelve ~110px a la primera pantalla.
          El `<h1>` sigue existiendo para lectores de pantalla y para el
          esquema de encabezados: lo que se eliminó es la FILA, no el título. */}
      <HoyHeaderSlot dateLabel={today.medium} shortDateLabel={today.short} />
      <h1 className="sr-only">Hoy</h1>

      {/* Navidad 2026 (`src/shared/season/navidad.ts`): una línea, sin verde ni banner, para no
          competir con lo que hay que cobrar. `season-only`: la apaga también la cookie. */}
      {greeting && (
        <p className="season-only flex items-center gap-2 text-sm text-muted-foreground">
          <SantaHat className="h-4 w-auto shrink-0" />
          {greeting}
        </p>
      )}

      {/* ORDEN (rediseño 2026-09-12): lo que exige acción va primero y siempre
          en el mismo lugar. Antes las alertas quedaban entre dos bloques de
          lectura —lo crítico en el medio, justo lo que MASTER §9 (serial
          position) dice que no—, así que a las 17:00, con el cliente parado en
          el mostrador, el botón de cobrar aparecía después de scrollear el
          tablero entero. Sin alertas no hay bloque (2026-09-24): el tablero
          arranca en el primer renglón. */}
      {needsAttention.length > 0 && (
        <div className="card-entrance">
          <NeedsAttention items={needsAttention} nowMs={now.getTime()} isAdmin={isAdmin} />
        </div>
      )}

      {/* Aviso de referidos (R1/R2, docs/producto/vendedores-y-referidos.md): discreto,
          nunca más prominente que NeedsAttention ni "Cobrar ahora" — por eso va DESPUÉS
          de lo urgente y no desplaza el tablero. */}
      {showReferralBanner && referralCode && (
        <div className="card-entrance">
          <ReferralShareBanner
            url={absoluteUrl(`/r/${referralCode}`)}
            tenantName={tenant.name}
            dismissAction={markReferralBannerDismissedAction}
          />
        </div>
      )}

      {/* Rediseño 2026-09-25 (docs/producto/caja-y-cantina.md): Hoy
          ya no muestra todos los turnos del día ni la ocupación. Muestra lo que
          hay que COBRAR: los turnos a los que les llegó la hora y no se cobraron
          ("Cobrar ahora") y lo que quedó sin cobrar de días anteriores. Lo que
          viene aparece solo cuando no hay nada para cobrar; el día entero está en
          la Grilla. */}
      <div className="card-entrance" style={{ animationDelay: '60ms' }}>
        <HoyShell
          bookings={hoyBookings}
          earlier={earlier}
          courts={hoyCourts}
          daySlots={daySlots}
          dayIsClosed={dayIsClosed}
          // Solo el dueño puede activar canchas (Configuración es suya).
          canManageCourts={isAdmin}
          serverNowMs={now.getTime()}
          cancellationPolicyHours={
            tenant.settings.cancellation_policy?.hours_before ?? DEFAULT_CANCELLATION_HOURS_BEFORE
          }
          lateCancelHours={tenant.settings.late_cancel_hours ?? 0}
          actions={{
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
            cancelBookingAction,
            releaseBlockAction,
            editBookingAction,
            getBookingEditDetailAction,
            settleBookingsBatchAction,
            voidSettlementAction,
            getSettlementVoidScopeAction,
            settleAbonadoPeriodAction,
            getAbonadoBillingOverviewAction,
            // Consumos anotados al turno: el cobro de "Todo junto" los suma.
            listBookingConsumosAction,
            settleTabAction,
            cancelTabAction,
            listBookingChargesAction,
            voidBookingChargeAction,
          }}
          // La cantina de un turno: desde el modal se anota un consumo al turno. Las
          // acciones toman `unknown` y validan con Zod: el `bookingId` viaja en el input.
          canteen={{
            listCatalogAction: listCanteenForBookingAction,
            createTabAction,
          }}
        />
      </div>

      {/* Los turnos libres de hoy con su imagen para la historia (2026-12-01): un
          renglón propio debajo de lo que hay que cobrar, en vez del botón flotante
          que tapaba los montos. Sin canchas online, o si la ficha no muestra
          horarios, no hay nada que compartir, y la tarjeta misma no se dibuja si
          no queda ningún turno libre. */}
      {storyDays !== null && hoyCourts.some((court) => court.status === 'online') && (
        <div className="card-entrance" style={{ animationDelay: '90ms' }}>
          <FreeTurnsShareCard
            slug={tenant.slug}
            bookingAdvanceDays={storyDays}
            trackAction={trackStoryExportAction}
            refreshKey={now.getTime()}
          />
        </div>
      )}

      {/* La checklist de arranque va DEBAJO del tablero (decisión del dueño,
          2026-09-24): el encargado entra con el usuario del dueño, así que arriba
          le ocupaba 240 px de la notebook del mostrador todas las noches. Lo de
          cada mes no le gana el lugar a lo de cada minuto (principio 1 de
          PRODUCT.md); el dueño la sigue viendo al bajar. */}
      {showChecklist && checklistState && (
        <div className="card-entrance" style={{ animationDelay: '120ms' }}>
          <OnboardingChecklist
            state={checklistState}
            tenantSlug={tenant.slug}
            appUrl={appUrl}
            action={markPublicLinkSharedAction}
            onDismiss={markChecklistDismissedAction}
            staffRole={role}
            bookingIntake={tenant.settings.booking_intake}
            hasFixedTeams={tenant.settings.has_fixed_teams === true}
          />
        </div>
      )}

      {/* Sin novedades no hay bloque (2026-09-24): "Nada nuevo desde la última
          vez" ocupaba una tarjeta entera todas las noches para no decir nada. */}
      {whileYouWereAway.length > 0 && (
        <div className="card-entrance" style={{ animationDelay: '180ms' }}>
          <WhileYouWereAway items={whileYouWereAway} />
        </div>
      )}
    </div>
  )
}
