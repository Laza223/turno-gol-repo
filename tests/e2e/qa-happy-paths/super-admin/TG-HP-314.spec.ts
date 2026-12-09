import { randomUUID } from 'node:crypto'
import { test, expect, type Page } from '@playwright/test'
import { runSql, writeEvidence } from '../_qa/evidence'
import { newAuthedContext, QA_EMAILS } from '../_qa/session'

/**
 * TG-HP-314 — Mostrar la demo de un borrador del modo venta, sin escribir nada.
 * Rol: Super-admin (system_admin). Prereq: Setup común 1-4 (fixture de super admin).
 * El borrador se siembra acá por SQL, sin canchas: la demo completa con canchas y
 * precios de ejemplo y lo avisa.
 *
 * Recorre lo que se le muestra a un dueño a 390 px (el jugador reserva → el dueño lo
 * ve en la grilla → la caja → reiniciar) y prueba las dos puntas del "no escribe":
 *   - el navegador no pide nada fuera de los archivos propios de la app (ni `/api`,
 *     ni POST, ni otro dominio) mientras se usa la demo;
 *   - la base no tiene ni una reserva, cobro ni registro de auditoría del borrador.
 * Además, un link de afuera ("Cómo llegar") no navega ni abre ventana.
 *
 * `E2E_SUPERADMIN_EMAIL` pisa el super admin de la fixture, para correrlo contra un
 * dev server que ya tiene otro en `SYSTEM_ADMIN_EMAILS`.
 *
 * Evidence anchors: src/app/(super-admin)/super-admin/venta/[id]/demo/page.tsx,
 * src/app/(super-admin)/super-admin/venta/_demo/DemoApp.tsx,
 * src/app/(super-admin)/super-admin/venta/_demo/demo-guard.ts.
 */

const SUPERADMIN_EMAIL = process.env.E2E_SUPERADMIN_EMAIL ?? QA_EMAILS.superadmin
const DRAFT_ID = randomUUID()
const DRAFT_NAME = 'Complejo Demo QA'
const PLAYER_NAME = 'Tomás QA'

type SeenRequest = { method: string; url: string }

/** Lo que el navegador puede pedir con la demo abierta: archivos propios, solo lectura. */
function isOwnAsset(request: SeenRequest, origin: string): boolean {
  const url = new URL(request.url)
  if (url.origin !== origin || request.method !== 'GET') return false
  return (
    url.pathname.startsWith('/_next/') ||
    url.pathname.startsWith('/__nextjs') ||
    /\.(png|svg|webp|jpg|ico|woff2?)$/.test(url.pathname)
  )
}

async function countWrites(tenantId: string): Promise<Record<string, number>> {
  const rows = await runSql<{ bookings: string; cash_flows: string; audit_logs: string }>(
    `SELECT
       (SELECT count(*) FROM bookings   WHERE tenant_id = $1) AS bookings,
       (SELECT count(*) FROM cash_flows WHERE tenant_id = $1) AS cash_flows,
       (SELECT count(*) FROM audit_logs WHERE tenant_id = $1) AS audit_logs`,
    [tenantId],
  )
  const row = rows[0]!
  return {
    bookings: Number(row.bookings),
    cash_flows: Number(row.cash_flows),
    audit_logs: Number(row.audit_logs),
  }
}

async function openDemo(page: Page): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/super-admin/venta/${DRAFT_ID}/demo`)
  await expect(page.getByRole('group', { name: 'Ver la demo como' })).toBeVisible({
    timeout: 30_000,
  })
}

test.describe('TG-HP-314 — Demo de venta de un borrador', () => {
  test.beforeAll(async () => {
    // Como lo crea `createDraftTenant`: sin teléfono ni mail, slug provisorio.
    await runSql(
      `INSERT INTO tenants (id, slug, name, address, city, province, phone, email, status)
       VALUES ($1, $2, $3, 'Calle Falsa 123', 'Rosario', 'Santa Fe', '', '', 'draft')`,
      [DRAFT_ID, `borrador-${DRAFT_ID}`, DRAFT_NAME],
    )
  })

  test.afterAll(async () => {
    await runSql(`DELETE FROM tenants WHERE id = $1 AND status = 'draft'`, [DRAFT_ID])
  })

  test('el jugador reserva, el dueño lo ve y no sale nada a la red ni a la base', async ({
    browser,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? 'http://localhost:3000').origin
    const ctx = await newAuthedContext(browser, SUPERADMIN_EMAIL)
    const seen: SeenRequest[] = []
    try {
      const page = await ctx.newPage()
      await openDemo(page)
      await expect(page.getByText('Canchas y precios de ejemplo.', { exact: false })).toBeVisible()
      await expect(page.getByRole('heading', { name: DRAFT_NAME })).toBeVisible()

      // Desde acá, todo lo que pida el navegador queda anotado.
      page.on('request', (r) => seen.push({ method: r.method(), url: r.url() }))

      // ── Jugador: mañana, la primera hora libre ──────────────────────────────
      // Mañana y no hoy: a la noche puede no quedar ninguna hora de hoy.
      await page.getByRole('group', { name: 'Día' }).getByRole('button').nth(1).click()
      await page.getByRole('group', { name: 'Hora' }).getByRole('button').first().click()
      await page
        .getByRole('complementary', { name: 'Tu turno' })
        .getByRole('button', { name: /Reservar/ })
        .click()

      await expect(page.getByRole('heading', { name: 'Confirmá tu turno' })).toBeVisible()
      await page.getByLabel('Tu nombre').fill(PLAYER_NAME)
      await page.getByRole('button', { name: 'Confirmar reserva' }).click()
      await expect(page.getByRole('heading', { name: '¡Reserva confirmada!' })).toBeVisible()

      // ── Dueño: el aviso del mail y el turno en la grilla de ese día ─────────
      await page.getByRole('button', { name: 'Ver cómo le llega al dueño' }).click()
      await expect(page.getByText('Te llegó un mail')).toBeVisible()
      await expect(page.getByText(PLAYER_NAME).first()).toBeVisible()

      const nav = page.getByRole('navigation', { name: 'Navegación del panel' })
      await nav.getByRole('button', { name: 'Caja' }).click()
      await expect(page.getByText('Turnos y señas')).toBeVisible()

      // ── Un link de afuera no navega ni abre ventana ─────────────────────────
      await page.getByRole('button', { name: 'Jugador' }).click()
      const demoUrl = new URL(page.url()).pathname
      await page.getByRole('link', { name: 'Cómo llegar' }).click()
      await expect(page.getByText('En la demo esto no se abre.')).toBeVisible()
      expect(new URL(page.url()).pathname).toBe(demoUrl)
      expect(ctx.pages()).toHaveLength(1)

      // ── Reiniciar: sin la hora elegida en la URL ────────────────────────────
      await page.getByRole('button', { name: /Reiniciar/ }).click()
      await expect(page.getByRole('heading', { name: DRAFT_NAME })).toBeVisible()
      expect(new URL(page.url()).search).toBe('')

      const offenders = seen.filter((r) => !isOwnAsset(r, origin))
      expect(offenders).toEqual([])
      expect(await countWrites(DRAFT_ID)).toEqual({ bookings: 0, cash_flows: 0, audit_logs: 0 })
    } finally {
      await ctx.close()
    }

    await writeEvidence('TG-HP-314', {
      status: 'pass',
      draftId: DRAFT_ID,
      requestsWhileUsingDemo: seen.length,
    })
  })

  test('una sesión de staff sin super admin no entra a la demo', async ({ browser }) => {
    const ctx = await newAuthedContext(browser, QA_EMAILS.admin)
    try {
      const page = await ctx.newPage()
      await page.goto(`/super-admin/venta/${DRAFT_ID}/demo`)
      await page.waitForURL(/\/login/, { timeout: 15_000 })
      expect(new URL(page.url()).pathname).toBe('/login')
    } finally {
      await ctx.close()
    }
  })
})
