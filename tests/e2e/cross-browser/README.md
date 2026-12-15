# Cross-browser smoke tests

Specs en este folder corren en 3 projects Playwright multi-browser. `webkit` y `mobile-safari` corren además `tests/e2e/admin-login.spec.ts` (el único login real con assert de `/dashboard`, para vigilar la carrera cookie/redirect de WebKit):

- `webkit` — Safari macOS-like (Desktop Safari device profile)
- `firefox` — Firefox desktop
- `mobile-safari` — iPhone 14 device profile (Safari mobile-like)

No corren en el CI (el CI instala solo Chromium): se corren local o antes de un release.

## One-time setup

```sh
# Install WebKit and Firefox browsers (Chromium ya instalado por default)
pnpm exec playwright install webkit firefox
```

## Run

```sh
# All cross-browser specs in 3 projects
pnpm test:e2e:cross-browser

# Single project
pnpm exec playwright test --project webkit
pnpm exec playwright test --project firefox
pnpm exec playwright test --project mobile-safari

# Single spec
pnpm exec playwright test tests/e2e/cross-browser/public-smoke.spec.ts --project webkit
```

## Pre-requisites

- `pnpm dev` running on `http://localhost:3000` (Playwright `webServer` config maneja esto)
- Los specs de `cross-browser/` no requieren Supabase ni seed E2E completo (son public no-auth, renderizan skeleton/empty si DB vacía). `admin-login.spec.ts` sí necesita Supabase local y el seed (`pnpm e2e:seed`)

## Qué cubre

Cada spec de `cross-browser/` corre 3 veces (una por project), efectivamente cubriendo:

| Spec                   | Coverage                                                          |
| ---------------------- | ----------------------------------------------------------------- |
| `public-smoke.spec.ts` | Landing `/`, `/explorar`, skip-to-content link                    |
| `login-smoke.spec.ts`  | `/login` input attributes, HTML5 validation, no horizontal scroll |

El número de tests por spec se mueve: para el conteo real usá `pnpm exec playwright test --project webkit --list`.

## Qué NO cubre (requiere humano)

- Magic link via email real (Safari Mail.app webview testing)
- MercadoPago Checkout full flow (sandbox real)
- Admin flows con auth más allá del login (`admin-login.spec.ts`): el storage state es Chromium-specific; ampliarlo a webkit/firefox es backlog

## Storage state strategy

Cross-browser specs **NO usan storage state**. Razón: el seed F2 entrega `adminStorageState` via worker fixture que mintea Supabase session real en chromium context. Reusar a webkit/firefox requiere:

1. Mintear session real en cada browser context (complejo, requiere refactor de fixture)
2. O dispatch shared storage state JSON entre projects (Playwright soporta pero requiere paths cross-platform handling)

F13 prioriza coverage public path (donde 99% de errores cross-browser surgen). Los demás flujos con auth quedan para un smoke manual humano.

## Referencias

- `playwright.config.ts` — definición de los projects
- [`docs/tecnico/testing-y-ci.md`](../../../docs/tecnico/testing-y-ci.md) — visión general de testing y CI
