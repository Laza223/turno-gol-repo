# Contribuir a TurnoGol

Guía operativa para desarrollar, testear, migrar y deployar TurnoGol. Para el contexto de producto y las decisiones, ver `CLAUDE.md` (dominio, invariantes y vetos) y [`docs/README.md`](docs/README.md) (mapa de toda la documentación). Para variables de entorno, deploy y backups, ver también `README.md`.

El repo es **público**: en commits, PRs, issues y docs no entran nombres de clientes, números de un cliente ni precios especiales. Eso vive fuera del repo (repo privado `turnogol-negocio`).

---

## 1. Setup local

Requisitos: **Node 24** (`engines` de `package.json`), **pnpm** (versión exacta en `packageManager`) y Docker (para Supabase local). Solo pnpm: nunca npm ni npx (el único `npx` es el del script `preinstall`, que bloquea otros gestores).

```bash
pnpm install

cp .env.example .env.local        # completar (ver README, sección Variables de entorno)
cp .env.test.example .env.test    # para los tests de integración (DATABASE_URL local)

pnpm supabase:start               # Postgres + Auth + Realtime en Docker (base en el puerto 54322)
pnpm supabase:reset               # aplica las migraciones del espejo supabase/migrations
pnpm dev                          # http://localhost:3000
```

Otros comandos útiles: `pnpm supabase:stop`, `pnpm jobs:start` (workers de pg-boss en local), `pnpm db:studio`, `pnpm docs:check` (control de la documentación).

La app nativa (`mobile/`, en construcción) es otro proyecto, con su propio lockfile: las dependencias y los tipos se corren parados ahí (`pnpm install`, `pnpm typecheck`). El formato y el lint salen de las herramientas de la raíz (`pnpm exec oxfmt --check mobile/src` y `pnpm exec oxlint -c mobile/.oxlintrc.json mobile/src`), así que la raíz también tiene que estar instalada.

Las policies RLS referencian los roles `turnogol_app` y `authenticated`. En el entorno local los crea `supabase/roles.sql` (lo corre el CLI de Supabase antes de las migraciones). En una Postgres pelada, sin el CLI, usá `node scripts/bootstrap-test-db.mjs`: crea los roles y aplica **todas** las migraciones de `src/shared/db/migrations/` sin llevar registro, así que **no es idempotente** y sirve solo para bases frescas (como la del CI). Apunta por defecto a `postgres://postgres:postgres@127.0.0.1:54322/postgres`; se cambia con `DATABASE_URL=<url>`.

**Cuidado con los tests de integración:** corridos sin las variables de entorno de test **truncan la base local**. Entorno y gotchas de tests: skill `protocolo-testing`. Para integración usá un `DATABASE_URL` de superusuario (con el rol `turnogol_app` del `.env.local` dieron falsos rojos).

---

## 2. Flujo de trabajo (PRs)

**Nunca se pushea directo a `main`.** Todo cambio entra por Pull Request, con los checks de §3 en verde.

1. Salí de `main` actualizada y creá una rama `<tipo>/<descripcion>`:
   ```bash
   git checkout main && git pull
   git checkout -b <tipo>/<descripcion>   # ej: feat/buscador-explorar, fix/grilla-overlap, infra/ci-cd-setup
   ```
2. **Commits atómicos** con mensaje descriptivo. Preferentemente Conventional Commits (`feat:`, `fix:`, `chore:`, `ci:`, `docs:`, `refactor:`).
3. **Antes de dar un cambio por terminado**, corré los cuatro comandos del check *Lint & Types*, más los tests que toques:
   ```bash
   pnpm format:check   # NO `pnpm format`: ese reescribe, este falla
   pnpm lint           # Oxlint + ESLint sobre src/, tests/ y scripts/
   pnpm typecheck
   pnpm knip           # un export usado solo en su propio archivo voltea el job
   ```
   Y según la zona: `pnpm test` (unit), `pnpm test:integration`, `pnpm test:isolation` (RLS, bloqueante) y `pnpm test:isolation:rol-real` (aislamiento bajo el rol real de la app).
4. Abrí el PR contra `main`. Los workflows corren solos (§4). Un PR cuya base no es `main` no dispara el CI.
5. Mergear solo con los seis checks en verde. **No hay requisito de review aprobada** (el ruleset no pide approvals). Preferir *squash merge*.

### Reglas de proceso

- **Producción.** Hay complejos reales usando la app. Cada PR que pueda afectarlos declara qué efecto tiene sobre ellos y **espera el OK del dueño antes de mergear**. Lo que toca plata o datos (MercadoPago, pg-boss, migraciones) lo requiere sí o sí. Un cambio de precio, seña por defecto o ciclo de vida de la cuenta necesita decisión escrita del dueño.
- **El candado de `main` no se saltea.** Nunca `--admin` ni saltear checks sin OK explícito del dueño: es el único freno antes de producción.
- **Evidencia, no declaraciones.** Algo se da por verificado cuando hay comando + output real (query, fila en la base, test que pasó). Un commit o un reporte que dice "arreglado" no prueba nada.
- **La base no se toca a mano.** Ni desde el dashboard de Supabase ni con SQL suelto: todo cambio de datos pasa por la app o por una migración.
- **Servicios externos.** Antes de crear algo en un servicio de terceros (por ejemplo una plantilla de WhatsApp en Meta o Kapso), mirar qué código ya publicado va a usar eso en cuanto exista.
- **Post-mortems sin culpables.** Se busca la causa del sistema; el arreglo es un cambio en el sistema (un test, una alerta, un proceso).
- **Fin de línea.** El repo fuerza **LF** (`.gitattributes`: `* text=auto eol=lf`); `*.bat` y `*.cmd` quedan en CRLF. En Windows Git normaliza al commitear.
- **Docs en Markdown.** No se corre `oxfmt` (ni `prettier --write`) sobre los `.md` de `docs/` ni de `.impeccable/`: no están formateados y el diff se llena de ruido. `pnpm format:check` solo mira `src/`, `tests/` y `scripts/`.
- **Texto visible al usuario.** Pasa por la skill `turnogol-copy` (voz de empresa, español rioplatense).
- **Si te toca arreglar un bug**, buscá la clase de bug (con `grep`: ¿dónde más pasa lo mismo?), no solo el caso.

### Trabajar con varios agentes o sesiones en paralelo

- Cada sesión trabaja en **su propio worktree**; nadie hace checkout sobre el árbol principal. No se commitea ni se pushea sin pedido explícito, y al terminar se informa qué quedó sin commitear.
- **No usar `git stash`**: la pila se comparte entre worktrees. Para saber si un rojo ya existía, compararlo contra la base en un worktree aparte.
- Los worktrees y ramas viejas de un esfuerzo se borran solo con OK del dueño.
- **Cadenas de PRs con squash.** Cuando se mergea por squash un PR de una cadena, la rama siguiente queda en conflicto con los commits viejos: se resuelve mergeando `main` en esa rama quedándose con la versión de la rama, salvo las fotos de regresión visual, que se toman de `main`. Para publicar un esfuerzo con commits ya squasheados se arma una rama limpia desde `origin/main`.
- `pnpm build` reescribe `next-env.d.ts`: hacé `git checkout next-env.d.ts` antes de commitear para que ese cambio no entre al diff.

### Dependencias

Una dependencia nueva se consulta antes de instalarla. Para un parche de seguridad **no** se usa `pnpm update <paquete>` (refresca todo lo que permita el rango y rompe pares pineados a mano): se editan solo las restricciones (versión y/o pin en `overrides` de `pnpm-workspace.yaml`), se corre `pnpm install` y se verifica con `pnpm why playwright-core` que quede una sola versión.

---

## 3. Protección de la rama `main`

`main` tiene el ruleset **`main: CI en verde`** (GitHub → Settings → Rules → Rulesets), activo desde el 2026-12-03. Se configura a mano en GitHub, no desde el repo: lo que sigue sale de la documentación del dueño y de los nombres de los jobs en `ci.yml`, no se puede comprobar desde el código.

Para mergear tienen que pasar estos seis checks del workflow **CI** (`.github/workflows/ci.yml`), buscados por nombre:

- `Lint & Types`
- `Unit Tests`
- `Integration & Isolation (BLOCKING)`
- `Stories (BLOCKING)`
- `E2E Tests`
- `Regresión visual`

No pide approvals ni que la rama esté al día con `main`. El rol admin puede saltearlo solo desde un PR, pero **no se hace sin OK del dueño**. `gitleaks` y `pnpm-audit` (`security.yml`) corren, pero no son obligatorios.

Para tener en cuenta:

- Un job **salteado cuenta como aprobado**. Un PR cuya última corrida es anterior al 2026-12-03 puede mostrar `E2E Tests` y `Regresión visual` como `skipped`: actualizá la rama antes de mergear.
- Dos PRs que pasan por separado todavía pueden romper `main` al juntarse.
- Si renombrás uno de esos jobs, actualizá el ruleset (hay un comentario en `ci.yml` que lo recuerda); si no, todos los PRs quedan esperando.
- Los PRs que abre `sentry-triage-pr.yml` usan `GITHUB_TOKEN` y GitHub no dispara el CI sobre ellos: cerralos y reabrilos. Ningún workflow debe aprobar PRs (un job de `security.yml` lo vigila).
- Si un job falla por la máquina de GitHub (por ejemplo, no levanta el contenedor), volvé a correrlo.
- Lo que se bloquea es el merge. El deploy a producción sigue sin esperar al CI de `main` (§6).

---

## 4. CI / CD

Los principales de `.github/workflows/` (el deploy a Vercel y a Railway no es un workflow, ver §6). Hay además workflows de análisis y mantenimiento (`semgrep`, `dependency-cruiser`, `react-doctor`, `indexnow`, `visual-baseline`, `sentry-triage-pr`).

| Workflow | Archivo | Dispara en | Qué hace |
|---|---|---|---|
| **CI** | `ci.yml` | push a `main` (y a `claude-code`), PRs a `main`, a mano | 8 jobs, ver abajo |
| **security** | `security.yml` | push a `main`, PRs | `gitleaks`, `pnpm-audit` (`pnpm audit --prod --audit-level=high`: falla solo ante vulnerabilidades high o critical) y el chequeo de que ningún workflow apruebe PRs |
| **Mobile** | `mobile.yml` | PRs a `main` que toquen `mobile/**`, `src/shared/mobile-api/**` o el propio workflow; a mano | Formato, lint, tipos y empaquetado de la app. No es check obligatorio |
| **DB Migrate** | `db-migrate.yml` | push a `main` que cambie `supabase/migrations/` | `--dry-run` y después aplica las migraciones nuevas a producción |

Jobs de **CI** (ninguno tiene `continue-on-error`, salvo el paso de instalar dependencias de sistema de Playwright):

- **Lint & Types** (`lint-and-types`): los cuatro comandos `pnpm format:check`, `pnpm lint` (con 4 GB de memoria para ESLint), `pnpm typecheck` y `pnpm knip`.
- **Docs** (`docs`): `scripts/docs/check-docs.mjs` (lo mismo que `pnpm docs:check`). Falla si un doc de tema no tiene frontmatter, cita un archivo que no existe o algo vuelve a citar la documentación borrada; en un PR además avisa, sin fallar, qué docs cubren código que cambió. No es check obligatorio.
- **Unit Tests** (`unit-tests`): `pnpm test` (Vitest sobre `tests/unit` y `src`).
- **Stories (BLOCKING)**: un agregador de `stories-shards` (3 shards por 2 temas, claro y oscuro) que corre `pnpm test:storybook:ci`.
- **Integration & Isolation (BLOCKING)**: levanta un service container `postgres:17-alpine`, crea los roles (`turnogol_app`, `authenticated`), aplica **todas** las migraciones de `src/shared/db/migrations/` con `psql` y corre `pnpm test:integration`, `pnpm test:isolation` y `pnpm test:isolation:rol-real`. Si una migración rompe, el job falla: el CI ya verifica que las migraciones aplican limpio. Los tests de aislamiento son bloqueantes.
- **E2E Tests** (depende de lint, unit e integración): levanta el stack local de Supabase, aplica migraciones, instala Chromium y corre solo los `@critical` en `chromium`.
- **Regresión visual** (depende de lint y unit; corre en paralelo con E2E): compara fotos de pantalla (proyectos `visual` y `visual-mobile` de Playwright). Las fotos de referencia se generan solo en Linux con el workflow `visual-baseline.yml`; el flujo completo está en `docs/testing/VISUAL_REGRESSION.md`. Si un cambio de pantalla es a propósito, la regresión se pone roja: se regeneran las fotos sobre la rama y se miran.

Un test de carrera contra doble reserva está en `tests/integration/race-double-booking.test.ts` (y afines): esa es la garantía anti-doble-booking en CI. `pnpm stress:bookings` es una prueba manual que usa el endpoint `/api/e2e/create-booking`, que exige además `E2E_ENDPOINT_SECRET` (mínimo 16 caracteres, header `x-e2e-secret`); no es gate de deploy.

---

## 5. Migraciones (SQL versionado)

La estrategia hacia producción es **SQL versionado a mano**, no `drizzle-kit push`.

> `pnpm db:push` y `pnpm db:migrate` (ojo: **`db:migrate` también ejecuta `drizzle-kit push`**) y `pnpm db:sync-supabase` están **denegados** en `.claude/settings.json`. `drizzle-kit push` difunde el schema de Drizzle por introspección y no aplica el SQL de las migraciones: se perderían policies RLS, triggers, `FORCE RLS`, grants y seeds. Nunca se corre contra producción.

### Dos copias, idénticas

- **Fuente:** `src/shared/db/migrations/NNN_nombre.sql` (prefijo numérico de 3 dígitos). Es la que aplican el CI y `bootstrap-test-db.mjs`.
- **Espejo:** `supabase/migrations/20260424<NNN en 6 dígitos>_nombre.sql` (por ejemplo `132_sellers.sql` ↔ `20260424000132_sellers.sql`). Lo usan `pnpm supabase:reset` en local y `db-migrate.yml` en producción.

El espejo se **copia a mano, idéntico** a la fuente. Si divergen, falla `tests/unit/migrations-mirror-sync.test.ts`. (Existe `pnpm db:sync-supabase` para regenerarlo, pero está denegado: no lo uses.)

### Flujo para crear una migración

1. Crear `src/shared/db/migrations/NNN_nombre.sql` con el siguiente número correlativo, e incluir RLS, triggers y grants que hagan falta (drizzle-kit no los genera). Idealmente idempotente (`IF NOT EXISTS`).
2. Copiarla idéntica al espejo `supabase/migrations/20260424<NNN en 6 dígitos>_nombre.sql`.
3. Aplicar y testear en local (`pnpm supabase:reset`, o `node scripts/bootstrap-test-db.mjs` contra una base de prueba nueva).
4. Correr `pnpm test:integration`, `pnpm test:isolation` y el test del espejo.
5. Commitear la `.sql` nueva, el espejo y el código que la necesita, juntos.

### Reglas

- **Append-only.** Nunca se modifica ni se borra una migración ya existente. Para revertir se escribe una migración nueva (roll-forward). Los valores de ENUM agregados son irreversibles pero aditivos.
- **Al mergear a `main`, un cambio en `supabase/migrations/` se aplica solo a producción.** Si el deploy de una migración falla, el workflow queda rojo y la base conserva el schema viejo: se arregla con un PR nuevo y *Run workflow*.
- **Expand & contract.** El código nuevo puede quedar arriba unos segundos antes de que la migración termine, y un rollback de código no revierte migraciones. Un `DROP COLUMN` o un renombre en el mismo release que el código rompe la ventana de deploy: se hace en dos releases. Detalle en `docs/tecnico/base-de-datos.md`.
- Nunca aplicar migraciones desde el Supabase Studio ni a mano contra producción.

---

## 6. Deploy y rollback

### Deploy

Es **automático** al mergear a `main`: Vercel (web) y Railway (worker) publican por su integración con Git, y `db-migrate.yml` aplica las migraciones nuevas. No hay paso manual ni un workflow de deploy. **Ninguno de los tres espera al CI de `main`**: el freno está antes, en los seis checks del PR (§3). (Que Vercel y Railway estén conectados por Git es configuración de esas cuentas, no se ve en el repo.)

Los secretos de la app viven como variables de entorno en Vercel y Railway; los del workflow de migraciones, en GitHub (`docs/tecnico/base-de-datos.md`).

**Worker (pg-boss).** Corre en Railway (`Dockerfile.worker`, `railway.toml`) con `node --import tsx src/shared/jobs/run-workers.ts`, **no** con `pnpm jobs:start`: con pnpm en el medio el SIGTERM no llega y pg-boss no se apaga bien. Una réplica con reinicio automático y healthcheck `/health` en cada deploy. La web y el worker usan `DATABASE_URL` por el pooler de Supabase (puerto 6543); el pool del runtime es de 3 conexiones por defecto.

### Rollback

**Web (Vercel):** Dashboard → Deployments → elegir el último deployment bueno → *Promote to Production* (o `vercel rollback`; alternativa: `git revert` y push por PR). Es rápido y no toca la base. Después se verifica con `/api/status` (200) y `/api/health`.

**Worker (Railway):** *Redeploy* del deployment anterior. Es seguro porque pg-boss guarda los jobs en Postgres.

**Base de datos:**
- Se crea una migración reversa (un `.sql` nuevo que deshaga el cambio) y se deploya por el flujo normal.
- Un rollback de código **no revierte** las migraciones ya aplicadas: por eso se diseñan compatibles hacia atrás (expand & contract).
- Para un incidente mayor o corrupción de datos: **no hay PITR**; el respaldo es un backup físico diario, así que se pueden perder hasta 24 horas. Se restaura a un proyecto temporal de Supabase (nunca directo sobre producción), se verifica y se importa de forma selectiva con `pg_dump` / `pg_restore`. Ver `README.md`, sección Backups.

---

## 7. Pendientes de infraestructura (decisión del dueño)

- **Proyecto de Supabase de staging** separado de dev y producción: no existe.
- **PITR:** no está contratado; cuándo contratarlo no está decidido.
- **Simulacro trimestral de backup** (restaurar un backup de 7 días a un proyecto temporal y correr `pnpm test:isolation`): propuesto, es manual y no hay evidencia de que se haya hecho.
- **Alta disponibilidad del worker:** hoy hay una réplica; subir a dos es seguro porque pg-boss usa locking y no duplica jobs.

---

## 8. Documentación

El mapa de toda la documentación está en [`docs/README.md`](docs/README.md). Los documentos raíz tienen roles distintos: `PRODUCT.md` es el contexto de para quién y para qué es el producto, `CLAUDE.md` es la instrucción del proyecto (solo dominio; los gotchas por zona van en `.claude/rules/`) y `DESIGN.md` es la única autoridad de diseño. Cuando el código y un doc se contradicen, manda el código: se corrige el doc en el mismo PR. Ante una contradicción entre docs, se señala en vez de elegir en silencio.
