#!/usr/bin/env node
/**
 * Inventario de salud de la suite: cuántos tests hay por capa y cuáles tienen
 * una señal de alarma que se ve sin correrlos. Tarda segundos.
 *
 *   pnpm test:health                    → tabla
 *   pnpm test:health --json             → todo, por archivo (insumo de packet.mjs)
 *   pnpm test:health --check            → falla si aparece deuda NUEVA
 *   pnpm test:health --write-baseline   → acepta el estado actual como línea base
 *
 * Señales:
 *   sin-aserciones  hay casos pero ningún `expect`: pasa siempre           (bloquea)
 *   only            un `.only` olvidado apaga en silencio al resto         (bloquea)
 *   salteado        `.skip` / `.todo` / `.fixme`                           (bloquea)
 *   solo-llamadas   todo `expect` es "se llamó a X": no mira un resultado  (aviso)
 *   muchos-mocks    8 o más módulos reemplazados por dobles                (aviso)
 *
 * `--check` es un ratchet: la deuda que ya está en la línea base se tolera, la
 * que aparece después no. No compara totales (un total esconde que se arregló un
 * archivo y se rompió otro): compara archivo por archivo. Un `.skip` legítimo se
 * acepta regenerando la línea base, y así queda a la vista en el diff del PR.
 */
import { existsSync, writeFileSync } from 'node:fs'
import { HEALTH_BASELINE, hasFlag, listTestFiles, measureTestFile, readJson } from './lib.mjs'

const BLOCKING = ['sin-aserciones', 'only', 'salteado']
const WARNING = ['solo-llamadas', 'muchos-mocks']

const files = listTestFiles().map(measureTestFile)
const flagged = (flag) =>
  files
    .filter((f) => f.flags.includes(flag))
    .map((f) => f.file)
    .toSorted()

const byLayer = {}
for (const f of files) {
  const layer = (byLayer[f.layer] ??= { files: 0, cases: 0, expects: 0, mocks: 0 })
  layer.files += 1
  layer.cases += f.cases
  layer.expects += f.expects
  layer.mocks += f.mocks
}

const current = Object.fromEntries([...BLOCKING, ...WARNING].map((flag) => [flag, flagged(flag)]))

if (hasFlag('json')) {
  console.log(JSON.stringify({ byLayer, flags: current, files }, null, 2))
} else if (hasFlag('write-baseline')) {
  // Solo las señales: los totales por capa cambian con cada test nuevo y
  // meterían ruido en el diff de un archivo que existe para leerse en un PR.
  writeFileSync(HEALTH_BASELINE, `${JSON.stringify({ flags: current }, null, 2)}\n`)
  console.log(`Línea base escrita en ${HEALTH_BASELINE}`)
} else {
  console.table(byLayer)
  console.table(Object.fromEntries(Object.entries(current).map(([k, v]) => [k, v.length])))
}

if (hasFlag('check')) {
  if (!existsSync(HEALTH_BASELINE)) {
    console.error(`No existe ${HEALTH_BASELINE}. Generala con: pnpm test:health --write-baseline`)
    process.exit(1)
  }
  const baseline = readJson(HEALTH_BASELINE).flags
  const added = (flag) => current[flag].filter((f) => !(baseline[flag] ?? []).includes(f))
  const fixed = (flag) => (baseline[flag] ?? []).filter((f) => !current[flag].includes(f))

  let failed = false
  for (const flag of BLOCKING) {
    for (const file of added(flag)) {
      failed = true
      console.error(`✗ ${flag}: ${file}`)
    }
  }
  for (const flag of WARNING) {
    for (const file of added(flag)) console.warn(`! ${flag} (aviso): ${file}`)
  }
  const cleaned = [...BLOCKING, ...WARNING].flatMap(fixed).length
  if (cleaned > 0) {
    console.log(
      `${cleaned} señal(es) de la línea base ya no aplican. Para que no puedan volver: pnpm test:health --write-baseline`,
    )
  }
  if (failed) {
    console.error(
      '\nDeuda nueva en los tests (arriba). Si es deliberada, regenerá la línea base y justificá el cambio en el PR.',
    )
    process.exit(1)
  }
  console.log('✓ Sin deuda nueva en los tests.')
}
