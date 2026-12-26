# TurnoGol

SaaS de gestión para complejos de fútbol en Argentina (solo fútbol). Es un monolito Next.js con dos caras sobre la misma base: el **panel del complejo** (grilla de canchas, cobros, cantina, caja) y el **portal del jugador** (reserva online y RIVAL, la parte para juntar partidos). Hoy el jugador usa la web. La app nativa para iPhone y Android está en construcción en `mobile/` (Expo, proyecto aparte con su propio lockfile) y todavía no está publicada: [`docs/producto/app-jugador.md`](docs/producto/app-jugador.md).

Stack: Next.js 16 (App Router) + React 19 + TypeScript strict, Supabase (Postgres + Auth + Realtime), Drizzle ORM, MercadoPago (única pasarela), pg-boss para los jobs, Cloudflare R2 para imágenes, Resend para mail. Detalle del stack y de la arquitectura en `CLAUDE.md`.

**Dónde está el resto:** el mapa de toda la documentación está en [`docs/README.md`](docs/README.md). Cómo contribuir (PRs, CI, migraciones, deploy y rollback): [`CONTRIBUTING.md`](CONTRIBUTING.md). Contexto de producto: [`PRODUCT.md`](PRODUCT.md). Diseño: [`DESIGN.md`](DESIGN.md).

---

## Desarrollo local

Requisitos: Node 24, pnpm (la versión exacta está en `packageManager` de `package.json`) y Docker (para Supabase local). Solo pnpm: nunca npm ni npx.

```bash
pnpm install
pnpm supabase:start     # Postgres + Auth locales (la base queda en el puerto 54322)
pnpm dev                # http://localhost:3000
```

Copiá `.env.example` a `.env.local` y completá los valores. Setup completo y tests: `CONTRIBUTING.md` §1.

---

## Deploy

Es automático al mergear a `main`:

1. **Abrís un PR** y corre el CI (lint + tipos, unit, stories, integración + aislamiento, e2e, regresión visual, control de docs y, si tocás `mobile/` o `src/shared/mobile-api/`, los chequeos de la app).
2. **Mergeás a `main`**: Vercel (web) y Railway (worker de jobs) publican por su integración con Git, y `db-migrate.yml` aplica a producción las migraciones nuevas de `supabase/migrations/`.

Ninguno de los tres espera al CI de `main`. El freno es el PR: `main` exige seis checks en verde para mergear (`CONTRIBUTING.md` §3). Hay complejos reales usando la app: lo que llega a producción se avisa al dueño y espera su OK.

Rollback del código: Vercel → Deployments → promover el último deployment bueno (no toca la base). Detalle y rollback de base y worker: `CONTRIBUTING.md` §6.

Los secretos de la app (Supabase, MercadoPago, Resend, clave de cifrado, etc.) viven como variables de entorno en los paneles de Vercel y Railway, no en GitHub. El workflow de migraciones tiene sus propios secrets en GitHub: ver `docs/tecnico/base-de-datos.md`.

---

## Migraciones

Son SQL escrito a mano en `src/shared/db/migrations/NNN_nombre.sql`, copiado a mano e **idéntico** a `supabase/migrations/20260424<NNN en 6 dígitos>_nombre.sql`. Nunca se modifica una migración existente. Al mergear a `main`, un cambio en `supabase/migrations/` se aplica solo a producción. Las reglas completas están en `CONTRIBUTING.md` §5.

No se aplican migraciones a mano contra producción ni se toca la base desde el dashboard de Supabase o con SQL suelto: todo cambio de datos o de schema pasa por la app o por una migración.

`pnpm db:push`, `pnpm db:migrate` (ojo: también ejecuta `drizzle-kit push`) y `pnpm db:sync-supabase` existen en `package.json` pero están **denegados** para agentes en `.claude/settings.json`: no aplican el SQL de las migraciones (se perderían policies RLS, triggers y grants) y nunca se corren contra producción.

---

## Backups

**No hay PITR** (restaurar a cualquier minuto es un add-on pago de Supabase y no está contratado). Lo que hay es un backup físico diario (alrededor de las 03:45 UTC, 00:45 hora argentina). Si se pierden datos, se puede perder **hasta 24 horas**. Cuándo contratar PITR no está decidido.

Nunca se restaura directo sobre producción:

1. Supabase Dashboard → Settings → Backups, elegir el backup.
2. Restaurarlo en un **proyecto temporal nuevo**.
3. Verificar los datos ahí.
4. Si hacen falta filas puntuales, exportarlas con `pg_dump` / `pg_restore` e importarlas de forma selectiva en producción.

Hay un simulacro trimestral propuesto (restaurar un backup de 7 días a un proyecto temporal y correr `DATABASE_URL=<url> pnpm test:isolation`), pero es manual y no hay evidencia de que se haya hecho.

No existe un proyecto de Supabase de staging separado.

---

## Variables de entorno

El esquema real, validado con Zod, está en `src/shared/env.ts`; el listado de ejemplo en `.env.example`. Las principales:

| Variable | Dónde | Notas |
|---|---|---|
| `DATABASE_URL` | Vercel y Railway (cifrada) + `.env.local` | Conexión por el pooler de Supabase (Supavisor, puerto 6543), tanto la web como el worker. El pool del runtime es de 3 conexiones por defecto (`DATABASE_POOL_MAX`) |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel + `.env.local` | Públicas |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel (cifrada) | Nunca llega al navegador |
| `ENCRYPTION_KEY` | Vercel (cifrada) | 64 caracteres hex (32 bytes); cifra los tokens de MercadoPago de cada complejo |
| `NEXT_PUBLIC_SENTRY_DSN` / `SENTRY_DSN` | Vercel + `.env.local` | Errores del navegador y del servidor |
| `RESEND_API_KEY` | Vercel (cifrada) | Mail transaccional |
| `MP_CLIENT_ID` / `MP_CLIENT_SECRET` | Vercel (cifrada) | App de MercadoPago de Checkout Pro (OAuth por complejo, señas) |
| `MP_WEBHOOK_SECRET` / `MP_WEBHOOK_SECRET_CHECKOUT` | Vercel (cifrada) | Firma de webhooks: MercadoPago genera una clave por aplicación (Suscripciones y Checkout Pro). La primera es obligatoria en producción |
| `MP_TURNOGOL_ACCESS_TOKEN` | Vercel y Railway (cifrada) | Token de la app de Suscripciones (cobro del plan); lo exige `pnpm launch:check` |
| `IMPERSONATION_COOKIE_SECRET` | Vercel (cifrada) + `.env.local` | Obligatoria; firma la cookie de impersonación del super admin |
| `NEXT_PUBLIC_APP_URL`, `UPSTASH_REDIS_REST_*`, `R2_*` | Vercel | Obligatorias en producción (URL pública, rate limit e imágenes) |

El worker de Railway necesita además varias de estas y no valida el entorno al arrancar: la lista completa está en [`docs/tecnico/deploy-y-operacion.md`](docs/tecnico/deploy-y-operacion.md).

Reglas: `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `RESEND_API_KEY` y `SENTRY_AUTH_TOKEN` nunca llevan prefijo `NEXT_PUBLIC_`; `.env`, `.env.local` y `.env.production` están en `.gitignore`. Nunca se hardcodean credenciales, tokens ni URLs de producción. Qué variables están cargadas en cada panel externo depende de esas cuentas, no del repo.
