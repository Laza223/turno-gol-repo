import { defineConfig, configDefaults } from 'vitest/config'
import path from 'path'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // No escanear worktrees anidados (.worktrees / .claude/worktrees): tienen
    // copias stale de los tests que rompen el run del árbol principal.
    // tests/e2e son specs de Playwright: vitest no puede ni colectarlos.
    // `.stryker-tmp` es la copia del repo que arma `pnpm test:mutation`: si una
    // corrida se corta queda en disco, y sin esto `pnpm test` corre cada test dos veces.
    exclude: [
      ...configDefaults.exclude,
      '**/.worktrees/**',
      '**/.claude/**',
      '**/.stryker-tmp/**',
      'tests/e2e/**',
    ],
    testTimeout: 10_000,
    hookTimeout: 30_000,
    // `pool` explícito: desde Vitest 2 el default pasó de 'threads' a 'forks'. Sin
    // esta línea los tests de integración (Postgres compartido, RLS,
    // isolation.test.ts) corren en forks paralelos y racean. Falla como flake, no
    // como crash. `maxWorkers: 1` + `isolate: false` reemplazan desde Vitest 4 a
    // `poolOptions.threads.singleThread` (`poolOptions` se removió): un solo
    // thread compartido, archivos en serie. Sin `isolate: false` cada archivo
    // abre un thread nuevo: unit tarda 5x y los pools de Postgres guardados en
    // `globalThis` no sobreviven entre archivos de integración. Lo que
    // singleThread hacía solo (reevaluar módulos y no arrastrar env ni stubs al
    // archivo siguiente) ahora lo hace tests/setup.ts.
    //
    // Los unit (`pnpm test`) corren en paralelo con `vitest.unit.config.ts`, que
    // parte de esta. Acá se queda en 1 porque esta config la usan integración y
    // aislamiento. Lo que en 2026-08 frenó el paralelo (staff-actions fallaba 2/2)
    // no era una carrera de estado: el test esperaba 1 s algo que con la CPU
    // repartida tardaba más (la primera carga de un `next/dynamic`). Esa clase de
    // test precarga el módulo en un `beforeAll` (ver testing-y-ci.md).
    pool: 'threads',
    maxWorkers: 1,
    isolate: false,
    // Con un solo worker todos los archivos lo comparten, así que un
    // `vi.stubGlobal`/`vi.stubEnv` sin deshacer se filtra a TODO lo que corra
    // después, y qué archivo lo ve depende del orden de ejecución — o sea que
    // falla como flake no reproducible. Con esto Vitest lo deshace antes de cada
    // test y el olvido deja de ser posible. No alcanza para las asignaciones
    // directas a `process.env`: esas hay que hacerlas con `vi.stubEnv()`.
    unstubEnvs: true,
    unstubGlobals: true,
    setupFiles: ['./tests/setup.ts'],
  },
  // Use the automatic JSX runtime (same as Next.js production build) so server
  // components compiled by oxc (Vite 8; `esbuild` quedó deprecado) for tests don't
  // require `import React` and can be invoked directly as functions in smoke tests
  // (see legal-pages.test.ts).
  oxc: {
    jsx: { runtime: 'automatic' },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
