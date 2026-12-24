/**
 * E2E — Toggle de tema (F3, Task 12)
 *
 * Verifica que:
 *   #1  Hacer clic en "Claro" quita .dark del <html> y las páginas de app
 *       del jugador pasan a light.
 *   #2  La página /explorar es theme-adaptive y respeta el tema configurado
 *       (no fuerza dark).
 *   #3  Hacer clic en "Oscuro" agrega .dark al <html>.
 *
 * Usa el storageState del jugador E2E (generado en global-setup) para
 * autenticar sin depender del flujo de magic-link en cada run.
 */

import { test, expect } from './fixtures'

test.describe('Toggle de tema', () => {
  test('togglea superficies de app y /explorar es theme-adaptive', async ({
    browser,
    playerStorageState,
  }) => {
    const ctx = await browser.newContext({ storageState: JSON.parse(playerStorageState) })
    const page = await ctx.newPage()

    try {
      // El control Claro/Oscuro está en la hoja "Apariencia" de Mi cuenta.
      await page.goto('/configuracion#tema')

      // Forzar tema Claro
      await page.getByRole('radio', { name: 'Claro' }).click()
      await expect(page.locator('html')).not.toHaveClass(/dark/)

      // Superficie toggleable cambió a light
      await page.goto('/eliminar-cuenta')
      await expect(page.locator('html')).not.toHaveClass(/dark/)

      // Página theme-adaptive (/explorar): ya no es always-dark, respeta el tema activo (Claro)
      await page.goto('/explorar')
      await expect(page.locator('html')).not.toHaveClass(/dark/)

      // Forzar tema Oscuro
      await page.goto('/configuracion#tema')
      await page.getByRole('radio', { name: 'Oscuro' }).click()
      await expect(page.locator('html')).toHaveClass(/dark/)

      // Verificar que /explorar ahora tiene la clase dark
      await page.goto('/explorar')
      await expect(page.locator('html')).toHaveClass(/dark/)
    } finally {
      await ctx.close()
    }
  })

  test('admin: el panel flipa con el tema global (sidebar incluido)', async ({
    browser,
    adminStorageState,
  }) => {
    // Dev compila /dashboard on-demand en el primer hit (lento en frío).
    test.setTimeout(120_000)
    const ctx = await browser.newContext({ storageState: JSON.parse(adminStorageState) })
    const page = await ctx.newPage()

    try {
      await page.goto('/dashboard')

      // El switch de tema vive en el menú de cuenta del riel (desktop) y en el
      // cajón de "Más" (mobile), no en el header. Acá validamos que el panel
      // admin completo (chrome incluido) responde al tema que persiste.
      await page.getByRole('button', { name: /^Cuenta:/ }).click({ timeout: 60_000 })
      await expect(page.getByRole('radio', { name: 'Oscuro' })).toBeVisible()
      await page.keyboard.press('Escape')

      // next-themes persiste el tema elegido en localStorage['theme'].
      // Forzar "oscuro" → el panel admin flipa a dark.
      await page.evaluate(() => window.localStorage.setItem('theme', 'dark'))
      await page.reload()
      await expect(page.locator('html')).toHaveClass(/dark/)

      // Forzar "claro" → vuelve a light (el sidebar, antes dark-por-diseño,
      // ahora también flipa).
      await page.evaluate(() => window.localStorage.setItem('theme', 'light'))
      await page.reload()
      await expect(page.locator('html')).not.toHaveClass(/dark/)
    } finally {
      await ctx.close()
    }
  })
})
