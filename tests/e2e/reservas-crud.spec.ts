/**
 * E2E — Reservas CRUD (audit T5, fase F04)
 *
 * Happy path + 3 edge cases for the admin reservas UI:
 *   #1  Happy — complete: INSERT a past confirmed booking → detail → "Marcar completada" → status = completed
 *   #2  Edge — cancel with paid deposit: INSERT confirmed booking with deposit_status='paid' (cash) →
 *              detail → "Cancelar" → "¿Quién cancela?" + reason required → cancel → status = canceled
 *   #3  Edge — cancel blocked without reason: open cancel dialog → leave reason empty → confirm → error shown
 *   #4  Edge — no-show: INSERT confirmed past booking → detail → "Marcar ausente" → status = no_show
 *
 * NOTE: Live E2E execution requires a running Next.js dev/prod server + Supabase DB
 *       + `pnpm e2e:seed`. Delegated to CI; these specs typecheck locally.
 */

import { test, expect } from './fixtures'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { bookingInstants } from './_helpers/booking-instants'

// ── Seeded E2E constants (matches scripts/seed-e2e.ts) ──────────────────────
const TENANT_ID = '00000000-0000-4000-8000-000000000001'
const COURT_ID = '00000000-0000-4000-8000-000000000010'
const STAFF_USER_ID = '00000000-0000-4000-8000-000000000003'

// Use a well-known past date for bookings that need to be "in the past" (complete/no-show).
// This avoids collisions with "today" data and the grilla-realtime test which uses TARGET_DATE (tomorrow).
const PAST_DATE = '2020-06-15'

// Use a far-future date for a booking that should remain active (cancel test).
// Well separated from grilla-realtime's TARGET_DATE (tomorrow).
const FUTURE_DATE = '2099-12-20'

// ── Service-role client factory ──────────────────────────────────────────────
function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required for E2E reservas tests',
    )
  }
  return createClient(url, key, { auth: { persistSession: false } })
}

type InsertBookingOpts = {
  id: string
  date: string
  timeStart: string
  timeEnd: string
  status?: string
  depositStatus?: string
  depositAmount?: number
  paymentMethod?: string | null
}

// Service-role booking INSERT — bypasses RLS.
// NOT NULL columns: id, tenant_id, court_id, date, time_start, time_end, type, status,
//   price_snapshot, deposit_amount, deposit_status, created_by_staff.
async function insertBooking(
  supabase: ReturnType<typeof makeServiceClient>,
  opts: InsertBookingOpts,
): Promise<void> {
  const { error } = await supabase.from('bookings').insert({
    id: opts.id,
    tenant_id: TENANT_ID,
    court_id: COURT_ID,
    date: opts.date,
    time_start: `${opts.timeStart}:00`,
    time_end: `${opts.timeEnd}:00`,
    // NOT NULL desde el refactor de instantes físicos (ver _helpers/booking-instants.ts).
    ...bookingInstants({ date: opts.date, timeStart: opts.timeStart, timeEnd: opts.timeEnd }),
    type: 'spontaneous',
    status: opts.status ?? 'confirmed',
    price_snapshot: 10000,
    deposit_amount: opts.depositAmount ?? 0,
    deposit_status: opts.depositStatus ?? 'not_required',
    payment_method: opts.paymentMethod ?? null,
    guest_name: 'E2E Reservas Guest',
    guest_phone: '+5491100000000',
    created_by_staff: STAFF_USER_ID,
  })
  if (error) throw new Error(`Service-role booking INSERT failed: ${error.message}`)
}

/**
 * Borra el booking Y todo lo que lo referencia, en orden hijos→padres.
 *
 * El `DELETE FROM bookings` pelado que había acá **fallaba en silencio para el
 * test siguiente**: `cash_flows.booking_id` es una FK sin `ON DELETE`
 * (`004_isolated_tables.sql:367` → RESTRICT), y el test de "Confirmar pago
 * inline" dispara `confirmDepositPaymentAction`, que inserta la fila de la seña
 * en `cash_flows`. El DELETE del `finally` explotaba, el booking quedaba vivo, y
 * la corrida siguiente chocaba contra el exclusion constraint de la cancha. Esa
 * es la cascada de "datos locales sucios" que venía haciendo flakear al spec
 * entero.
 *
 * `payments` va con el mismo criterio que `cleanupBookingsByIds`
 * (`_helpers/booking-seed.ts`): desenganchar `bookings.payment_id` primero,
 * porque la FK es circular.
 */
async function deleteBooking(
  supabase: ReturnType<typeof makeServiceClient>,
  id: string,
): Promise<void> {
  const cash = await supabase.from('cash_flows').delete().eq('booking_id', id)
  if (cash.error) throw new Error(`Cleanup cash_flows failed: ${cash.error.message}`)

  const unlink = await supabase.from('bookings').update({ payment_id: null }).eq('id', id)
  if (unlink.error) throw new Error(`Cleanup unlink payment failed: ${unlink.error.message}`)

  const pay = await supabase.from('payments').delete().eq('booking_id', id)
  if (pay.error) throw new Error(`Cleanup payments failed: ${pay.error.message}`)

  const { error } = await supabase.from('bookings').delete().eq('id', id)
  if (error) throw new Error(`Cleanup DELETE failed: ${error.message}`)
}

// ════════════════════════════════════════════════════════════════════════════
// TEST 1 — Happy: mark booking as completed
// ════════════════════════════════════════════════════════════════════════════
test.describe('reservas — happy: mark completed', () => {
  test('INSERT past confirmed booking → detail → Marcar completada → shows Completada status', async ({
    browser,
    adminStorageState,
  }) => {
    const supabase = makeServiceClient()
    const bookingId = randomUUID()

    const context = await browser.newContext()
    try {
      await context.addCookies(JSON.parse(adminStorageState).cookies)
      const page = await context.newPage()

      // Insert a confirmed booking in the past (time_end is past → completeBooking allowed).
      await insertBooking(supabase, {
        id: bookingId,
        date: PAST_DATE,
        timeStart: '10:00',
        timeEnd: '11:00',
      })

      // Navigate to the booking detail page.
      await page.goto(`/reservas/${bookingId}`)
      await expect(page.getByRole('heading', { name: 'Detalle de la reserva' })).toBeVisible({
        timeout: 15_000,
      })

      // The booking must be confirmed for the action buttons to appear.
      await expect(page.getByText('Confirmada')).toBeVisible()

      // "Marcar completada" ya NO completa de una: abre `CompleteBookingDialog`
      // (solo cambio de estado, sin cobro — el cobro se mudó a "Cobros de
      // turno"). Este test venía midiendo el flujo viejo y fallaba esperando
      // el badge que nunca llegaba — no era un flake, era un contrato
      // desactualizado.
      await page.getByRole('button', { name: 'Marcar completada' }).click()
      await expect(page.getByRole('heading', { name: 'Completar turno' })).toBeVisible({
        timeout: 15_000,
      })

      // El label del submit depende de si queda saldo: con `price_snapshot`
      // 10000 y sin seña queda deuda, pero el regex cubre las dos variantes
      // para no atarse a esa aritmética.
      await page.getByRole('button', { name: /^Completar( con deuda)?$/ }).click()

      // After router.refresh() the status badge should update to "Jugada" (§8.5).
      await expect(page.getByText('Jugada')).toBeVisible({ timeout: 15_000 })

      // Sin seña y sin cobrar nada más, el turno completado queda con saldo
      // pendiente: al lado del badge "Jugada" aparece la píldora "No cobrado"
      // (slot-visual.ts, tono `destructive` desde el 2026-09-25).
      await expect(page.getByText('No cobrado')).toBeVisible()

      // The action buttons must disappear (BookingActions returns null when status != 'confirmed').
      await expect(page.getByRole('button', { name: 'Marcar completada' })).not.toBeVisible()
    } finally {
      await context.close()
      await deleteBooking(supabase, bookingId)
    }
  })
})

// ════════════════════════════════════════════════════════════════════════════
// TEST 2 — Edge: cancel with paid cash deposit shows refund radios
// ════════════════════════════════════════════════════════════════════════════
test.describe('reservas — edge: cancel with paid deposit', () => {
  test('INSERT confirmed booking with cash deposit → "Cancelar" → refund radios visible → cancel with reason → canceled status @critical', async ({
    browser,
    adminStorageState,
  }) => {
    const supabase = makeServiceClient()
    const bookingId = randomUUID()

    const context = await browser.newContext()
    try {
      await context.addCookies(JSON.parse(adminStorageState).cookies)
      const page = await context.newPage()

      // cash payment_method → no real MercadoPago call on refund.
      await insertBooking(supabase, {
        id: bookingId,
        date: FUTURE_DATE,
        timeStart: '14:00',
        timeEnd: '15:00',
        depositStatus: 'paid',
        depositAmount: 50000, // 500 ARS in centavos
        paymentMethod: 'cash',
      })

      await page.goto(`/reservas/${bookingId}`)
      await expect(page.getByRole('heading', { name: 'Detalle de la reserva' })).toBeVisible({
        timeout: 15_000,
      })

      // Open the cancel dialog.
      await page.getByRole('button', { name: 'Cancelar' }).click()

      // ConfirmDialog should open with title "Cancelar reserva".
      // Use heading role: the dialog also contains a confirm button labelled
      // "Cancelar reserva", so getByText would resolve 2 elements (strict mode).
      await expect(page.getByRole('dialog')).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Cancelar reserva' })).toBeVisible()

      // "¿Quién cancela?" radios must be shown — Tarea #3: el motivo decide el
      // reembolso, ya no hay radios Sin/Con reembolso.
      await expect(page.getByText('¿Quién cancela?')).toBeVisible()
      await expect(
        page.getByRole('radio', { name: /El complejo necesita cancelar/i }),
      ).toBeVisible()
      await expect(page.getByRole('radio', { name: /El jugador pidió cancelar/i })).toBeVisible()

      // The reason picker must be present.
      await expect(page.getByRole('radio', { name: 'Llueve' })).toBeVisible()

      // Choose "jugador" — future date is well within any cancellation policy
      // window, so this refunds (cash → informational, not automatic). ENS-2:
      // the preview box is visible as soon as the dialog opens (default
      // preview under the "jugador" policy); picking a radio just refines
      // the copy (e.g. mentions the payment method once cancelType is set).
      await page.getByRole('radio', { name: /El jugador pidió cancelar/i }).click()

      // Refund preview text must mention the deposit amount.
      // Amount is 500 ARS — formatted as "$ 500" or similar by Intl.NumberFormat es-AR.
      // El aviso de atención de la devolución (`Notice`, avisos 2026-12-04).
      await expect(
        page.locator('[data-notice="warning"]').filter({ hasText: /queda para devolver/i }),
      ).toBeVisible()

      await page.getByRole('radio', { name: 'Llueve' }).click()
      await page.getByRole('button', { name: 'Cancelar reserva' }).click()

      // After success the dialog closes and status updates to Cancelada.
      // Use dd filter — getByText(/Cancelada/i) also matches the toast
      // ("Reserva cancelada") + aria-live announcement (strict mode).
      await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 10_000 })
      await expect(page.locator('dd').filter({ hasText: /Cancelada/i })).toBeVisible({
        timeout: 10_000,
      })

      // Action buttons must disappear.
      await expect(page.getByRole('button', { name: 'Cancelar' })).not.toBeVisible()
    } finally {
      await context.close()
      await deleteBooking(supabase, bookingId)
    }
  })
})

// ════════════════════════════════════════════════════════════════════════════
// TEST 3 — Edge: cancel blocked without reason
// ════════════════════════════════════════════════════════════════════════════
test.describe('reservas — edge: cancel blocked without reason', () => {
  test('INSERT confirmed booking → cancel dialog → empty reason → confirm → error shown, dialog stays open', async ({
    browser,
    adminStorageState,
  }) => {
    const supabase = makeServiceClient()
    // Use a distinct time slot to avoid exclusion constraint conflicts.
    const bookingId = randomUUID()

    const context = await browser.newContext()
    try {
      await context.addCookies(JSON.parse(adminStorageState).cookies)
      const page = await context.newPage()

      await insertBooking(supabase, {
        id: bookingId,
        date: FUTURE_DATE,
        timeStart: '16:00',
        timeEnd: '17:00',
      })

      await page.goto(`/reservas/${bookingId}`)
      await expect(page.getByRole('heading', { name: 'Detalle de la reserva' })).toBeVisible({
        timeout: 15_000,
      })

      // Open the cancel dialog.
      await page.getByRole('button', { name: 'Cancelar' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()

      // Pick "¿Quién cancela?" (required first) so the reason check below is
      // the one that actually trips — onConfirmCancel validates cancelType
      // before reason, and skipping it would surface a different error.
      await page.getByRole('radio', { name: /El complejo necesita cancelar/i }).click()

      // Leave the reason picker without a choice and click confirm.
      await page.getByRole('button', { name: 'Cancelar reserva' }).click()

      // Error message should appear (onConfirmCancel returns { success: false, error: 'Elegí por qué se cancela.' }).
      await expect(page.getByRole('alert')).toBeVisible({ timeout: 5_000 })
      await expect(page.getByRole('alert')).toContainText(/Elegí por qué se cancela/i)

      // Dialog must stay open — booking still confirmed.
      // Use heading role (dialog also has confirm button with same label).
      await expect(page.getByRole('dialog')).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Cancelar reserva' })).toBeVisible()
    } finally {
      await context.close()
      await deleteBooking(supabase, bookingId)
    }
  })
})

// ════════════════════════════════════════════════════════════════════════════
// TEST 4 — Edge: no-show
// ════════════════════════════════════════════════════════════════════════════
test.describe('reservas — edge: no-show', () => {
  test('INSERT past confirmed booking → "Marcar ausente" → confirm → status = Ausente', async ({
    browser,
    adminStorageState,
  }) => {
    const supabase = makeServiceClient()
    const bookingId = randomUUID()

    const context = await browser.newContext()
    try {
      await context.addCookies(JSON.parse(adminStorageState).cookies)
      const page = await context.newPage()

      // Insert a past booking (time in the past → no-show allowed by the service).
      await insertBooking(supabase, {
        id: bookingId,
        date: PAST_DATE,
        timeStart: '12:00',
        timeEnd: '13:00',
      })

      await page.goto(`/reservas/${bookingId}`)
      await expect(page.getByRole('heading', { name: 'Detalle de la reserva' })).toBeVisible({
        timeout: 15_000,
      })

      await expect(page.getByText('Confirmada')).toBeVisible()

      // Click "Marcar ausente" to open the no-show ConfirmDialog.
      await page.getByRole('button', { name: 'Marcar ausente' }).click()

      // Dialog title: "Marcar como ausente"
      await expect(page.getByRole('dialog')).toBeVisible()
      await expect(page.getByText('Marcar como ausente')).toBeVisible()

      // Confirm by clicking the dialog's confirm button "Marcar ausente".
      await page.getByRole('button', { name: 'Marcar ausente' }).last().click()

      // After router.refresh() the status badge should update to "Ausente".
      // Use the dd badge selector specifically: getByText('Ausente') also matches
      // the success toast ("Marcada como ausente", case-insensitive substring).
      await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 10_000 })
      await expect(page.locator('dd').filter({ hasText: 'Ausente' })).toBeVisible({
        timeout: 10_000,
      })

      // Action buttons must disappear (status != 'confirmed').
      await expect(page.getByRole('button', { name: 'Marcar ausente' })).not.toBeVisible()
    } finally {
      await context.close()
      await deleteBooking(supabase, bookingId)
    }
  })
})

// ════════════════════════════════════════════════════════════════════════════
// TEST 5 — Confirm deposit payment from the booking detail page
// ════════════════════════════════════════════════════════════════════════════
// Paso 3 (docs/decisions/2026-09-24-navegacion-panel.md): "Confirmar pago"
// era un botón por fila en /reservas (QuickActions, retirado); el mismo
// cobro ahora vive en la página del turno, como "Cobrar seña $X".
test.describe('reservas — cobrar seña desde el detalle del turno', () => {
  test('detalle del turno → "Cobrar seña $X" → badge Señada sin full reload @critical', async ({
    browser,
    adminStorageState,
  }) => {
    const supabase = makeServiceClient()
    const bookingId = randomUUID()

    // Today in ART (UTC-3, same formula as src/shared/dates/art.ts) so the
    // booking shows up in the default "Hoy" scope of /reservas.
    const todayArt = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)

    const context = await browser.newContext()
    try {
      await context.addCookies(JSON.parse(adminStorageState).cookies)
      const page = await context.newPage()

      // 06:00 is far from other seeds (grilla-realtime uses tomorrow; CRUD
      // tests use 2020/2099), avoiding the bookings exclusion constraint.
      await insertBooking(supabase, {
        id: bookingId,
        date: todayArt,
        timeStart: '06:00',
        timeEnd: '07:00',
        status: 'pending_payment',
        depositStatus: 'pending',
        depositAmount: 5000,
      })

      await page.goto(`/reservas/${bookingId}`)
      // El label de `pending_payment` lo manda `lib/booking/slot-visual.ts`,
      // fuente única de la grilla Y del listado; B15 (decisión v2 D1) lo
      // renombró y este assert quedó con el texto viejo, dejando el job de e2e
      // rojo cinco merges. El candado que lo caza ahora vive en
      // `tests/unit/slot-visual.test.ts` — no pegues acá el texto anterior, el
      // control negativo de ese candado verifica que no sobreviva en ningún spec.
      await expect(page.getByText('Esperando seña')).toBeVisible({ timeout: 15_000 })

      // Marker that survives RSC refreshes but dies on a full page load.
      await page.evaluate(() => {
        ;(window as unknown as Record<string, unknown>).__e2eNoReload = true
      })

      await page.getByRole('button', { name: /^Cobrar seña/ }).click()

      // El staff elige el medio de cobro (picker de método, Efectivo
      // preseleccionado) antes de confirmar — ya no es un click directo.
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('heading', { name: 'Cobrar seña' })).toBeVisible()
      await dialog.getByRole('button', { name: /^Cobrar \$/ }).click()

      // Tras la Server Action + router.refresh() la misma página re-renderiza
      // con el estado nuevo — sin navegación, sin reload.
      // "Señada" y no "Confirmada": confirmar el pago deja el booking en
      // `confirmed` + `deposit_status='paid'` (se verifica contra la DB unas
      // líneas más abajo), y desde el 2026-09-12 el listado distingue las dos.
      await expect(page.getByText('Señada')).toBeVisible({ timeout: 10_000 })
      await expect(page.getByText('Esperando seña')).not.toBeVisible()
      const marker = await page.evaluate(
        () => (window as unknown as Record<string, unknown>).__e2eNoReload,
      )
      expect(marker).toBe(true)

      // The deposit transition must have hit the DB (race-safe primitive).
      const { data } = await supabase
        .from('bookings')
        .select('status, deposit_status')
        .eq('id', bookingId)
        .single()
      expect(data?.status).toBe('confirmed')
      expect(data?.deposit_status).toBe('paid')
    } finally {
      await context.close()
      await deleteBooking(supabase, bookingId)
    }
  })
})
