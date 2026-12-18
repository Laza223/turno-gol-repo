/**
 * Regresión visual — mobile (Pixel 5, 393×851 @2x).
 *
 * Pantallas públicas y de administración. El 70% del tráfico público es mobile, y
 * la grilla mobile tiene layout propio (GridScroller, banda de madrugada, touch
 * targets de 44px) — es la que más se rompe y la que menos se mira.
 *
 * El project `visual-mobile` matchea por `*.mobile.spec.ts`.
 */

import {
  test,
  expect,
  waitForPlayerSession,
  ADMIN_STORAGE_STATE,
  PLAYER_STORAGE_STATE,
} from './_visual-test'
import { tomorrowDateIsoArt } from '../_helpers/booking-seed'
import {
  FROZEN_NOW,
  VISUAL_DATE,
  VISUAL_PLAYER_BOOKING_ID,
  VISUAL_TENANT_SLUG,
  seedVisualData,
} from './_seed'

test('home de noche en celular @visual', async ({ page }) => {
  // Visitante sin zona. Se fotografía solo la portada para no depender de los horarios.
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.route('**/api/public/zona', (route) => route.fulfill({ json: { zona: null } }))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: /cambiar a tema/i })).toBeHidden()
  await expect(
    page.getByRole('form', { name: 'Buscar canchas de fútbol' }).getByRole('button'),
  ).toHaveCount(3)
  await page
    .locator('.home-media img[src*="home-night"]:visible')
    .evaluate((img) => (img as HTMLImageElement).decode())
  await expect(page.locator('.home-stage')).toHaveScreenshot('landing-mobile-dark.png')
})

test('ficha pública mobile @visual', async ({ page }) => {
  // Mañana, no hoy: hoy puede no tener horas (ya pasaron) y eso cambia la altura de la reserva y
  // dónde cae el resto de la ficha (ver el spec de escritorio).
  await page.goto(`/${VISUAL_TENANT_SLUG}?date=${tomorrowDateIsoArt()}`)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  // La altura de la reserva decide dónde cae el resto de la ficha: se espera a que su primer estado
  // quede resuelto (horas, día cerrado o error: `data-state`), no a un texto que un día cerrado
  // o un error nunca tienen.
  await expect(page.getByRole('region', { name: 'Reservá tu turno' })).toHaveAttribute(
    'data-state',
    /^(ready|closed|error)$/,
  )
  await expect(page).toHaveScreenshot('perfil-publico-mobile.png', {
    // Ver el spec de escritorio: la reserva, el estado de apertura y la fila de hoy en Horarios son "ahora"-relativos por diseño.
    mask: [
      page.getByRole('region', { name: 'Reservá tu turno' }),
      page.getByTestId('open-status'),
      page.getByTestId('opening-hours'),
    ],
  })
})

test.describe('visual mobile — jugador', () => {
  test.use({ storageState: PLAYER_STORAGE_STATE })

  test.beforeAll(async () => {
    await seedVisualData()
  })

  test('reserva confirmada mobile @visual', async ({ page }) => {
    // Misma reserva `…0903` que el spec de escritorio (ver ahí): día fijo, jugador `…0020`.
    await page.goto(`/reserva/${VISUAL_PLAYER_BOOKING_ID}/exito`)
    await expect(page.getByRole('heading', { name: '¡Reserva confirmada!' })).toBeVisible()
    // En el celular la barra inferior del jugador llega con la sesión: sin esperarla, la foto
    // sale con el pie sin su relleno o con la barra a medio aparecer.
    await waitForPlayerSession(page)
    await expect(page.getByRole('navigation', { name: 'Navegación del jugador' })).toBeVisible()
    await expect(page).toHaveScreenshot('reserva-confirmada-mobile.png')
  })
})

test.describe('visual mobile — admin', () => {
  test.use({ storageState: ADMIN_STORAGE_STATE })

  test.beforeAll(async () => {
    await seedVisualData()
  })

  test('grilla mobile @visual', async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_NOW)
    await page.goto(`/grilla?date=${VISUAL_DATE}`)
    await expect(page.getByText('Martina Sosa')).toBeVisible()
    // El menú de vista llega por portal después de hidratar (ver
    // `waitForHeaderSlot`): sin esperarlo, dos regeneraciones seguidas del
    // 2026-09-28 salieron una con la barra y otra sin.
    await expect(page.getByRole('button', { name: /Cambiar vista/ })).toBeVisible({
      timeout: 15_000,
    })
    await expect(page).toHaveScreenshot('admin-grilla-mobile.png')
  })
})
