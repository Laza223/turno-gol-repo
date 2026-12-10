import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parse } from 'postcss'
import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/app/(admin)/canchas/components/pricing-grid/cell-utils'

/**
 * El borde de un campo (`--input`) es el único indicio de dónde termina el campo: WCAG 1.4.11 pide
 * 3:1 contra lo que lo rodea. Con el `--input` viejo (el mismo gris de `--border`) daba 1,5:1 en
 * claro y 1,2:1 en oscuro y no se veía. Este test lee globals.css y falla si alguien lo vuelve a
 * bajar. `--border` (divisores) no entra: separar superficies no necesita 3:1.
 */
const root = path.resolve(__dirname, '..', '..')
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8')
const css = read('src/app/globals.css')

/** Valor de un token en un bloque de tema (`:root` o `.dark`), sin pasar por el navegador. */
function token(selector: ':root' | '.dark', name: `--${string}`): string {
  let value: string | undefined
  parse(css).walkRules(selector, (rule) => {
    if (rule.selector !== selector) return
    rule.walkDecls(name, (decl) => {
      value = decl.value
    })
  })
  if (value === undefined) throw new Error(`globals.css: ${selector} no declara ${name}`)
  return value
}

/** "214 20% 57%" (el formato de los tokens de shadcn, sin `hsl()`) → [r, g, b] de 0 a 255. */
function hslToRgb(triplet: string): number[] {
  const m = triplet.match(/^\s*(-?[\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*$/)
  if (!m) throw new Error(`token HSL ilegible: "${triplet}"`)
  const h = Number(m[1])
  const s = Number(m[2]) / 100
  const l = Number(m[3]) / 100
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255)
  }
  return [f(0), f(8), f(4)]
}

const ratio = (selector: ':root' | '.dark', foreground: `--${string}`, surface: `--${string}`) =>
  contrastRatio(hslToRgb(token(selector, foreground)), hslToRgb(token(selector, surface)))

describe('borde de los campos (--input) — WCAG 1.4.11', () => {
  // Un campo vive sobre la tarjeta (lo normal) o suelto sobre el fondo de página: en claro el
  // fondo es gris y el borde contrasta menos con él, en oscuro es el más oscuro y contrasta más.
  it.each([
    [':root', 'claro', '--card'],
    [':root', 'claro', '--background'],
    ['.dark', 'oscuro', '--card'],
    ['.dark', 'oscuro', '--background'],
  ] as const)('en %s (%s) llega a 3:1 contra %s', (selector, _theme, surface) => {
    expect(ratio(selector, '--input', surface)).toBeGreaterThanOrEqual(3)
  })

  it('el hover de un campo no suaviza el borde: ninguna primitiva usa `hover:border-input/NN`', () => {
    // `border-input/80` mezcla el borde con la tarjeta: en claro lo aclara y en oscuro lo apaga,
    // o sea que en los dos temas baja del 3:1 justo cuando el mouse está encima. Se recorre toda
    // la carpeta de primitivas para que un campo nuevo no lo copie.
    const primitives = readdirSync(path.join(root, 'src/components/ui'))
      .filter((name) => name.endsWith('.tsx'))
      .map((name) => `src/components/ui/${name}`)
    expect(primitives).toContain('src/components/ui/input.tsx')
    for (const file of [
      ...primitives,
      'src/app/(super-admin)/super-admin/tenants/_components/tenants-filters.tsx',
    ]) {
      expect(read(file), file).not.toMatch(/hover:border-input\//)
    }
  })
})
