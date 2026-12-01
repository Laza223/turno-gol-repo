#!/usr/bin/env node
/**
 * Convierte el resultado del workflow `test-audit` en el reporte en Markdown.
 * Existe para que el reporte sea una transcripción de lo que devolvieron los
 * agentes y no una reescritura a mano, que es donde se pierden o se suavizan
 * hallazgos.
 *
 *   pnpm test:audit:report --from <archivo> --date 2026-11-29
 *
 * `--from` es el JSON que devuelve el workflow (el archivo de salida de la
 * tarea, o su campo `result` ya extraído). `--date` es obligatoria y la pone
 * quien corre la auditoría. Escribe docs/audit/reports/<date>-test-audit.md.
 */
import { writeFileSync } from 'node:fs'
import { loadMutationSummary, readJson } from './lib.mjs'

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}
const from = arg('from')
const date = arg('date')
if (!from || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
  console.error('Uso: pnpm test:audit:report --from <resultado.json> --date AAAA-MM-DD')
  process.exit(1)
}

const raw = readJson(from)
const result = raw.result ?? raw

// Los agentes devuelven texto que pasó por un escapado de HTML.
const text = (s) =>
  String(s ?? '')
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
const cell = (s) => text(s).replaceAll('|', '\\|').replaceAll('\n', ' ')

const ICON = { alta: '🔴', media: '🟡', baja: '🟢' }
const KIND = {
  cambio_no_detectado: 'Cambio que ningún test detecta',
  prueba_al_mock: 'El test prueba al mock',
  asercion_vacia: 'Aserción que pasa siempre',
  caso_faltante: 'Regla sin test',
  deberia_ser_integracion: 'Debería ser de integración',
  duplicado: 'Test duplicado',
  fecha_fija: 'Fecha fija que va a vencer',
}

const out = []
const { stats, models } = result
const bySeverity = (s) => result.confirmed.filter((f) => f.severity === s)

out.push(`# Auditoría de tests — ${date}`, '')
out.push(
  'Generado por `pnpm test:audit:report` a partir del resultado del workflow `test-audit`. Protocolo: [`docs/testing/AUDITORIA_TESTS.md`](../../testing/AUDITORIA_TESTS.md).',
  '',
)
out.push('## Resumen', '')
out.push(
  `- **${stats.files} archivos** auditados en ${stats.batches} lotes. Auditor: \`${models.auditor}\`. Verificador: \`${models.verifier}\`.`,
  `- **${stats.confirmed} hallazgos confirmados**: ${bySeverity('alta').length} 🔴 altos, ${bySeverity('media').length} 🟡 medios, ${bySeverity('baja').length} 🟢 bajos.`,
  `- ${stats.refuted} hallazgo(s) del auditor **refutados** por el verificador.`,
  `- ${stats.dismissed} cambios no detectados se **descartaron** como no-problema; el verificador reabrió ${stats.reopened}.`,
)
if (stats.failedBatches > 0) {
  out.push(`- ⚠️ **${stats.failedBatches} lote(s) no se auditaron.** El resultado es parcial.`)
}
if (stats.unverified > 0) {
  out.push(
    `- ⚠️ **${stats.unverified} hallazgo(s) quedaron sin verificar** y no cuentan como confirmados (al final).`,
  )
}
out.push('')

const summary = loadMutationSummary()
if (summary) {
  out.push('## Medición al momento del reporte', '')
  out.push('| Archivo | Puntaje | Cambios | Detectados | Sobreviven | Sin test unitario |')
  out.push('|---|---:|---:|---:|---:|---:|')
  for (const f of summary) {
    const score = f.score === null ? '—' : `${f.score}%`
    out.push(
      `| \`${f.file}\` | ${score} | ${f.total} | ${f.detected} | ${f.survived} | ${f.noCoverage} |`,
    )
  }
  out.push(
    '',
    'Solo corren los tests unitarios `.test.ts`. Un archivo con todo en "sin test unitario" puede estar bien probado en `tests/integration`: los descartes de abajo dicen cuáles.',
    '',
  )
}

out.push('## Hallazgos confirmados', '')
if (result.confirmed.length === 0) out.push('Ninguno.', '')
for (const f of result.confirmed) {
  out.push(`### ${ICON[f.severity]} ${f.id} — \`${f.source}:${f.line}\``, '')
  out.push(`**${KIND[f.kind] ?? f.kind}** · severidad ${f.severity}`, '')
  out.push(text(f.claim), '')
  out.push(`- **Qué podría pasar:** ${text(f.consequence)}`)
  out.push(`- **Evidencia:** ${text(f.evidence)}`)
  out.push(`- **Test que lo cierra:** ${text(f.proposedTest)}`)
  out.push(`- **Verificador:** ${text(f.verifierNote)}`)
  if (f.mutantIds.length > 0) out.push(`- Mutantes: ${f.mutantIds.join(', ')}`)
  out.push('')
}

out.push('## Refutados por el verificador', '')
if (result.refuted.length === 0) out.push('Ninguno.', '')
for (const r of result.refuted) {
  out.push(`- **${r.id}** — \`${r.source}\`: ${text(r.claim)}`)
  out.push(`  - Por qué no va: ${text(r.why)}`)
  out.push(`  - Evidencia: ${text(r.evidence)}`)
}
out.push('')

if (result.reopened.length > 0) {
  out.push('## Descartes que el verificador reabrió', '')
  for (const r of result.reopened) {
    out.push(
      `- \`${r.source}\` (mutantes ${r.mutantIds.join(', ')}): ${text(r.reason)} — ${text(r.evidence)}`,
    )
  }
  out.push('')
}

out.push('## Cambios no detectados que NO son un problema', '')
out.push('| Archivo | Motivo | Cambios | Por qué |', '|---|---|---:|---|')
for (const d of result.dismissed.toSorted((a, b) => a.source.localeCompare(b.source))) {
  out.push(
    `| \`${d.source}\` | ${d.verdict.replaceAll('_', ' ')} | ${d.mutantIds.length} | ${cell(d.reason)} |`,
  )
}
out.push('')

if (result.scope) {
  const pick = (measurable) =>
    result.scope.addToScope.filter((s) => s.measurableWithUnitTests === measurable)
  out.push('## Qué conviene empezar a medir', '')
  out.push('Se pueden sumar a `stryker.config.mjs` (se prueban con tests unitarios):', '')
  for (const s of pick(true)) out.push(`- ${ICON[s.priority]} \`${s.file}\` — ${text(s.why)}`)
  out.push(
    '',
    'NO se suman a esta medición (su lógica solo se ejercita contra Postgres; darían huecos falsos):',
    '',
  )
  for (const s of pick(false)) out.push(`- ${ICON[s.priority]} \`${s.file}\` — ${text(s.why)}`)
  out.push('', text(result.scope.notes), '')
}

if (result.unverified.length > 0) {
  out.push('## Sin verificar (no cuentan como confirmados)', '')
  for (const f of result.unverified) out.push(`- \`${f.source}:${f.line}\` — ${text(f.claim)}`)
  out.push('')
}

const file = `docs/audit/reports/${date}-test-audit.md`
writeFileSync(file, `${out.join('\n').trimEnd()}\n`)
console.log(`Reporte escrito en ${file}`)
