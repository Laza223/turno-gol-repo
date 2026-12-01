#!/usr/bin/env node
/**
 * Lee el reporte de Stryker (`pnpm test:mutation`) y lo deja en algo que se
 * puede leer y comparar: puntaje por archivo y la lista de cambios que ningún
 * test detectó.
 *
 *   pnpm test:mutation:summary                    → tabla por archivo
 *   pnpm test:mutation:summary --survivors        → además, cada cambio no detectado
 *   pnpm test:mutation:check                      → falla si un archivo bajó vs la línea base
 *   pnpm test:mutation:summary --write-baseline   → acepta el estado actual como línea base
 *
 * El control es POR ARCHIVO y solo hacia abajo: un puntaje global deja que
 * `pricing.ts` empeore mientras otro archivo mejora. Subir el puntaje nunca
 * falla; para que la mejora quede protegida hay que regenerar la línea base.
 */
import { existsSync, writeFileSync } from 'node:fs'
import {
  MUTATION_BASELINE,
  MUTATION_REPORT,
  hasFlag,
  loadMutationSummary,
  readJson,
} from './lib.mjs'

// El puntaje se guarda con un decimal; sin margen, el redondeo daría falsos rojos.
const TOLERANCE = 0.1

const summary = loadMutationSummary()
if (!summary) {
  console.error(`No existe ${MUTATION_REPORT}. Corré primero: pnpm test:mutation`)
  process.exit(1)
}

const row = ({ score, total, detected, survived, noCoverage }) => ({
  score,
  total,
  detected,
  survived,
  noCoverage,
})

console.table(Object.fromEntries(summary.map((f) => [f.file, row(f)])))

if (hasFlag('survivors')) {
  for (const f of summary.filter((s) => s.undetected.length > 0)) {
    console.log(`\n${f.file} — ${f.undetected.length} sin detectar`)
    for (const m of f.undetected) {
      const tag = m.status === 'NoCoverage' ? 'sin test' : 'sobrevive'
      console.log(`  L${m.line} [${tag}] ${m.mutator}: ${m.original}  →  ${m.replacement}`)
    }
  }
}

if (hasFlag('write-baseline')) {
  const files = Object.fromEntries(summary.map((f) => [f.file, row(f)]))
  writeFileSync(MUTATION_BASELINE, `${JSON.stringify({ files }, null, 2)}\n`)
  console.log(`\nLínea base escrita en ${MUTATION_BASELINE}`)
}

if (hasFlag('check')) {
  if (!existsSync(MUTATION_BASELINE)) {
    console.error(`No existe ${MUTATION_BASELINE}. Generala con --write-baseline.`)
    process.exit(1)
  }
  const baseline = readJson(MUTATION_BASELINE).files
  let failed = false
  for (const f of summary) {
    const before = baseline[f.file]
    if (!before) {
      console.warn(`! ${f.file}: sin línea base (${f.score}%). Sumalo con --write-baseline.`)
    } else if (f.score !== null && before.score !== null && f.score < before.score - TOLERANCE) {
      failed = true
      console.error(`✗ ${f.file}: ${before.score}% → ${f.score}%`)
    } else if (f.score !== null && before.score !== null && f.score > before.score + TOLERANCE) {
      console.log(`↑ ${f.file}: ${before.score}% → ${f.score}% (regenerá la línea base)`)
    }
  }
  if (failed) {
    console.error(
      '\nBajó la calidad de los tests de estos archivos: se agregó lógica sin test que la defienda, o se debilitó un test.',
    )
    process.exit(1)
  }
  console.log('\n✓ Ningún archivo bajó respecto de la línea base.')
}
