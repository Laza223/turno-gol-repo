import { test, expect } from '@playwright/test'
import { writeEvidence } from '../_qa/evidence'

test.describe('TG-HP-006 — Precios', () => {
  test('selector de canchas + ciclo anual + FAQ', async ({ page }) => {
    await page.goto('/precios')
    const offer = page.getByRole('region', { name: /Más reservas, mismo abono/i })
    const courts = offer.getByRole('group', { name: /Cuántas canchas/i })
    await expect(courts.getByRole('button', { name: '1', pressed: true })).toBeVisible()
    await expect(offer.getByText(/45\.000 ARS por mes/)).toBeVisible()

    await courts.getByRole('button', { name: '3' }).click()
    await expect(offer.getByText('Total para 3 canchas')).toBeVisible()
    await expect(offer.getByText(/80\.000 ARS por mes/)).toBeVisible()
    await offer.getByText('Anual', { exact: false }).click()
    await expect(offer.getByText(/768\.000 ARS por año/)).toBeVisible()
    await expect(offer.getByText(/64\.000 por mes/)).toBeVisible()
    await expect(offer.getByText(/Ahorrás .*192\.000 al año/)).toBeVisible()

    await courts.getByRole('button', { name: '8+' }).click()
    await expect(offer.getByText(/768\.000/)).toHaveCount(0)
    await expect(offer.getByRole('link', { name: 'Pedir cotización' })).toHaveAttribute(
      'href',
      /8%20canchas/,
    )
    await expect(offer.getByRole('link', { name: 'Probar 30 días gratis' })).toHaveAttribute(
      'href',
      '/para-complejos?empezar=1&canchas=8%2B',
    )

    await page.getByText('¿Qué pasa si un equipo no se presenta?').click()
    await page.getByLabel('Precio del turno').fill('25000')
    await expect(page.getByText(/200\.000 en 4 semanas/)).toBeVisible()
    await writeEvidence('TG-HP-006', {
      status: 'pass',
      finalUrl: page.url(),
      dbWrites: 'none',
      notes:
        'Catálogo por cantidad, pago anual, cotización para 8+, prueba y estimación de ausencias.',
    })
  })
})
