/**
 * Piezas compartidas por los scripts de auditoría de tests
 * (protocolo: docs/testing/AUDITORIA_TESTS.md).
 *
 * Todo acá es lectura estática: ni corre tests ni llama a un modelo. Es la capa
 * que da NÚMEROS; el juicio ("¿este test prueba el comportamiento o prueba al
 * mock?") lo hace el workflow `.claude/workflows/test-audit.js` con esto de insumo.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

export const MUTATION_REPORT = 'reports/mutation/mutation.json'
export const MUTATION_BASELINE = 'docs/testing/mutation-baseline.json'
export const HEALTH_BASELINE = 'docs/testing/test-health-baseline.json'

const posix = (p) => p.replace(/\\/g, '/')

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

export const hasFlag = (name) => process.argv.includes(`--${name}`)

/**
 * Trackeados + sin commitear, respetando .gitignore. Sin `-o` un test recién
 * escrito es invisible hasta el commit, que es justo cuando interesa medirlo.
 * `existsSync` porque `-c` sigue listando lo borrado del disco y aún no commiteado.
 */
function gitFiles(...paths) {
  return execFileSync('git', ['ls-files', '-c', '-o', '--exclude-standard', '--', ...paths], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\n')
    .filter(Boolean)
    .map(posix)
    .filter((f) => existsSync(f))
}

const LAYERS = [
  ['tests/unit/', 'unit'],
  ['tests/integration/', 'integration'],
  ['tests/e2e/', 'e2e'],
  ['tests/bot-bench/', 'bench'],
  ['src/', 'unit'],
]

export function listTestFiles() {
  return gitFiles('tests', 'src')
    .filter((f) => /\.(test|spec)\.tsx?$/.test(f))
    .map((file) => ({ file, layer: LAYERS.find(([prefix]) => file.startsWith(prefix))?.[1] }))
    .filter((t) => t.layer)
}

export const listSourceFiles = (dir) =>
  gitFiles(dir).filter((f) => /\.tsx?$/.test(f) && !/\.(test|spec|stories)\.tsx?$/.test(f))

// Saca comentarios para no contar un `it.skip(` o un `expect(` comentado. El
// `//` solo cuenta a principio de línea o después de un espacio: así no se come
// la mitad de un string con una URL adentro.
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')

const count = (src, re) => src.match(re)?.length ?? 0

// Umbral de "demasiados dobles": con 8 o más módulos reemplazados, lo que el
// test ejercita es sobre todo el cableado entre mocks. No es una prueba de que
// esté mal (por eso es aviso y no error), es dónde mirar primero.
const MOCK_HEAVY = 8

/** Métricas de UN archivo de test, todas por texto. */
export function measureTestFile({ file, layer }) {
  const src = stripComments(readFileSync(file, 'utf8'))
  const cases = count(src, /(?<![.\w])(?:it|test)(?:\.(?:only|concurrent|each|for))?\s*[(`]/g)
  const expects = count(src, /\bexpect(?:\.soft|\.poll)?\s*\(/g)
  // Aserciones que solo dicen "se llamó a tal función": no miran ningún resultado.
  const callAsserts = count(src, /\.(?:toHaveBeenCalled|toBeCalled|toHaveBeen\w*Called)\w*\s*\(/g)
  const mocks = count(src, /\bvi\.(?:mock|doMock)\s*\(/g)
  const skipped = count(src, /\b(?:it|test|describe)\.(?:skip|todo|fixme)\s*\(/g)
  const only = count(src, /\b(?:it|test|describe)\.only\s*\(/g)

  const flags = []
  if (cases > 0 && expects === 0) flags.push('sin-aserciones')
  if (only > 0) flags.push('only')
  if (skipped > 0) flags.push('salteado')
  if (expects > 0 && callAsserts === expects) flags.push('solo-llamadas')
  if (mocks >= MOCK_HEAVY) flags.push('muchos-mocks')

  return { file, layer, cases, expects, callAsserts, mocks, skipped, only, flags }
}

const RESOLVE_SUFFIXES = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']

function resolveSpecifier(fromFile, spec) {
  let base
  if (spec.startsWith('@/')) base = `src/${spec.slice(2)}`
  else if (spec.startsWith('.')) base = path.posix.join(path.posix.dirname(fromFile), spec)
  else return null
  base = path.posix.normalize(base)
  const hit = RESOLVE_SUFFIXES.map((s) => base + s).find((p) => /\.tsx?$/.test(p) && existsSync(p))
  return hit ?? null
}

/**
 * Qué archivos fuente toca un test, separando los que IMPORTA de los que
 * REEMPLAZA con `vi.mock`. La distinción es el dato: un test que mockea
 * `pricing.ts` no lo está probando, lo está esquivando.
 * Solo imports directos: alcanza para "qué test dice probar este archivo".
 */
export function testTouches(file) {
  const src = stripComments(readFileSync(file, 'utf8'))
  const collect = (re) =>
    new Set(
      [...src.matchAll(re)].map((m) => resolveSpecifier(file, m[1])).filter((p) => p !== null),
    )
  const mocked = collect(/\bvi\.(?:mock|doMock)\s*\(\s*['"]([^'"]+)['"]/g)
  const imported = collect(/(?:\bfrom|\bimport|\bimportActual)\s*\(?\s*['"]([^'"]+)['"]/g)
  return { imported, mocked }
}

const DETECTED = new Set(['Killed', 'Timeout'])
const UNDETECTED = new Set(['Survived', 'NoCoverage'])

/**
 * Resume el JSON de Stryker por archivo. Puntaje = detectados / (detectados +
 * no detectados); los mutantes ignorados o con error de compilación no cuentan.
 */
export function summarizeMutation(report) {
  return Object.entries(report.files)
    .map(([file, { source, mutants }]) => {
      const lines = source.split('\n')
      const by = (statuses) => mutants.filter((m) => statuses.has(m.status))
      const detected = by(DETECTED).length
      const undetected = by(UNDETECTED)
      const total = detected + undetected.length
      return {
        file: posix(file),
        sourceLines: lines.length,
        total,
        detected,
        survived: undetected.filter((m) => m.status === 'Survived').length,
        noCoverage: undetected.filter((m) => m.status === 'NoCoverage').length,
        score: total === 0 ? null : Math.round((detected / total) * 1000) / 10,
        undetected: undetected
          .map((m) => ({
            id: m.id,
            status: m.status,
            line: m.location.start.line,
            mutator: m.mutatorName,
            original: lines[m.location.start.line - 1]?.trim() ?? '',
            replacement: m.replacement ?? '',
          }))
          .toSorted((a, b) => a.line - b.line),
      }
    })
    .toSorted((a, b) => a.file.localeCompare(b.file))
}

export function loadMutationSummary() {
  if (!existsSync(MUTATION_REPORT)) return null
  return summarizeMutation(readJson(MUTATION_REPORT))
}
