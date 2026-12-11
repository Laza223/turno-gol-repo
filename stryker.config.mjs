// Mutation testing: Stryker cambia el código de a una cosa por vez (un `>` por
// `>=`, un `+` por `-`, un `if` que siempre da true) y vuelve a correr los tests
// que cubren esa línea. Si ninguno falla, ese cambio "sobrevivió": hay un bug
// posible que la suite no vería. Es la única medida de la CALIDAD de los tests;
// la cobertura solo dice qué líneas se ejecutan, no si alguien mira el resultado.
//
// Uso y protocolo completo: docs/testing/AUDITORIA_TESTS.md
//   pnpm test:mutation                              → alcance por defecto (abajo)
//   pnpm test:mutation --mutate "src/modules/x/**"  → otro alcance, puntual
//   pnpm test:mutation:check                        → compara contra la línea base

// Alcance por defecto: lógica PURA de plata y de tiempo, la que se prueba con
// tests unitarios. Los services que hablan con la DB quedan afuera a propósito
// (ver vitest.mutation.config.ts): medirlos con unitarios daría falsos huecos.
// Agregar un archivo acá es agregarlo a la línea base que el ratchet protege.
const MONEY_AND_TIME = [
  'src/modules/billing/pricing.ts',
  'src/modules/billing/cancelable-statuses.ts',
  'src/modules/billing/subscription-reconcile.service.ts',
  'src/modules/payments/money.ts',
  'src/modules/payments/webhook-auth.ts',
  'src/modules/payments/mp-circuit-breaker.ts',
  'src/modules/payments/mp-token-refresh.ts',
  'src/modules/cashflow/totals.ts',
  'src/modules/cashflow/street-money-window.ts',
  // Precio de cada turno y cuenta de la seña. `modules/bookings/deposit.ts` NO
  // va: solo reexporta `calcDepositCents` de acá y no tiene nada que mutar.
  'src/lib/booking/pricing.ts',
  // Saldo de un turno (`summarizeBookingCharges`). Vivía en `booking.charges.ts`,
  // que ahora queda AFUERA: lo único propio que le queda es `writtenOffCentsSql`,
  // un fragmento SQL que solo se prueba contra la base (integración, p. ej.
  // `booking-charges-batch.test.ts`). Medido con unitarios, sus 2 mutantes
  // sobreviven siempre: sería un hueco falso, mismo criterio que los services.
  'src/modules/bookings/booking-balance.ts',
  // Resumen del día de caja: `byMethod` neto contra `collectedByMethod` sin egresos.
  'src/modules/cashflow/day-summary.ts',
  'src/modules/bookings/refund-policy.ts',
  'src/modules/bookings/refund-outcome.ts',
  'src/modules/bookings/cancellation-preview.ts',
  'src/modules/bookings/late-cancel.ts',
  'src/modules/bookings/guest-late-cancel.ts',
  'src/modules/bookings/booking.state-machine.ts',
  'src/modules/bookings/booking.overlap.ts',
  'src/modules/bookings/paid-period.guard.ts',
  'src/shared/time/operating-day.ts',
  'src/shared/time/physical-range.ts',
  'src/shared/time/art-date.ts',
  'src/shared/time/week-days.ts',
]

const config = {
  testRunner: 'vitest',
  // Explícito: con el node_modules estricto de pnpm el autodescubrimiento de
  // plugins no siempre encuentra el runner.
  plugins: ['@stryker-mutator/vitest-runner'],
  vitest: { configFile: 'vitest.mutation.config.ts' },
  mutate: MONEY_AND_TIME,

  // Stryker trabaja sobre una COPIA del repo (nunca toca el árbol de trabajo).
  // Esto es lo que no se copia: carpetas pesadas que ningún test unitario lee.
  // `.claude` y `.worktrees` tienen copias enteras del repo adentro.
  // La barra inicial NO es opcional: sin ella el patrón matchea a cualquier
  // profundidad, y `supabase` se lleva puesto `src/lib/supabase` (y `reports`,
  // `src/modules/reports`): los tests fallan con "Cannot find package".
  ignorePatterns: [
    '/.claude',
    '/.worktrees',
    '/.next',
    '/.design-sync',
    '/storybook-static',
    '/playwright-report',
    '/test-results',
    '/reports',
    '/docs',
    '/supabase',
  ],
  tempDirName: '.stryker-tmp',
  // Por defecto la copia solo se borra si la corrida termina bien; una que falla
  // deja cientos de MB en disco. Así se borra siempre.
  cleanTempDir: 'always',

  // Segunda corrida en adelante: solo se re-prueban los mutantes de archivos (o
  // tests) que cambiaron. Es lo que hace viable correrlo seguido.
  incremental: true,
  incrementalFile: 'reports/mutation/incremental.json',

  reporters: ['progress', 'clear-text', 'json', 'html'],
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  clearTextReporter: { logTests: false, reportTests: false, allowColor: false },

  // Sin umbral global: un número único para todo el alcance esconde al archivo
  // que empeora detrás del que mejora. El control es por archivo y lo hace
  // `pnpm test:mutation:check` contra docs/testing/mutation-baseline.json.
  thresholds: { high: 90, low: 75, break: null },

  // Un mutante que deja un loop infinito se corta solo; el margen es amplio
  // porque la suite corre en un único hilo compartido (vitest.config.ts).
  timeoutMS: 20000,
  concurrency: 4,
  // La corrida inicial tarda ~1 minuto. El 2026-11-29 se colgó una vez (13
  // minutos hasta que Stryker la cortó) y al reintentar pasó sin cambiar nada:
  // con esto un cuelgue se corta rápido. Si pasa, la primera respuesta es reintentar.
  dryRunTimeoutMinutes: 6,
}

export default config
