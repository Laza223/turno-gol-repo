#!/usr/bin/env node
/**
 * Control de la documentación (docs/README.md, "Reglas").
 *
 * Falla (exit 1) si:
 *   1. Un doc de tema (docs/producto|tecnico|legal|guias) no tiene frontmatter con
 *      `tema`, `verificado` y `codigo:`, o un path de `codigo:` no existe.
 *   2. Un doc cita un archivo del repo (src/, tests/, scripts/, supabase/, .github/)
 *      que no existe.
 *   3. Algún archivo del repo cita una carpeta de documentación que se borró el
 *      2026-12-13 (docs/spec, docs/decisions, docs/planning, ...). Las migraciones
 *      quedan afuera: nunca se editan.
 *
 * Con `--base <ref>` además AVISA (sin fallar) qué docs cubren código que cambió en
 * la rama y no se tocaron: es el recordatorio de "actualizá el doc del tema en el
 * mismo PR". Si el cambio no altera comportamiento, el aviso se ignora.
 *
 * Uso: pnpm docs:check            (todo el repo)
 *      pnpm docs:check --base origin/main
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const TOPIC_DIRS = ['docs/producto', 'docs/tecnico', 'docs/legal', 'docs/guias']
const CITED_PATH =
  /(?<![\w/.@-])((?:src|tests|scripts|supabase|\.github)\/[\w()[\]@.\/-]*[\w)\]-])/g
const DELETED =
  /docs\/(?:spec|decisions|planning|operations|launch|gtm|business|rival|seo|visibilidad-ia|audits?)\/|docs\/(?:infraestructura|tech-debt|TURNOGOL_VISION_AND_EXPANSION)\.md/
// Archivos que nombran las carpetas viejas a propósito (historia) o las usan como salida de scripts.
const DELETED_ALLOWED = new Set([
  'docs/README.md',
  'docs/decisiones.md',
  '.claude/rules/mapa-docs.md',
  '.gitignore',
  '.semgrepignore',
  'scripts/docs/check-docs.mjs',
  'scripts/lighthouse-public.ts',
  'scripts/test-audit/report.mjs',
  'tests/e2e/capture-screenshots.spec.ts',
  'lighthouserc.json',
  'lighthouserc.public.json',
  'lighthouserc.grilla.json',
])

const errors = []
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })

function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!m) return null
  const fm = m[1]
  const codigo = [...fm.matchAll(/^\s+-\s+(\S+)\s*$/gm)].map((x) =>
    x[1].replace(/^["']|["']$/g, ''),
  )
  return {
    tema: /^tema:\s*\S/m.test(fm),
    verificado: /^verificado:\s*\d{4}-\d{2}-\d{2}/m.test(fm),
    codigo,
  }
}

// Un path de `codigo:` puede terminar en / o traer un glob: se valida el prefijo fijo.
const fixedPrefix = (p) => p.split(/[*{]/)[0].replace(/\/$/, '')
// Un prefijo con glob (`tests/integration/referrals*`) existe si algún archivo arranca así.
const prefixExists = (prefix) => {
  if (existsSync(prefix)) return true
  const dir = prefix.includes('/') ? prefix.slice(0, prefix.lastIndexOf('/')) : '.'
  const base = prefix.slice(prefix.lastIndexOf('/') + 1)
  return existsSync(dir) && readdirSync(dir).some((f) => f.startsWith(base))
}

const topicDocs = TOPIC_DIRS.flatMap((d) =>
  existsSync(d)
    ? readdirSync(d)
        .filter((f) => f.endsWith('.md'))
        .map((f) => `${d}/${f}`)
    : [],
)

const coverage = []
for (const doc of topicDocs) {
  const text = readFileSync(doc, 'utf8')
  const fm = frontmatter(text)
  if (!fm || !fm.tema || !fm.verificado || fm.codigo.length === 0) {
    errors.push(`${doc}: falta frontmatter con tema, verificado (AAAA-MM-DD) y codigo:`)
    continue
  }
  for (const p of fm.codigo) {
    const prefix = fixedPrefix(p)
    if (prefix && !prefixExists(prefix)) errors.push(`${doc}: codigo: "${p}" no existe`)
    coverage.push([prefix, doc])
  }
  const body = text.replace(/^---[\s\S]*?\n---/, '')
  for (const m of body.matchAll(CITED_PATH)) {
    const cited = m[1]
    // Plantillas de nombre (NNN_nombre.sql, 20260424<NNN>): no son archivos.
    if (cited.includes('NNN') || body[m.index + m[0].length] === '<') continue
    const clean = fixedPrefix(cited.replace(/[).,:;]+$/, ''))
    if (clean && !prefixExists(clean)) errors.push(`${doc}: cita "${cited}", que no existe`)
  }
}

const tracked = git('ls-files', '--cached', '--others', '--exclude-standard')
  .split('\n')
  .filter(Boolean)
for (const f of tracked) {
  if (DELETED_ALLOWED.has(f)) continue
  if (/^(src\/shared\/db\/migrations|supabase\/migrations)\//.test(f)) continue
  if (!/\.(ts|tsx|js|mjs|cjs|md|mdx|json|jsonc|ya?ml|toml|sql|html|css|sh)$|Dockerfile/.test(f))
    continue
  if (!existsSync(f)) continue
  const lines = readFileSync(f, 'utf8').split('\n')
  lines.forEach((line, i) => {
    if (DELETED.test(line))
      errors.push(`${f}:${i + 1}: cita documentación borrada (ver docs/README.md)`)
  })
}

const baseIdx = process.argv.indexOf('--base')
if (baseIdx !== -1) {
  const base = process.argv[baseIdx + 1]
  const changed = git('diff', '--name-only', `${base}...HEAD`).split('\n').filter(Boolean)
  const changedDocs = new Set(changed.filter((f) => f.startsWith('docs/')))
  const stale = new Map()
  for (const f of changed) {
    if (f.startsWith('docs/')) continue
    for (const [prefix, doc] of coverage) {
      if (prefix && (f === prefix || f.startsWith(prefix + '/')) && !changedDocs.has(doc)) {
        if (!stale.has(doc)) stale.set(doc, [])
        stale.get(doc).push(f)
      }
    }
  }
  if (stale.size) {
    console.log('Aviso: cambió código que cubren estos docs y los docs no se tocaron.')
    console.log('Si el cambio altera comportamiento o reglas, actualizá el doc en este PR:\n')
    for (const [doc, files] of stale) {
      console.log(`  ${doc}`)
      for (const f of [...new Set(files)].slice(0, 5)) console.log(`    · ${f}`)
    }
    console.log('')
  }
}

if (errors.length) {
  console.error(`docs:check: ${errors.length} problema(s)\n`)
  for (const e of errors) console.error(`  ${e}`)
  process.exit(1)
}
console.log(`docs:check: ${topicDocs.length} docs de tema en orden.`)
