import { test, expect } from '@playwright/test'
import { writeEvidence } from '../_qa/evidence'

/**
 * TG-HP-005 — Landing B2B /para-complejos → Demo interactiva + Modal de pre-alta por WhatsApp.
 * Rol: Visitante (no auth). Prereq: ninguno.
 */
test.describe('TG-HP-005 — Landing B2B /para-complejos', () => {
  test('hero, demo interactiva, modal de WhatsApp y navegación a /precios', async ({ page }) => {
    const main = page.locator('#main-content')

    await page.goto('/para-complejos')
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Juegan en la cancha\s*que contesta primero\./,
      }),
    ).toBeVisible()

    // Demo interactiva: elegir hora libre y reservar
    await main.getByRole('button', { name: /20:00/ }).click()
    await main.getByRole('button', { name: /^Reservar$/ }).click()
    await expect(main.getByText(/¡Reserva confirmada!/)).toBeVisible()

    // CTA hero abre el modal de pre-alta por WhatsApp
    await main
      .getByRole('button', { name: /Probar 30 días gratis/ })
      .first()
      .click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: /^3$/ }).click()
    await dialog.getByRole('button', { name: /Cuaderno/ }).click()
    const waLink = dialog.getByRole('link', { name: /Seguir por WhatsApp/ })
    await expect(waLink).toHaveAttribute('href', /^https:\/\/wa\.me\/\d+\?text=/)
    await dialog.getByRole('button', { name: 'Cerrar' }).click()

    // Ancla #features y link a /precios
    await expect(page.locator('#features')).toHaveCount(1)
    await main.getByRole('link', { name: /Ver precios/ }).click()
    await page.waitForURL('/precios')
    expect(new URL(page.url()).pathname).toBe('/precios')

    await writeEvidence('TG-HP-005', {
      status: 'pass',
      finalUrl: page.url(),
      dbWrites: 'lead_inquiries upsert vía /api/public/leads',
      notes:
        'Cubiertos: hero, demo interactiva de reserva, modal de pre-alta con link wa.me nutrido, ' +
        'ancla #features y navegación a /precios.',
    })
  })
})
