/**
 * Piezas del inventario de campos de formulario (protocolo: docs/testing/AUDITORIA_CAMPOS.md).
 *
 * Todo acá es lectura estática: parsea el JSX con el compilador de TypeScript (sin tipos, sin
 * correr nada) y devuelve, por cada control, qué es, dónde está y qué señales de alarma tiene.
 * Es la capa que da NÚMEROS repetibles; el juicio visual y el comportamiento en un celular real
 * se miran a mano con la lista de chequeo del informe.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import ts from 'typescript'

export const CAMPOS_BASELINE = 'docs/testing/campos-baseline.json'

const posix = (p) => p.replace(/\\/g, '/')
export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
export const hasFlag = (name) => process.argv.includes(`--${name}`)

/** Trackeados + sin commitear, respetando .gitignore (un campo recién escrito tiene que verse). */
export function gitFiles(...paths) {
  return execFileSync('git', ['ls-files', '-c', '-o', '--exclude-standard', '--', ...paths], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\n')
    .filter(Boolean)
    .map(posix)
    .filter((f) => existsSync(f))
}

/** Los primitivos de `src/components/ui/` que son un control o parte de uno. */
export const PRIMITIVES = [
  'Input',
  'Textarea',
  'Checkbox',
  'Switch',
  'MoneyInput',
  'IntegerInput',
  'PhoneInput',
  'Combobox',
  'SelectMenu',
  'DatePicker',
  'QuantityStepper',
  'SegmentedControl',
  'ChoiceCards',
  'RadioChip',
  'RadioChipGroup',
  'ImageUploader',
  'FormField',
  'FormQuestion',
  'FieldError',
  'Label',
]

/** Lo que cuenta como "campo crudo": etiquetas del navegador que se saltean los primitivos. */
const RAW_TAGS = new Set(['input', 'select', 'textarea'])

/** `src/app/<grupo>` → zona del producto. Torneos queda aparte: fuera de alcance (flag apagado). */
export function zoneOf(file) {
  if (file.startsWith('src/app/(admin)/torneos/')) return 'torneos'
  if (file.startsWith('src/app/(admin)/')) return 'admin'
  if (file.startsWith('src/app/(player)/')) return 'player'
  if (file.startsWith('src/app/(public)/') || file.startsWith('src/app/home/')) return 'public'
  if (file.startsWith('src/app/reserva/')) return 'public'
  if (file.startsWith('src/app/(auth)/register/') || file.startsWith('src/app/onboarding/')) {
    return 'alta'
  }
  if (file.startsWith('src/app/(auth)/') || file.startsWith('src/app/select-tenant/')) return 'auth'
  if (file.startsWith('src/app/(business)/')) return 'business'
  if (file.startsWith('src/app/(super-admin)/')) return 'super-admin'
  if (file.startsWith('src/app/mock-mp/')) return 'mock'
  if (file.startsWith('src/components/ui/')) return 'ui'
  if (file.startsWith('src/components/')) return `compartido/${file.split('/')[2]}`
  return 'otro'
}

const isTestOrStory = (f) => /\.(test|spec|stories)\.tsx?$/.test(f)

/** Archivos `.tsx` de la app que se auditan (sin tests ni stories). */
export const listUiFiles = () =>
  gitFiles('src').filter((f) => f.endsWith('.tsx') && !isTestOrStory(f))

// --- lectura de props ---------------------------------------------------------------------------

/** Valor estático de un atributo JSX: string literal, `{'x'}`, o null si es dinámico/ausente. */
function attrStatic(attr) {
  const init = attr.initializer
  if (!init) return true // `<input disabled />`
  if (ts.isStringLiteral(init)) return init.text
  if (ts.isJsxExpression(init) && init.expression) {
    const e = init.expression
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text
    if (ts.isNumericLiteral(e)) return e.text
    if (e.kind === ts.SyntaxKind.TrueKeyword) return true
    if (e.kind === ts.SyntaxKind.FalseKeyword) return false
  }
  return null
}

/** Texto crudo de la expresión de un atributo (para buscar pistas en `name={…}` / `id={…}`). */
function attrText(attr, sf) {
  const init = attr.initializer
  if (!init) return ''
  return init.getText(sf)
}

function readProps(node, sf) {
  const props = new Map() // nombre → { value, text }
  let spread = false
  for (const attr of node.attributes.properties) {
    if (ts.isJsxSpreadAttribute(attr)) {
      spread = true
      continue
    }
    const name = attr.name.getText(sf)
    props.set(name, { value: attrStatic(attr), text: attrText(attr, sf) })
  }
  return { props, spread }
}

const MONEY_HINT =
  /(?:^|[^a-z])(precio|price|monto|amount|cents|centavos|pesos|se[nñ]a|deposit|importe|costo|cost|ganancia|total)(?:[^a-z]|$)/i
const EMAIL_HINT = /(?:^|[^a-z])(e-?mail|correo|mail)(?:[^a-z]|$)/i
const PHONE_HINT = /(?:^|[^a-z])(phone|tel[eé]fono|telefono|celular|whatsapp|wsp)(?:[^a-z]|$)/i

/** Una clase de tamaño de letra sin prefijo de pantalla (`md:text-sm` no cuenta: el prefijo va pegado). */
const FONT_SMALL = /(?:^|[\s'"`{(])text-(?:sm|xs|\[(?:[0-9]|1[0-5])(?:\.\d+)?px\])(?=[\s'"`})]|$)/
const FONT_OK =
  /(?:^|[\s'"`{(])text-(?:base|lg|xl|[2-9]xl|\[(?:1[6-9]|[2-9]\d)(?:\.\d+)?px\])(?=[\s'"`})]|$)/

/** ¿Es un campo donde se escribe texto (no casilla, radio, archivo, color, rango ni oculto)? */
function textEntry(c) {
  if (c.kind === 'Input' || c.kind === 'Textarea') {
    return !['checkbox', 'radio', 'file', 'range', 'color', 'hidden'].includes(c.type ?? 'text')
  }
  if (c.kind === 'crudo:textarea' || c.kind === 'crudo:select') return true
  if (c.kind === 'crudo:input') {
    return !!c.type && !['checkbox', 'radio', 'file', 'range', 'color', 'hidden'].includes(c.type)
  }
  return false
}

/**
 * Señales de un control. Cada una es un id estable: la línea base las cuenta por archivo.
 * Las que son solo aviso (`info`) se listan en el informe pero no entran al `--check`.
 */
function signalsFor(c) {
  const out = []
  const hintSource = [
    c.props.get('name')?.text,
    c.props.get('id')?.text,
    c.props.get('aria-label')?.text,
  ]
    .filter(Boolean)
    .join(' ')
  const isRaw = c.kind.startsWith('crudo:')
  const tag = c.tag
  const type = c.type

  if (isRaw && tag === 'select') out.push('crudo-select')
  if (isRaw && tag === 'textarea') out.push('crudo-textarea')
  if (isRaw && tag === 'input' && type && type !== 'hidden') {
    out.push(`crudo-input:${type === 'dinamico' ? 'dinamico' : type}`)
  }

  const typesText = type === 'text' || type === 'number' || type === 'dinamico' || type === null
  const isTextual = c.kind === 'Input' || (isRaw && tag === 'input')
  if (isTextual && typesText && type !== 'hidden' && MONEY_HINT.test(hintSource)) {
    out.push('dinero-sin-money-input')
  }
  if (isTextual && type !== 'email' && type !== 'hidden' && EMAIL_HINT.test(hintSource)) {
    out.push('email-sin-tipo')
  }
  if (isTextual && type !== 'tel' && type !== 'hidden' && PHONE_HINT.test(hintSource)) {
    out.push('tel-sin-tipo')
  }

  const labelled =
    c.props.has('id') ||
    c.props.has('aria-label') ||
    c.props.has('aria-labelledby') ||
    c.insideLabel
  // Un <input type="file" aria-hidden> lo dispara un botón visible (que sí tiene nombre): no es un campo a etiquetar.
  const ariaHidden = c.props.get('aria-hidden')?.value
  const isVisible =
    (c.kind !== 'crudo:input' || (type && type !== 'hidden')) &&
    ariaHidden !== true &&
    ariaHidden !== 'true'
  if (
    isVisible &&
    !labelled &&
    !c.spread &&
    ['Input', 'Textarea', 'crudo:input', 'crudo:textarea', 'crudo:select'].includes(c.kind)
  ) {
    out.push('sin-etiqueta')
  }

  // `onChange={(e) => set(Number(e.target.value))}` en un campo numérico: al borrar para escribir
  // otro número, `Number('')` es 0 y el valor salta solo (o el campo no se deja vaciar).
  const onChangeText = c.props.get('onChange')?.text ?? ''
  if (
    isTextual &&
    type === 'number' &&
    /(?:Number|parseInt|parseFloat)\(\s*\w+\.(?:currentTarget|target)\.value\b|\+\s*\w+\.(?:currentTarget|target)\.value\b/.test(
      onChangeText,
    )
  ) {
    out.push('numero-sin-borrador')
  }

  // iOS hace zoom al enfocar un campo con letra menor a 16 px. `text-sm` / `text-xs` / `text-[14px]`
  // sueltos (sin prefijo de pantalla) y sin un `text-base` que los pise en el teléfono.
  const classText = c.props.get('className')?.text ?? ''
  if (classText && FONT_SMALL.test(classText) && !FONT_OK.test(classText) && textEntry(c)) {
    out.push('fuente-menor-16')
  }

  if (isTextual && type === 'number' && !c.props.has('min')) out.push('info:numero-sin-min')
  if (isTextual && type === 'password' && !c.props.has('autoComplete') && !c.spread) {
    out.push('info:password-sin-autocomplete')
  }
  return out
}

/** Todos los controles de un archivo `.tsx`. */
export function collectControls(file) {
  return collectControlsFromSource(file, readFileSync(file, 'utf8'))
}

/** Lo mismo, desde un texto (los tests de la propia auditoría lo usan con fuentes de prueba). */
export function collectControlsFromSource(file, text) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)

  // Qué nombres vienen de `@/components/ui/*` (con alias): `import { Input as Foo }`.
  const fromUi = new Map() // nombre local → nombre del primitivo
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue
    const mod = st.moduleSpecifier.text
    if (!mod.startsWith('@/components/ui/') && !mod.startsWith('./') && !mod.startsWith('../'))
      continue
    const clause = st.importClause
    if (!clause) continue
    const isUi =
      mod.startsWith('@/components/ui/') ||
      (file.startsWith('src/components/ui/') && mod.startsWith('./'))
    if (!isUi) continue
    if (clause.name && PRIMITIVES.includes(clause.name.text))
      fromUi.set(clause.name.text, clause.name.text)
    const nb = clause.namedBindings
    if (nb && ts.isNamedImports(nb)) {
      for (const el of nb.elements) {
        const imported = (el.propertyName ?? el.name).text
        if (PRIMITIVES.includes(imported)) fromUi.set(el.name.text, imported)
      }
    }
  }
  // `Combobox` y `DatePicker` son `export default`: se importan con el nombre que quiera cada uno.
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue
    const mod = st.moduleSpecifier.text
    if (mod === '@/components/ui/combobox' && st.importClause?.name) {
      fromUi.set(st.importClause.name.text, 'Combobox')
    }
    if (mod === '@/components/ui/date-picker' && st.importClause?.name) {
      fromUi.set(st.importClause.name.text, 'DatePicker')
    }
  }

  const controls = []
  const labelStack = []
  const visit = (node) => {
    const isEl = ts.isJsxElement(node)
    const opening = isEl ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null
    let pushedLabel = false
    if (opening) {
      const tagName = opening.tagName.getText(sf)
      if (tagName === 'label' || tagName === 'Label') {
        labelStack.push(true)
        pushedLabel = true
      }
      const isRawTag = RAW_TAGS.has(tagName)
      const primitive = fromUi.get(tagName)
      if (isRawTag || primitive) {
        const { props, spread } = readProps(opening, sf)
        const typeProp = props.get('type')
        let type = null
        if (tagName === 'input') {
          type = typeProp
            ? typeof typeProp.value === 'string'
              ? typeProp.value
              : 'dinamico'
            : 'text'
        } else if (typeProp) {
          type = typeof typeProp.value === 'string' ? typeProp.value : 'dinamico'
        }
        const { line } = sf.getLineAndCharacterOfPosition(opening.getStart(sf))
        const control = {
          file,
          line: line + 1,
          zone: zoneOf(file),
          kind: isRawTag ? `crudo:${tagName}` : primitive,
          tag: isRawTag ? tagName : null,
          type: primitive && primitive !== 'Input' ? null : type,
          props,
          spread,
          insideLabel: labelStack.length > 0,
        }
        control.signals = signalsFor(control)
        controls.push(control)
      }
    }
    ts.forEachChild(node, visit)
    if (pushedLabel) labelStack.pop()
  }
  visit(sf)
  return controls
}

/** `z.coerce.number()` sin guardia: un `''` entra como `0` (rules/server-actions.md). */
export function coerceNumberHits(file) {
  const text = readFileSync(file, 'utf8')
  const lines = text.split('\n')
  const hits = []
  lines.forEach((ln, i) => {
    if (/^\s*(\/\/|\*)/.test(ln)) return
    if (/z\.coerce\.number\(\)/.test(ln)) hits.push(i + 1)
  })
  return hits
}

export const listSchemaFiles = () =>
  gitFiles('src').filter(
    (f) => /\.(ts|tsx)$/.test(f) && !isTestOrStory(f) && /(schema|actions|route)\.tsx?$/.test(f),
  )

/** Inventario completo: controles + `z.coerce.number()`. */
export function buildInventory() {
  const controls = listUiFiles().flatMap(collectControls)
  const coerce = listSchemaFiles()
    .map((file) => ({ file, lines: coerceNumberHits(file) }))
    .filter((c) => c.lines.length > 0)
  return { controls, coerce }
}

/**
 * Lo que la línea base cuenta: `archivo → { señal: cantidad }`, solo para controles de la app
 * (nunca `ui/`, donde los crudos son la implementación de los primitivos) y fuera de Torneos.
 * Las señales `info:*` no entran: se listan pero no frenan nada.
 */
export function countSignals({ controls, coerce }) {
  const byFile = {}
  const bump = (file, key) => {
    byFile[file] ??= {}
    byFile[file][key] = (byFile[file][key] ?? 0) + 1
  }
  for (const c of controls) {
    if (c.zone === 'ui' || c.zone === 'torneos' || c.zone === 'mock') continue
    for (const s of c.signals) if (!s.startsWith('info:')) bump(c.file, s)
  }
  for (const c of coerce) {
    if (c.file.includes('/torneos/') || c.file.includes('/tournaments/')) continue
    for (let i = 0; i < c.lines.length; i++) bump(c.file, 'coerce-number')
  }
  return Object.fromEntries(
    Object.entries(byFile)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([f, v]) => [
        f,
        Object.fromEntries(Object.entries(v).toSorted(([a], [b]) => a.localeCompare(b))),
      ]),
  )
}

/** Compara contra la línea base: lo que subió o apareció es deuda nueva; lo que bajó, mejora. */
export function diffAgainstBaseline(current, baseline) {
  const added = []
  const fixed = []
  const files = new Set([...Object.keys(current), ...Object.keys(baseline)])
  for (const file of files) {
    const cur = current[file] ?? {}
    const base = baseline[file] ?? {}
    for (const key of new Set([...Object.keys(cur), ...Object.keys(base)])) {
      const delta = (cur[key] ?? 0) - (base[key] ?? 0)
      if (delta > 0) added.push({ file, key, delta, now: cur[key] ?? 0, before: base[key] ?? 0 })
      if (delta < 0) fixed.push({ file, key, delta, now: cur[key] ?? 0, before: base[key] ?? 0 })
    }
  }
  return { added, fixed }
}
