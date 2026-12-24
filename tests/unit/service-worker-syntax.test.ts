import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

/**
 * Guard de la clase "sed corrompió public/sw.js".
 *
 * `public/sw.js` no pasa por `pnpm lint` (solo cubre `src/`) ni lo carga
 * ningún test e2e. Hoy es el apagador del push web (se borra pasado el
 * 2027-02-01): si queda con un error de sintaxis, los navegadores que tienen
 * instalado el viejo no lo pueden dar de baja. Ya pasó que un reemplazo de
 * texto mal hecho (commit adb1729) lo dejó sin parsear en producción.
 *
 * `new vm.Script` compila sin ejecutar — alcanza para tirar SyntaxError si el
 * archivo no es JS válido, sin necesitar mocks de `self`/`addEventListener`.
 */
describe('public/sw.js es JS válido', () => {
  it('parsea sin SyntaxError', () => {
    const swPath = path.resolve(__dirname, '..', '..', 'public', 'sw.js')
    const source = readFileSync(swPath, 'utf8')

    expect(() => new vm.Script(source, { filename: swPath })).not.toThrow()
  })
})
