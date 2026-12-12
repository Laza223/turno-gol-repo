/**
 * Avisa a los buscadores que usan IndexNow (Bing, que alimenta a Copilot y a la
 * búsqueda de varios asistentes de IA, más Yandex, Naver y Seznam) que las páginas
 * del sitemap cambiaron, para que las vuelvan a leer ya y no dentro de semanas.
 *
 *   pnpm seo:indexnow                       # todo el sitemap de turnogol.app
 *   pnpm seo:indexnow --recent=48           # solo lo que el sitemap fecha en las últimas 48 h
 *   pnpm seo:indexnow https://turnogol.app/precios https://turnogol.app/para-complejos
 *
 * Lo corre `.github/workflows/indexnow.yml`: con `--recent` después de cada deploy de
 * producción (IndexNow pide avisar lo que cambió, no reenviar todo cada vez) y el sitemap
 * entero una vez por semana, para lo que no lleva fecha. La clave NO es un secreto: IndexNow la publica a propósito en
 * `public/<clave>.txt` para probar que el dominio es nuestro.
 *
 * Sin dependencias (fetch de Node): así el workflow no necesita `pnpm install`.
 */

const SITE = 'https://turnogol.app'
const KEY = '6a96bf2eaa981f352a63d7b3b87d0b3b'
const ENDPOINT = 'https://api.indexnow.org/indexnow'
/** Tope del protocolo por pedido. */
const MAX_URLS = 10_000

/** URLs del sitemap; con `recentHours`, solo las que tienen `lastmod` dentro de esa ventana. */
async function sitemapUrls(recentHours) {
  const res = await fetch(`${SITE}/sitemap.xml`)
  if (!res.ok) throw new Error(`sitemap.xml respondió ${res.status}`)
  const xml = await res.text()
  const since = recentHours ? Date.now() - recentHours * 3_600_000 : null
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)]
    .map((m) => ({
      loc: m[1].match(/<loc>([^<]+)<\/loc>/)?.[1].trim(),
      lastmod: m[1].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1].trim(),
    }))
    .filter((u) => u.loc && (since === null || (u.lastmod && Date.parse(u.lastmod) >= since)))
    .map((u) => u.loc)
}

async function main() {
  const args = process.argv.slice(2)
  const recentArg = args.find((a) => a.startsWith('--recent='))
  const recentHours = recentArg ? Number(recentArg.split('=')[1]) : null
  if (recentArg && !(recentHours > 0)) throw new Error(`--recent inválido: ${recentArg}`)
  const explicit = args.filter((a) => !a.startsWith('--'))
  const urls = (explicit.length > 0 ? explicit : await sitemapUrls(recentHours))
    .filter((u) => u.startsWith(`${SITE}/`) || u === SITE)
    .slice(0, MAX_URLS)
  if (urls.length === 0) {
    // Con `--recent` es normal: el deploy no cambió nada que el sitemap feche.
    if (recentHours) return console.log(`IndexNow: nada cambió en las últimas ${recentHours} h`)
    throw new Error('No hay URLs de turnogol.app para avisar')
  }

  // Si la clave todavía no está publicada (deploy a medias), IndexNow rechaza el aviso.
  const keyRes = await fetch(`${SITE}/${KEY}.txt`)
  const keyBody = keyRes.ok ? (await keyRes.text()).trim() : ''
  if (keyBody !== KEY) throw new Error(`La clave no está publicada en ${SITE}/${KEY}.txt`)

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host: new URL(SITE).host,
      key: KEY,
      keyLocation: `${SITE}/${KEY}.txt`,
      urlList: urls,
    }),
  })
  // 200 = recibido; 202 = recibido, la clave se valida después.
  if (res.status !== 200 && res.status !== 202) {
    throw new Error(`IndexNow respondió ${res.status}: ${(await res.text()).slice(0, 200)}`)
  }
  console.log(`IndexNow: ${urls.length} URLs avisadas (HTTP ${res.status})`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
