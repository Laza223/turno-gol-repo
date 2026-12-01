#!/usr/bin/env node
/**
 * Arma el paquete de trabajo que consume el workflow de auditoría
 * (`.claude/workflows/test-audit.js`). El workflow no puede leer el disco, así
 * que todo lo medible se resuelve acá y viaja como dato:
 *
 *   - por cada archivo medido: su puntaje, cada cambio que ningún test detectó,
 *     qué tests lo importan y cuáles lo reemplazan con un mock;
 *   - los archivos vecinos que quedaron FUERA de la medición, para que el
 *     auditor diga cuál conviene sumar.
 *
 *   pnpm test:audit:packet              → reports/test-audit/packet.json (índice) + lote-N.json
 *   pnpm test:audit:packet --batches 6  → reparte en 6 lotes (default 4 = 4 auditores)
 *
 * Requiere haber corrido `pnpm test:mutation` antes.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  MUTATION_REPORT,
  listSourceFiles,
  listTestFiles,
  loadMutationSummary,
  measureTestFile,
  testTouches,
} from './lib.mjs'

const OUT_DIR = 'reports/test-audit'
const OUT = `${OUT_DIR}/packet.json`

const batchesArg = process.argv.indexOf('--batches')
const BATCHES = batchesArg === -1 ? 4 : Number(process.argv[batchesArg + 1])
if (!Number.isInteger(BATCHES) || BATCHES < 1) {
  console.error('--batches espera un entero >= 1')
  process.exit(1)
}

const summary = loadMutationSummary()
if (!summary) {
  console.error(`No existe ${MUTATION_REPORT}. Corré primero: pnpm test:mutation`)
  process.exit(1)
}

// Índice invertido: archivo fuente → tests que lo importan / que lo mockean.
const importedBy = new Map()
const mockedBy = new Map()
const push = (map, key, value) => map.set(key, [...(map.get(key) ?? []), value])
for (const test of listTestFiles()) {
  const metrics = measureTestFile(test)
  const { imported, mocked } = testTouches(test.file)
  for (const source of mocked) push(mockedBy, source, test.file)
  // Importar un módulo que el mismo archivo mockea no es probarlo.
  for (const source of imported) if (!mocked.has(source)) push(importedBy, source, metrics)
}

const testsOf = (source) =>
  (importedBy.get(source) ?? []).map(({ file, layer, cases, expects, mocks, flags }) => ({
    file,
    layer,
    cases,
    expects,
    mocks,
    flags,
  }))

const units = summary.map((unit) => ({
  source: unit.file,
  sourceLines: unit.sourceLines,
  score: unit.score,
  total: unit.total,
  survived: unit.survived,
  noCoverage: unit.noCoverage,
  undetected: unit.undetected,
  tests: testsOf(unit.file),
  mockedBy: mockedBy.get(unit.file) ?? [],
}))

// Lotes por carpeta (un auditor lee junto lo que va junto) y balanceados por
// tamaño: la carpeta más grande va siempre al lote más liviano.
const groups = new Map()
for (const unit of units) push(groups, path.posix.dirname(unit.source), unit)
const batches = Array.from({ length: Math.min(BATCHES, groups.size) }, () => ({
  dirs: [],
  units: [],
  lines: 0,
}))
const bySize = [...groups.entries()]
  .map(([dir, list]) => ({ dir, list, lines: list.reduce((n, u) => n + u.sourceLines, 0) }))
  .toSorted((a, b) => b.lines - a.lines)
for (const group of bySize) {
  const lightest = batches.toSorted((a, b) => a.lines - b.lines)[0]
  lightest.dirs.push(group.dir)
  lightest.units.push(...group.list)
  lightest.lines += group.lines
}

// Vecinos sin medir. Los `.types.ts` no tienen lógica que mutar.
const measured = new Set(units.map((u) => u.source))
const outOfScope = [...groups.keys()]
  .flatMap((dir) => listSourceFiles(dir).filter((f) => path.posix.dirname(f) === dir))
  .filter((f) => !measured.has(f) && !f.endsWith('.types.ts'))
  .map((file) => {
    const tests = testsOf(file)
    return {
      file,
      unitTests: tests.filter((t) => t.layer === 'unit').length,
      integrationTests: tests.filter((t) => t.layer === 'integration').length,
      mockedBy: (mockedBy.get(file) ?? []).length,
    }
  })

// El detalle va a un archivo por lote, que lee el agente de ese lote. Al
// workflow le viaja solo este índice: el detalle entero pesa decenas de KB y
// pasarlo como argumento es caro y fácil de truncar.
const write = (file, data) => writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
mkdirSync(OUT_DIR, { recursive: true })

const index = {
  batches: batches.map((b, i) => {
    const name = `lote-${i + 1}`
    const file = `${OUT_DIR}/${name}.json`
    write(file, { name, dirs: b.dirs, units: b.units })
    return {
      name,
      dirs: b.dirs,
      file,
      sources: b.units.map((u) => u.source),
      undetected: b.units.reduce((n, u) => n + u.undetected.length, 0),
    }
  }),
  outOfScopeFile: `${OUT_DIR}/fuera-de-alcance.json`,
  outOfScopeCount: outOfScope.length,
}
write(index.outOfScopeFile, outOfScope)
write(OUT, index)

console.log(`Índice escrito en ${OUT} (es el args del workflow)`)
console.table(
  index.batches.map((b) => ({
    lote: b.name,
    carpetas: b.dirs.join(', '),
    archivos: b.sources.length,
    'sin detectar': b.undetected,
  })),
)
console.log(`Vecinos sin medir: ${outOfScope.length}`)
