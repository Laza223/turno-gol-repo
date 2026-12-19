import { readFile } from 'node:fs/promises'
import { BaseSequencer, type TestSpecification } from 'vitest/node'

// La misma expresión con la que Vitest lee `// @vitest-environment <nombre>`
// (`detectCodeBlock` en vitest/dist). El orden se arma antes de que Vitest la lea.
const ENVIRONMENT_DOCBLOCK = /@(?:vitest|jest)-environment\s+([\w-]+)\b/

/**
 * Ordena la cola de `pnpm test` agrupando los archivos por entorno (`node` y
 * `happy-dom`), y dentro de cada grupo deja el orden de Vitest: los que fallaron
 * antes primero y después los más lentos.
 *
 * Por qué: con `isolate: false` Vitest reusa un worker para el archivo siguiente
 * solo si ese archivo pide el mismo entorno (`isEqualRunner` en vitest/dist). Su
 * orden por defecto, por duración, mezcla los dos entornos, así que con varios
 * workers casi cada archivo tiraba el worker y arrancaba otro, que volvía a cargar
 * React, happy-dom y el setup desde cero. Medido (2026-12-19, 8 workers, notebook de
 * 16 hilos): con el orden de Vitest el proceso gastaba seis veces la CPU de la corrida
 * en serie y tardaba casi lo mismo (351 s contra 368 s); agrupados, 124-158 s. Cada
 * worker cambia de entorno una sola vez en toda la corrida.
 */
export class EnvironmentSequencer extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const sorted = await super.sort(files)
    const environments = await Promise.all(
      sorted.map(async (spec) => {
        const code = await readFile(spec.moduleId, 'utf8').catch(() => '')
        return code.match(ENVIRONMENT_DOCBLOCK)?.[1] ?? spec.project.config.environment
      }),
    )
    // El primer grupo es el del archivo que Vitest pone primero (el más lento), así
    // los archivos largos arrancan al principio y no estiran el final de la corrida.
    const groups = new Map<string, TestSpecification[]>()
    sorted.forEach((spec, i) => {
      const environment = environments[i] ?? spec.project.config.environment
      const group = groups.get(environment)
      if (group) group.push(spec)
      else groups.set(environment, [spec])
    })
    return [...groups.values()].flat()
  }
}
