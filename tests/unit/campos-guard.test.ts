import { describe, expect, it } from 'vitest'
import {
  CAMPOS_BASELINE,
  buildInventory,
  collectControlsFromSource,
  countSignals,
  diffAgainstBaseline,
  readJson,
} from '../../scripts/audit-campos/lib.mjs'

/**
 * Candado de la auditoría de campos (`docs/testing/AUDITORIA_CAMPOS.md`).
 *
 * El inventario (`pnpm audit:campos`) cuenta, por archivo, los campos que se saltean los
 * primitivos de `src/components/ui/`: `<select>`, `<textarea>` y `<input>` crudos, plata que no
 * pasa por `MoneyInput`, mails y teléfonos sin su `type`, y `z.coerce.number()` pelado. La línea
 * base (`docs/testing/campos-baseline.json`) es lo que hay hoy y SOLO PUEDE BAJAR:
 *
 *  - Un campo crudo nuevo en un archivo, o uno más en un archivo que ya tenía, pone esto en rojo.
 *  - Arreglar uno también lo pone en rojo hasta que se regenere la línea base. Es a propósito:
 *    si la línea quedara más alta que la realidad, ese margen se podría gastar después con un
 *    campo crudo nuevo sin que nada avise.
 *
 * Corre con el resto de los tests unitarios, sin navegador ni base.
 */

type Baseline = { files: Record<string, Record<string, number>> }

describe('campos de formulario — línea base', () => {
  const inventory = buildInventory()
  const current = countSignals(inventory)
  const baseline = (readJson(CAMPOS_BASELINE) as Baseline).files
  const { added, fixed } = diffAgainstBaseline(current, baseline)

  it('no aparece ningún campo nuevo que se saltee los primitivos', () => {
    expect(
      added.map((a) => `${a.file}  ${a.key}  ${a.before} → ${a.now}`),
      'Usá el primitivo de src/components/ui/ (Input, MoneyInput, SelectMenu, Textarea, Checkbox…). ' +
        'Si el campo crudo es a propósito, explicalo en docs/testing/AUDITORIA_CAMPOS.md y regenerá ' +
        'la línea base con `pnpm audit:campos --write-baseline` (el diff del PR lo deja a la vista).',
    ).toEqual([])
  })

  it('la línea base no quedó más alta que la realidad', () => {
    expect(
      fixed.map((f) => `${f.file}  ${f.key}  ${f.before} → ${f.now}`),
      'Arreglaste campos: ajustá la línea base para que no pueda volver (`pnpm audit:campos --write-baseline`).',
    ).toEqual([])
  })
})

describe('campos de formulario — el detector ve lo que tiene que ver', () => {
  const run = (source: string, file = 'src/app/(admin)/x/Form.tsx') =>
    collectControlsFromSource(file, source)

  it('marca un <select> crudo y un <textarea> crudo', () => {
    const controls = run(`
      export function F() {
        return (<div><select id="a"><option>1</option></select><textarea id="b" /></div>)
      }`)
    expect(controls.map((c) => c.signals)).toEqual([
      expect.arrayContaining(['crudo-select']),
      expect.arrayContaining(['crudo-textarea']),
    ])
  })

  it('no cuenta un <input type="hidden"> como campo', () => {
    const [hidden] = run(`export const F = () => <input type="hidden" name="x" value="1" />`)
    expect(hidden.signals.filter((s: string) => s.startsWith('crudo-input'))).toEqual([])
  })

  it('marca plata en un campo que no es MoneyInput, aunque sea un Input del sistema', () => {
    const controls = run(`
      import { Input } from '@/components/ui/input'
      export const F = () => <Input id="price" name="precioCents" type="number" />`)
    expect(controls[0].signals).toContain('dinero-sin-money-input')
  })

  it('no marca como plata un MoneyInput', () => {
    const controls = run(`
      import { MoneyInput } from '@/components/ui/money-input'
      export const F = () => <MoneyInput id="price" name="precioCents" />`)
    expect(controls[0].signals).not.toContain('dinero-sin-money-input')
  })

  it('marca mail y teléfono que no tienen su type', () => {
    const controls = run(`
      import { Input } from '@/components/ui/input'
      export const F = () => (<><Input id="email" name="email" /><Input id="telefono" name="phone" /></>)`)
    expect(controls[0].signals).toContain('email-sin-tipo')
    expect(controls[1].signals).toContain('tel-sin-tipo')
  })

  it('marca un campo numérico que pisa el valor al borrarlo (Number(e.target.value) directo)', () => {
    const controls = run(`
      import { Input } from '@/components/ui/input'
      export const F = () => <Input id="n" type="number" onChange={(e) => set(Number(e.target.value))} />`)
    expect(controls[0].signals).toContain('numero-sin-borrador')
  })

  it('también ve las otras formas de leer un número sin borrador (parseInt, +, currentTarget)', () => {
    const controls = run(`
      import { Input } from '@/components/ui/input'
      export const F = () => (
        <>
          <Input id="a" type="number" onChange={(e) => set(parseInt(e.target.value))} />
          <Input id="b" type="number" onChange={(e) => set(+e.target.value)} />
          <Input id="c" type="number" onChange={(e) => set(Number(e.currentTarget.value))} />
          <Input id="d" type="number" onChange={(e) => set(e.target.value)} />
        </>
      )`)
    expect(controls.map((c) => c.signals.includes('numero-sin-borrador'))).toEqual([
      true,
      true,
      true,
      false,
    ])
  })

  it('marca un campo con letra menor a 16 px en el teléfono (iOS hace zoom al enfocar)', () => {
    const controls = run(`
      import { Input } from '@/components/ui/input'
      export const F = () => (
        <>
          <Input id="a" className="w-24 text-sm" />
          <input id="b" type="text" className="h-11 text-[15px] md:text-sm" />
          <input id="c" type="text" className="h-11 text-base md:text-sm" />
          <input id="d" type="checkbox" className="text-sm" />
        </>
      )`)
    expect(controls.map((c) => c.signals.includes('fuente-menor-16'))).toEqual([
      true,
      true,
      false,
      false,
    ])
  })

  it('reconoce un primitivo importado con otro nombre y el default de Combobox / DatePicker', () => {
    const controls = run(`
      import Combo from '@/components/ui/combobox'
      import Fecha from '@/components/ui/date-picker'
      import { SelectMenu as Menu } from '@/components/ui/select-menu'
      export const F = () => (<><Combo id="c" /><Fecha id="d" /><Menu id="m" /></>)`)
    expect(controls.map((c) => c.kind)).toEqual(['Combobox', 'DatePicker', 'SelectMenu'])
  })

  it('un control dentro de un <label> o con aria-label no cuenta como "sin etiqueta"', () => {
    const controls = run(`
      export const F = () => (<><label>Nombre <textarea /></label><textarea aria-label="Motivo" /><textarea /></>)`)
    expect(controls.map((c) => c.signals.includes('sin-etiqueta'))).toEqual([false, false, true])
  })
})
