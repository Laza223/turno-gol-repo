# Tests E2E — TurnoGol

Playwright. Requiere Supabase local corriendo + dev server en puerto 3000.

## Inventario de specs por project

Los patrones salen de `playwright.config.ts`; si cambian, manda el config.

| Project                   | Qué corre                                                                                                                                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chromium`                | Todos los `*.spec.ts` de `tests/e2e/` salvo `mobile/`, `a11y/`, `cross-browser/` y `visual/` (la raíz, `critical-flows/` y `qa-happy-paths/`). Es el project que usa el CI, filtrado por `@critical` |
| `mobile-chrome`           | `mobile/*.spec.ts` y `capture-screenshots.spec.ts` (Pixel 5). Este último no compara nada: es un capturador manual para auditoría UX                                                                 |
| `axe-audit`               | `a11y/*.spec.ts` (`admin`, `player`, `public`, `skip-link`)                                                                                                                                          |
| `webkit`                  | `cross-browser/*.spec.ts` (`login-smoke`, `public-smoke`) y `admin-login.spec.ts`                                                                                                                    |
| `firefox`                 | `cross-browser/*.spec.ts` (`login-smoke`, `public-smoke`)                                                                                                                                            |
| `mobile-safari`           | `cross-browser/*.spec.ts` y `admin-login.spec.ts` (iPhone 14)                                                                                                                                        |
| `visual`, `visual-mobile` | Regresión visual (`visual/*.spec.ts`): ver [`docs/testing/VISUAL_REGRESSION.md`](../../docs/testing/VISUAL_REGRESSION.md)                                                                            |

**Qué corre en el CI** (`.github/workflows/ci.yml`): el job `E2E Tests` corre solo `--project chromium --grep @critical`, y el job `Regresión visual` corre `visual` y `visual-mobile`. El CI instala solo Chromium. La suite completa (`mobile-chrome`, `axe-audit`, cross-browser) se corre local antes de un release con `pnpm test:e2e` o `pnpm test:e2e:ci`.

**Projects cross-browser** (requieren webkit/firefox instalados): `webkit`, `firefox`, `mobile-safari`. Corren solo local.

## Flujos críticos taggeados `@critical`

El gate de PR corre solo los tests cuyo nombre termina en ` @critical`. Hoy hay unas 28 apariciones del tag en 13 archivos (el número se mueve: para el inventario real usá el comando de listado de abajo). Es también el subconjunto que ejecuta `pnpm test:e2e:flake-detect` (10 repeticiones, `retries=0`).

Naming convention: agregar ` @critical` al **final del string del test name**:

```ts
test('jugador reserva con seña MP @critical', async ({ page }) => { ... })
```

El `--grep @critical` hace match sobre ese sufijo.

## Cómo correr local

### Pre-requisitos

1. **Supabase local corriendo:**
   ```sh
   pnpm supabase:start
   ```
2. **Seed E2E** (crea tenants, users y datos de prueba):
   ```sh
   pnpm e2e:seed
   ```
3. **Dev server** (Playwright lo arranca automáticamente si no está corriendo; ver `playwright.config.ts` `webServer`):
   ```sh
   pnpm dev
   ```

### Comandos

| Comando                       | Qué corre                                                      | Cuándo usar                          |
| ----------------------------- | -------------------------------------------------------------- | ------------------------------------ |
| `pnpm test:e2e`               | Todos los projects (requiere webkit/firefox/safari instalados) | Full local, browsers instalados      |
| `pnpm test:e2e:ci`            | `chromium` + `mobile-chrome` + `axe-audit`                     | Simular CI localmente                |
| `pnpm test:e2e:flake-detect`  | `chromium`, solo `@critical`, 10× rerun, retries=0             | Verificar estabilidad antes de merge |
| `pnpm test:e2e:cross-browser` | `webkit` + `firefox` + `mobile-safari`                         | Cross-browser manual o pre-release   |

Para correr un spec específico:

```sh
pnpm exec playwright test booking-flow --project chromium
pnpm exec playwright test booking-flow --project chromium --headed
pnpm exec playwright test booking-flow --project chromium --debug
```

Para listar tests que matchean `@critical` sin correrlos:

```sh
pnpm exec playwright test --project chromium --grep @critical --list
```

## Troubleshooting

### Supabase no corre

```sh
pnpm supabase:start
# Si falla: supabase status para ver el estado
# Si hay conflicto de puertos: supabase stop && supabase start
```

El dev server necesita `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en `.env.local`. Sin Supabase local, los tests de auth fallan con 500.

### MercadoPago mock desactivado

`playwright.config.ts` setea `MP_MOCK_MODE=1` en el `webServer`. Si corrés el dev server manualmente con `pnpm dev`, verificar que `.env.local` tenga `MP_MOCK_MODE=1` o que el server se arranca desde Playwright. Sin MP_MOCK, el checkout real falla en E2E.

### Puerto 3000 ocupado

Playwright reutiliza el server si está corriendo (`reuseExistingServer` fuera de CI). Ojo: si ese server se arrancó sin `MP_MOCK_MODE=1`, los specs de pago fallan de forma confusa, y Next permite un solo dev server por carpeta. Si el puerto está ocupado con una instancia diferente, matar el proceso:

```sh
# Windows
netstat -ano | findstr :3000
taskkill /PID <pid> /F
```

Luego dejar que Playwright arranque el server limpio.

### Upstash creds faltantes

`playwright.config.ts` setea `UPSTASH_REDIS_REST_URL=''` y `UPSTASH_REDIS_REST_TOKEN=''` vacíos en el webServer. Esto desactiva rate limiting en E2E. Los tests que cubren rate-limiting usan stubs en vitest unit, no E2E. Si un test falla con error de Upstash, verificar que el server E2E usa las vars del config y no las de `.env.local`.

### Resend creds faltantes

`playwright.config.ts` usa `RESEND_API_KEY` del entorno y, si no hay, el placeholder `e2e-placeholder`. Los emails de magic link del jugador se leen de Inbucket (`127.0.0.1:54324`, helper `tests/e2e/_helpers/inbucket.ts`); las sesiones de admin y jugador se mintean por cookie con `buildStorageState(email)` (`tests/e2e/_helpers/auth-state.ts`), sin tipear contraseñas. No se espera email real.

### Tests `webkit`/`firefox`/`mobile-safari` fallan con "browser not found"

Instalar los browsers:

```sh
pnpm exec playwright install webkit firefox
```

Estos no se instalan en CI. Usar `pnpm test:e2e:ci` para correr sólo `chromium`, `mobile-chrome` y `axe-audit`.

## Datos de prueba

`pnpm e2e:seed` (`scripts/seed-e2e.ts`, idempotente: borra y recrea) crea dos complejos con UUIDs fijos: uno "Demo" (slug `e2e-complejo-demo`, sin seña) y uno "Seña" (slug `e2e-complejo-sena`, seña del 50 %, sin staff), más admin, segundo admin, manager, un admin sin complejo y un jugador ligado a ambos. Los IDs y las credenciales están en el propio script y en `tests/e2e/_helpers/test-credentials.ts`.

## Links

- [docs/testing/VISUAL_REGRESSION.md](../../docs/testing/VISUAL_REGRESSION.md): regresión visual
- [docs/tecnico/testing-y-ci.md](../../docs/tecnico/testing-y-ci.md): visión general de testing y CI
