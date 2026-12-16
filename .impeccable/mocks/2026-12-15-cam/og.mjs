// Imágenes de vista previa (1200x630) de /cam y /replay. node .impeccable/mocks/2026-12-15-cam/og.mjs
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const here = resolve('.impeccable/mocks/2026-12-15-cam/og.html')
const browser = await chromium.launch({ channel: 'chrome' })
for (const name of ['cam', 'replay']) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  await page.goto(`${pathToFileURL(here).href}#${name}`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `public/cam/og-${name}.jpg`, type: 'jpeg', quality: 84 })
  await page.close()
}
await browser.close()
