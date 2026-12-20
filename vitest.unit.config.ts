import { defineConfig, mergeConfig } from 'vitest/config'
import base from './vitest.config'
import { EnvironmentSequencer } from './tests/environment-sequencer'

// Config de `pnpm test`: los unit (`tests/unit` y los co-ubicados en `src`) en
// paralelo. La de siempre (`vitest.config.ts`) sigue con un solo worker porque
// la usan integración y aislamiento, que comparten Postgres: cualquier corrida
// que no pase por acá sigue en serie.
//
// `include` acotado a propósito: con esta config, un `vitest run` sin filtro
// nunca levanta `tests/integration` en paralelo.
export default mergeConfig(
  base,
  defineConfig({
    test: {
      include: ['tests/unit/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
      // La mitad de los hilos: en una notebook de 16 hilos son 8, que fue lo más
      // rápido medido (16 tardaba más y dejaba la máquina sin memoria). En el
      // runner de CI (4 vCPU) son 2.
      maxWorkers: '50%',
      // Agrupa por entorno para que cada worker se reuse (ver el archivo).
      sequence: { sequencer: EnvironmentSequencer },
    },
  }),
)
