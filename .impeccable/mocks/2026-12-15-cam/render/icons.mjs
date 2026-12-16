// Genera icons.js con los íconos de Phosphor que ya usa la app.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as P from '@phosphor-icons/react/ssr'
import { writeFileSync } from 'node:fs'
const set = {
  whatsapp: ['WhatsappLogoIcon', 'fill'],
  back: ['ArrowCounterClockwiseIcon', 'bold'],
  pause: ['PauseIcon', 'fill'],
  sound: ['SpeakerHighIcon', 'fill'],
  full: ['CornersOutIcon', 'bold'],
  share: ['ShareNetworkIcon', 'fill'],
  down: ['DownloadSimpleIcon', 'bold'],
  link: ['LinkSimpleIcon', 'bold'],
}
const out = {}
for (const [k, [n, w]] of Object.entries(set))
  out[k] = renderToStaticMarkup(createElement(P[n], { weight: w })).replace(
    /^<svg[^>]*>|<\/svg>$/g,
    '',
  )
writeFileSync(
  new URL('../icons.js', import.meta.url),
  `const I=${JSON.stringify(out)};addEventListener('DOMContentLoaded',()=>document.querySelectorAll('[data-i]').forEach(e=>{e.setAttribute('viewBox','0 0 256 256');e.innerHTML=I[e.dataset.i]}))\n`,
)
