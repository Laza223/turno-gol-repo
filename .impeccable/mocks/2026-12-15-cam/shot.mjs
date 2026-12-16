// Fotos de las direcciones: `node .impeccable/mocks/2026-12-15-cam/shot.mjs a b c`
import { chromium } from 'playwright'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const b = await chromium.launch({ channel: 'chrome' })
for (const n of process.argv.slice(2))
  for (const [tag, w, h, s] of [
    ['celu', 390, 844, 2],
    ['compu', 1440, 900, 1],
  ]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: s })
    await p.goto(pathToFileURL(join(here, `${n}.html`)).href)
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(500)
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    await p.screenshot({ path: join(here, `${n}-${tag}.png`), fullPage: true })
    console.log(n, tag, 'desborde', over)
    await p.close()
  }
await b.close()
