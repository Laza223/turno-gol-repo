import { defineConfig, mergeConfig } from 'vitest/config'
import base from './vitest.config'

// Config que usa Stryker (`pnpm test:mutation`) para medir si los tests atrapan
// un cambio en el código. Es la de siempre, restringida a los tests que no
// necesitan Postgres: cada mutante vuelve a correr los tests que lo cubren, y
// hacerlo contra la DB compartida de integración tardaría horas y racearía.
//
// Consecuencia que hay que tener presente al leer el reporte: un archivo cuya
// lógica se prueba SOLO en `tests/integration` sale acá como "sin cobertura"
// aunque esté bien probado. Por eso el alcance por defecto de
// `stryker.config.mjs` es lógica pura, no services que hablan con la DB.
//
// Solo `.test.ts`, sin `.test.tsx`: los tests que renderizan una página entera
// importan medio repo, así que "cubren" cualquier archivo de plata sin mirar su
// resultado. Dejarlos adentro infla el puntaje (matan mutantes de casualidad, al
// romper el render) y ata la medición a que estén verdes pantallas que no tienen
// nada que ver. La lógica de plata se tiene que defender con tests de lógica.
export default mergeConfig(
  base,
  defineConfig({
    test: {
      include: ['tests/unit/**/*.test.ts', 'src/**/*.test.ts'],
      // Acá los tests corren instrumentados y con varios procesos de Stryker a
      // la vez: uno que en `pnpm test` tarda 2 s puede pasar los 10 s del límite
      // normal, y UN timeout en la corrida inicial aborta toda la medición. El
      // corte de un mutante colgado no depende de esto: lo pone Stryker
      // (`timeoutMS`), calculado sobre lo que tardó cada test en la corrida inicial.
      testTimeout: 60_000,
      hookTimeout: 120_000,
    },
  }),
)
