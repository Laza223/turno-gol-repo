// Saca img/camara.png: `node .impeccable/mocks/2026-12-15-cam/render/camera.mjs "yaw=-0.62&pitch=0.3" salida.png`
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const here = dirname(fileURLToPath(import.meta.url))
const html = readFileSync(join(here, 'camera.html'))
const srv = createServer((_, res) =>
  res.writeHead(200, { 'content-type': 'text/html' }).end(html),
).listen(0)
const b = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=default', '--enable-webgl', '--ignore-gpu-blocklist'],
})
const p = await b.newPage({ viewport: { width: 2000, height: 1600 } })
p.on('console', (m) => console.log(m.text()))
p.on('pageerror', (e) => console.log('ERR', e.message))
await p.goto(`http://localhost:${srv.address().port}/?${process.argv[2] ?? ''}`)
await p.waitForFunction(() => window.ready, null, { timeout: 60000 })
const url = await p.evaluate(() => document.querySelector('canvas').toDataURL('image/png'))
writeFileSync(process.argv[3], Buffer.from(url.split(',')[1], 'base64'))
console.log('lente', await p.evaluate(() => window.lensAt))
await b.close()
srv.close()
