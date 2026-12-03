# TurnoGol

Plataforma SaaS B2B2C y Marketplace para la gestión de complejos de fútbol en Argentina. Consta de un Panel Admin privado para el complejo y un Portal Público de reservas para el jugador.
Stack: Next.js 14, Supabase, Drizzle ORM, MercadoPago.

---

## Local development

```bash
pnpm install
pnpm supabase:start     # starts local Postgres + Auth on port 54322
pnpm dev                # http://localhost:3000
```

Copy `.env.example` → `.env.local` and fill in the values.

---

## Deploy process

Deploys are automatic:

1. **Open a PR** → CI runs (lint + types, unit, stories, integration + isolation, e2e, visual regression).
2. **Merge to main** → Vercel (web) and Railway (worker) deploy through their Git integrations, and
   `db-migrate.yml` applies new migrations.

As of 2026-12-03 none of those three **waits for CI**, and `main` has no required status checks: wait
for the PR checks to finish and read them before merging.

No manual deploy step is needed. Rollback: go to Vercel → Deployments → promote the previous good deployment.

App secrets (Supabase URL/keys, MercadoPago tokens, Resend API key, encryption key) live as
**encrypted environment variables in the Vercel dashboard** — not in GitHub. The production migration
workflow needs its own GitHub secrets: see `docs/operations/MIGRATIONS.md`.

---

## Running migrations manually

Migrations are SQL files at `src/shared/db/migrations/`. Apply them in order against the production database:

```bash
# Set the production DATABASE_URL, then:
for f in src/shared/db/migrations/[0-9]*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done
```

Or use the sync script (applies only unapplied migrations):

```bash
DATABASE_URL=<prod-url> pnpm db:sync-supabase
```

**Never** apply migrations directly from Supabase Studio without testing them locally first.
Always run inside a transaction (`BEGIN` / `COMMIT` / `ROLLBACK`) when executing SQL manually.

---

## Restoring a backup

Supabase Pro takes daily point-in-time backups. **Never restore directly to production.**

1. Go to Supabase Dashboard → Settings → Backups.
2. Select the desired backup point.
3. Restore to a **new temporary Supabase project**.
4. Verify the data is correct in the temporary project.
5. If you need specific rows, export them with `pg_dump` and import selectively into production.

For the quarterly backup drill: restore a 7-day-old backup to a temp project, run the
isolation test suite against it (`DATABASE_URL=<temp-project-url> pnpm test:isolation`),
confirm it passes, then delete the temp project.

---

## Environment variables

| Variable | Where | Notes |
|---|---|---|
| `DATABASE_URL` | Vercel (encrypted) + `.env.local` | Supabase Postgres connection string |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel + `.env.local` | Public Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel + `.env.local` | Public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel (encrypted) | Never exposed to browser |
| `ENCRYPTION_KEY` | Vercel (encrypted) | 64 hex chars (32 bytes) for MP token encryption |
| `NEXT_PUBLIC_SENTRY_DSN` | Vercel + `.env.local` | Browser error tracking |
| `SENTRY_DSN` | Vercel + `.env.local` | Server error tracking |
| `RESEND_API_KEY` | Vercel (encrypted) | Transactional email |
| `MP_CLIENT_ID` / `MP_CLIENT_SECRET` | Vercel (encrypted) | MercadoPago OAuth app credentials (Checkout Pro app — booking deposits) |
| `MP_WEBHOOK_SECRET` / `MP_WEBHOOK_SECRET_CHECKOUT` | Vercel (encrypted) | Webhook signing keys — one per MercadoPago app (Subscriptions / Checkout Pro) |
