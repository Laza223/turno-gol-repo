// Foto de una página suelta: node foto.mjs archivo.html salida.png ancho escala
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const [, , src, out, w = '1500', s = '1'] = process.argv
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: +w, height: 800 }, deviceScaleFactor: +s })
await p.goto(pathToFileURL(resolve(src)).href)
await p.evaluate(() => document.fonts.ready)
await p.waitForTimeout(400)
await p.screenshot({ path: out, fullPage: true })
await b.close()
