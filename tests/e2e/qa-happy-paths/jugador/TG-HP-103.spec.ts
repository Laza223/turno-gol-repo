import { test, expect } from '../../fixtures'
import { writeEvidence } from '../_qa/evidence'
import { makeServiceClient, E2E_TENANT_ID, E2E_COURT_ID } from '../../_helpers/player-seed'
import { cleanupBookingsByIds, tomorrowDateIsoArt } from '../../_helpers/booking-seed'

/**
 * TG-HP-103 — Reserva online SIN seña (tenant Demo) → confirma instantáneo.
 * Rol: Jugador logueado (playerStorageState). Prereq: tenant Demo
 * (requires_deposit=false), slot libre cancha ...010, 13:00 mañana.
 * Evidence anchors: reservar/page.tsx:62-80,84-102,123-135 (validación, slot, métodos y pay),
 * ConfirmBookingButton.tsx:44-54, reservar/actions.ts:190-226,284-290,
 * booking.service.ts:415-437, BookingSuccessCard.tsx:52-54,60-63.
 */

const TENANT_SLUG = 'e2e-complejo-demo'
const TIME = '13:00'

function reservarUrl(date: string): string {
  return `/${TENANT_SLUG}/reservar?court=${E2E_COURT_ID}&date=${date}&time=${TIME}&dur=60`
}

test.describe('TG-HP-103 — Reserva online SIN seña → confirma instantáneo', () => {
  test('confirma de una, sin pasar por MP, y liquida en el complejo', async ({
    browser,
    playerStorageState,
  }) => {
    const date = tomorrowDateIsoArt()
    const ctx = await browser.newContext()
    await ctx.addCookies(JSON.parse(playerStorageState).cookies)
    const page = await ctx.newPage()
    const collectedIds: string[] = []

    try {
      await page.goto(reservarUrl(date))
      await expect(page.getByRole('heading', { name: 'Confirmá tu reserva' })).toBeVisible()

      // Sin seña (depositAmount=0): un solo botón "Reservar" (ya no hay selector de cómo se paga).
      const confirmBtn = page.getByRole('button', { name: 'Reservar' })
      await expect(confirmBtn).toBeVisible()
      await expect(confirmBtn).toBeEnabled()

      // Anti-doble-submit: el SubmitButton de ConfirmBookingButton se deshabilita mientras el
      // form está pendiente (`useFormStatus`, ui/submit-button.tsx) y dice "Procesando…" —
      // no se asertea el estado transitorio "Procesando…" en vivo: es un redirect() de
      // servidor real, y el resto de la suite (booking-flow.spec.ts) tampoco lo intenta
      // por lo rápido/inestable que es en dev. El comportamiento queda citado por código.
      await confirmBtn.click()

      // Debe redirigir directo a /exito, NUNCA pasar por /mock-mp (sin seña = sin MP).
      await expect(page).toHaveURL(/\/reserva\/[0-9a-f-]{36}\/exito/, { timeout: 15_000 })
      expect(page.url()).not.toContain('/mock-mp/')

      const m = /\/reserva\/([0-9a-f-]{36})\/exito/.exec(page.url())
      const bookingId = m?.[1]
      if (!bookingId) throw new Error('No se pudo extraer bookingId de la URL /exito')
      collectedIds.push(bookingId)

      await expect(page.getByRole('heading', { name: '¡Reserva confirmada!' })).toBeVisible({
        timeout: 10_000,
      })
      // Sin seña, el talón del pase arranca con "Turno a tu nombre" y dice que se paga allá.
      const turn = page.getByRole('region', { name: 'Tu turno' })
      await expect(turn.getByText('Turno a tu nombre')).toBeVisible()
      await expect(turn.getByText('Pagás en el complejo')).toBeVisible()
      await expect(page.getByRole('link', { name: 'Avisarle al grupo' })).toBeVisible()

      // DB: estado EXACTO — confirmed de una, sin seña, montos en centavos.
      const sb = makeServiceClient()
      const { data: booking, error } = await sb
        .from('bookings')
        .select(
          'status, deposit_status, deposit_amount, price_snapshot, tenant_id, court_id, player_id',
        )
        .eq('id', bookingId)
        .single()

      expect(error).toBeNull()
      expect(booking?.status).toBe('confirmed')
      expect(booking?.deposit_status).toBe('not_required')
      expect(booking?.deposit_amount).toBe(0)
      expect(booking?.price_snapshot).toBe(10000) // 100 ARS en centavos (pricing rule del seed)
      expect(booking?.tenant_id).toBe(E2E_TENANT_ID)
      expect(booking?.court_id).toBe(E2E_COURT_ID)

      await writeEvidence('TG-HP-103', {
        status: 'pass',
        bookingId,
        db: booking,
        finalUrl: page.url(),
        notes:
          'Tenant Demo requires_deposit=false → createOnlineBooking inserta status=confirmed de una (booking.service.ts:436 withDeposit=false); nunca pisa /mock-mp/checkout.',
      })
    } finally {
      await ctx.close()
      if (collectedIds.length > 0) {
        await cleanupBookingsByIds(makeServiceClient(), collectedIds)
      }
    }
  })
})
