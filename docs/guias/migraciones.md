---
tema: Migraciones de base de datos (guía)
verificado: 2026-12-13
codigo:
  - src/shared/db/migrations/
  - supabase/migrations/
  - .github/workflows/db-migrate.yml
  - tests/unit/migrations-mirror-sync.test.ts
  - scripts/sync-supabase-migrations.mjs
  - .claude/settings.json
  - package.json
---
# Migraciones de base de datos

> Guía de cómo se cambia la estructura de la base. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR. Reemplaza a este doc.

## En una línea
Cada cambio de la base es un archivo SQL escrito a mano, copiado idéntico en un segundo árbol, y **al mergear a `main` se aplica solo a producción**. Hay complejos reales usando la app: pensá cada migración como si ya estuviera en producción.

## Los dos árboles
| Árbol | Para qué | Nombre del archivo |
|---|---|---|
| `src/shared/db/migrations/` | Fuente de verdad. La usa el CI con `psql` sobre un Postgres efímero | `NNN_nombre.sql` (hoy llega a la 132) |
| `supabase/migrations/` | Espejo. Lo usan `pnpm supabase:reset` (local) y `supabase db push` (producción) | `20260424<NNN en 6 dígitos>_nombre.sql` |

- Las migraciones son SQL a mano: incluyen RLS, triggers y grants que drizzle-kit no genera.
- El espejo se **copia a mano**, con el mismo contenido byte a byte; solo cambia el nombre. `pnpm db:sync-supabase` existe (scripts/sync-supabase-migrations.mjs) pero está **denegado** en `.claude/settings.json`, igual que `db:push` y `db:migrate`. Ojo con el nombre: **`pnpm db:migrate` ejecuta `drizzle-kit push`**, igual que `db:push`. No usarlos.
- **Nunca modificar una migración existente** (la base ya la da por aplicada y no la vuelve a correr). Un arreglo es una migración nueva.
- Candado: `tests/unit/migrations-mirror-sync.test.ts` falla si falta un espejo, sobra uno, el nombre no respeta la convención, el contenido difiere, o hay hueco o duplicado en la numeración. Importa porque `supabase db push` solo mira el espejo: **una migración sin espejo no llega a producción**.

## Cómo llega a producción
1. PR con la migración y su espejo, con los seis checks en verde.
2. Merge a `main`.
3. `.github/workflows/db-migrate.yml` se dispara solo si cambió algo en `supabase/migrations/**` (o a mano con *Run workflow*): hace `supabase link`, un `db push --dry-run --linked` (deja en el log qué va a aplicar), el `db push --linked --yes` real y una verificación final que exige el texto "Remote database is up to date.".
4. Usa Supabase CLI 2.122.0, `concurrency` para que dos merges no pusheen en paralelo, environment `production` y tres secrets de GitHub: `SUPABASE_PROJECT_ID`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` (la contraseña del rol dueño de la base; sin alguno, el workflow falla en el primer paso con mensaje explícito).

**No espera al CI de `main`**: arranca a los segundos del merge. Lo que protege es el PR con los checks obligatorios.

### La carrera con Vercel
Vercel y Railway publican por integración Git, no desde el workflow. El código nuevo puede quedar arriba unos segundos antes de que termine la migración. Por eso las migraciones tienen que ser **compatibles hacia atrás**: con eso, el peor caso de la ventana es una función que todavía no anda; sin eso, es un 500.

## Expand & contract (cambios sobre lo que el código usa)
Renombrar o borrar una columna o tabla que el código en producción todavía usa rompe la app en la ventana de deploy. Un `DROP COLUMN` en el mismo release que el código está prohibido. Se hace en dos releases:

| Fase | Release | Qué se hace |
|---|---|---|
| Expand | 1 | Agregar lo nuevo sin tocar lo viejo |
| Dual-write | 1 | El código escribe en ambos y lee del viejo |
| Backfill | 1 | Copiar los datos históricos a lo nuevo |
| Switch | 2 | El código lee de lo nuevo |
| Contract | 2 o 3 | Recién ahí, dropear lo viejo |

- **Seguro sin expand & contract** (aditivo): agregar tabla, columna nullable, índice, valor de enum, o un constraint que los datos actuales ya cumplen.
- **Necesita expand & contract**: renombrar o dropear columna o tabla, cambiar tipo, agregar `NOT NULL` sin default, achicar un `CHECK`.

## Reglas al escribir el SQL
- **Idempotente**: tiene que poder correr dos veces sin error (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, `DROP TRIGGER IF EXISTS` antes de `CREATE TRIGGER`, `ADD VALUE IF NOT EXISTS`, constraints con `DROP ... IF EXISTS` previo, policies dentro de un `DO` que consulte `pg_policies`).
- **Tabla nueva con tenant**: sigue el checklist de `docs/tecnico/multi-tenancy-y-rls.md` (RLS, grants a `turnogol_app` y `turnogol_worker`).
- **Índices sobre tablas con datos**: usar `CREATE INDEX CONCURRENTLY IF NOT EXISTS`, porque el `CREATE INDEX` normal bloquea las escrituras. No puede ir dentro de una transacción (ni con `BEGIN;` explícito) y va solo en su archivo. Si falla a mitad queda un índice `INVALID`: `SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;` y dropearlo antes de reintentar. Ninguna migración existente usa `CONCURRENTLY` (las viejas indexaron tablas casi vacías: no son patrón) y no se comprobó cómo se comporta bajo `supabase db push`: probalo con `pnpm supabase:reset` antes de mergear.
- **Gotchas que ya mordieron**:
  - `CREATE OR REPLACE FUNCTION` resetea `proconfig`: borra el `SET search_path` puesto antes con `ALTER FUNCTION`. Re-declararlo en la definición.
  - Un valor de enum recién agregado no se puede usar como literal en la misma transacción (error `55P04`): comparar por `::text`.
  - Índices de expresión con funciones no `LEAKPROOF` (`lower()`, `timezone()`) no se usan bajo RLS: Seq Scan silencioso. Usar columna generada.
  - En policies RLS envolver `current_setting()` en `(SELECT ...)` para que se evalúe una vez por query y no por fila.
  - Montos en centavos `integer`; timestamps en UTC.
- **Roles de login**: las migraciones crean `turnogol_app` y `turnogol_worker` sin login; la contraseña se pone a mano fuera de las migraciones (ver `docs/tecnico/deploy-y-operacion.md`).

## Agregar una migración (paso a paso)
1. Mirar el último número en `src/shared/db/migrations/` (sin huecos ni duplicados).
2. Escribir `src/shared/db/migrations/NNN_nombre.sql`.
3. Copiarlo a mano a `supabase/migrations/20260424<NNN en 6 dígitos>_nombre.sql`, idéntico.
4. `pnpm supabase:reset` aplica todo en local sobre una base limpia. Probar también que corre dos veces seguidas sin error.
5. Correr los gates (`pnpm test:isolation`, `pnpm test:integration`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm knip`). Entorno de tests: skill `protocolo-testing`; la integración sin sus variables de entorno trunca la base local.
6. Si toca una tabla con datos en producción, avisar el efecto al dueño y esperar su OK antes de mergear: el merge la aplica.

## Si el deploy de una migración falla
1. El workflow queda **rojo** y GitHub avisa. La base queda con el schema viejo (estado seguro), pero el código nuevo ya pudo haber salido: mirar si algo se rompe.
2. Mirar el log del paso *dry run*: dice qué intentó aplicar.
3. Arreglar en un PR nuevo (**nunca editar la ya mergeada**). Si hace falta deshacer, se escribe una migración reversa y va por el flujo normal.
4. Re-disparar con *Run workflow* (`workflow_dispatch`) o esperar al próximo merge que toque migraciones.
5. Ver el estado real de producción: `SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 5;` debe coincidir con los últimos archivos de `supabase/migrations/`.

Un rollback de código (Vercel o Railway) **no revierte** migraciones; por eso se diseñan compatibles hacia atrás. Para restaurar datos ver el runbook (`docs/guias/runbook.md`): el respaldo es diario, no hay PITR.

## Lo que ya no es así
- "`pnpm db:sync-supabase` regenera el espejo": existe pero está denegado; el espejo se copia a mano.
- "Las migraciones se aplican a mano con `supabase db push`": desde el 2026-07-26 las aplica `db-migrate.yml` al mergear. Antes pasó tres veces código nuevo contra schema viejo (048 a 051, 059/061 y 060 a 066).
- Historial reparado el 2026-07-26: el registro `supabase_migrations.schema_migrations` de producción tenía fechas de aplicación en lugar de las versiones de los archivos; se reemplazó por las versiones reales sin ejecutar ninguna migración.
- Tablas `push_subscriptions` y `push_send_log`: quedaron en la base como residuo del push web eliminado; se retiran con expand & contract en una tarea técnica aparte (no hecha).

## No decidido
- Cablear una verificación en `pnpm launch:check` de que la última migración esté en ambos árboles: hoy solo la cubre el test de CI.
