#!/usr/bin/env node
/**
 * Inventario de campos de formulario: qué controles hay, dónde, y cuáles se saltean los
 * primitivos de `src/components/ui/`. Tarda segundos y no necesita servidor ni base.
 *
 *   pnpm audit:campos                    → resumen por primitivo y por zona
 *   pnpm audit:campos --crudos           → cada control crudo con archivo:línea y sus señales
 *   pnpm audit:campos --json             → todo, por control (insumo del informe)
 *   pnpm audit:campos --check            → falla si aparece deuda NUEVA respecto de la línea base
 *   pnpm audit:campos --write-baseline   → acepta el estado actual como línea base
 *
 * Señales (las que cuentan, por archivo, en la línea base):
 *   crudo-select          `<select>` del navegador: el desplegable nativo sin estilo
 *   crudo-textarea        `<textarea>` a mano, sin el primitivo
 *   crudo-input:<tipo>    `<input>` a mano (text, email, number, checkbox, date…); `hidden` no cuenta
 *   dinero-sin-money-input  un campo que habla de plata (precio, monto, seña…) que no es `MoneyInput`
 *   email-sin-tipo        campo de mail que no es `type="email"`
 *   tel-sin-tipo          campo de teléfono que no es `type="tel"` ni `PhoneInput`
 *   sin-etiqueta          control sin `id`, sin `aria-label(ledby)` y fuera de un `<label>`
 *   coerce-number         `z.coerce.number()` pelado: un campo vacío llega como `0`
 *
 * `--check` es un ratchet igual que `pnpm test:health --check`: la deuda que ya está se tolera,
 * la que aparece después no, y se compara archivo por archivo (un total esconde que se arregló
 * un archivo y se rompió otro). Lo que se arregla se anota regenerando la línea base.
 */
import { existsSync, writeFileSync } from 'node:fs'
import {
  CAMPOS_BASELINE,
  PRIMITIVES,
  buildInventory,
  countSignals,
  diffAgainstBaseline,
  hasFlag,
  readJson,
} from './lib.mjs'

const inventory = buildInventory()
const counts = countSignals(inventory)
const { controls } = inventory

const plain = (c) => ({
  file: c.file,
  line: c.line,
  zone: c.zone,
  kind: c.kind,
  type: c.type,
  spread: c.spread,
  props: [...c.props.keys()],
  signals: c.signals,
})

if (hasFlag('json')) {
  console.log(
    JSON.stringify({ controls: controls.map(plain), coerce: inventory.coerce, counts }, null, 2),
  )
} else if (hasFlag('write-baseline')) {
  writeFileSync(CAMPOS_BASELINE, `${JSON.stringify({ files: counts }, null, 2)}\n`)
  console.log(`Línea base escrita en ${CAMPOS_BASELINE}`)
} else if (hasFlag('crudos')) {
  for (const c of controls.filter((x) => x.kind.startsWith('crudo:') && x.zone !== 'ui')) {
    const t = c.type && c.type !== 'text' ? `[${c.type}]` : ''
    console.log(`${c.file}:${c.line}  ${c.zone}  ${c.kind}${t}  ${c.signals.join(' ') || '-'}`)
  }
} else {
  const zones = [...new Set(controls.map((c) => c.zone))].toSorted()
  const table = {}
  for (const kind of [...PRIMITIVES, 'crudo:input', 'crudo:select', 'crudo:textarea']) {
    const row = {}
    for (const z of zones) {
      const n = controls.filter((c) => c.kind === kind && c.zone === z).length
      if (n) row[z] = n
    }
    if (Object.keys(row).length) table[kind] = row
  }
  console.table(table)
  const bySignal = {}
  for (const file of Object.values(counts)) {
    for (const [k, v] of Object.entries(file)) bySignal[k] = (bySignal[k] ?? 0) + v
  }
  console.table(
    Object.fromEntries(
      Object.entries(bySignal)
        .toSorted(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, { cantidad: v }]),
    ),
  )
}

if (hasFlag('check')) {
  if (!existsSync(CAMPOS_BASELINE)) {
    console.error(`No existe ${CAMPOS_BASELINE}. Generala con: pnpm audit:campos --write-baseline`)
    process.exit(1)
  }
  const baseline = readJson(CAMPOS_BASELINE).files
  const { added, fixed } = diffAgainstBaseline(counts, baseline)
  if (added.length > 0) {
    console.error('\nCampos nuevos que se saltean los primitivos (o señales nuevas):')
    for (const a of added) console.error(`  ${a.file}  ${a.key}  ${a.before} → ${a.now}`)
    console.error(
      '\nUsá el primitivo de src/components/ui/ (Input, MoneyInput, SelectMenu, Textarea…).',
    )
    process.exit(1)
  }
  if (fixed.length > 0) {
    console.log(
      `\n${fixed.length} señal(es) de la línea base ya no aplican. Para que no puedan volver: pnpm audit:campos --write-baseline`,
    )
  }
}
