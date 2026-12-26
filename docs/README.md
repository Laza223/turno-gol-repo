# Documentación de TurnoGol

Esta carpeta es la **fuente de verdad** de TurnoGol: cómo funciona hoy, qué se decidió y por qué. Se rehízo entera el 2026-12-13, comprobando cada dato contra el código. La documentación anterior (`docs/spec/`, `docs/decisions/`, `docs/planning/`, etc.) se borró: sigue en el historial de git, pero no vale como referencia.

## Reglas

1. **El código manda** sobre cómo funciona hoy. Si un doc dice otra cosa, el doc está mal: se corrige en el mismo PR.
2. **Un tema, un doc.** No se crean docs paralelos ("v2", "plan", "nuevo"). Lo que cambia se edita en el doc del tema; lo que deja de valer pasa a su sección "Lo que ya no es así".
3. **Cada doc de tema tiene en su frontmatter `codigo:`** las carpetas o archivos que cubre. Si un PR toca esos paths y cambia comportamiento, actualiza el doc en el mismo PR.
4. **Cada decisión nueva** va a la sección "Por qué" del doc del tema y suma una línea en [`decisiones.md`](decisiones.md).
5. **El repo es público.** Clientes, precios especiales, números de un cliente, ventas, marketing y competencia viven en el repo privado `turnogol-negocio` (clonado al lado de este, en `../turnogol-negocio`).

## Producto

| Doc | De qué trata |
|---|---|
| [reservas-y-grilla](producto/reservas-y-grilla.md) | Reservas, canchas, precios por franja, Grilla y agenda |
| [sena-y-pagos-online](producto/sena-y-pagos-online.md) | Seña opcional y pagos online por MercadoPago (Checkout Pro) |
| [cancelaciones-y-bans](producto/cancelaciones-y-bans.md) | Cancelaciones, cancelación tardía, ausencias y bloqueos |
| [abonados](producto/abonados.md) | Turnos fijos, acuerdos mensuales y packs |
| [caja-y-cantina](producto/caja-y-cantina.md) | Cobros, Cuentas, Productos, cantina y día operativo de caja |
| [jugadores-y-portal](producto/jugadores-y-portal.md) | Clientes (`/jugadores`) del panel, portal público, ficha, buscador y cuenta del jugador |
| [app-jugador](producto/app-jugador.md) | App oficial para iPhone y Android (en construcción) |
| [jugador-del-dia](producto/jugador-del-dia.md) | Adiviná el jugador del día, el juego diario |
| [rival](producto/rival.md) | RIVAL, el lado jugador de TurnoGol (plan y maquetas del Sprint 4 en [`rival-sprint4/`](producto/rival-sprint4/PLAN.md)) |
| [bot-whatsapp](producto/bot-whatsapp.md) | Bot de WhatsApp del complejo y agente de TurnoGol |
| [avisos](producto/avisos.md) | Avisos al complejo (mail y WhatsApp) y horario silencioso |
| [alta-y-onboarding](producto/alta-y-onboarding.md) | Alta del complejo y wizard |
| [plan-y-suscripcion](producto/plan-y-suscripcion.md) | Prueba de 30 días, estados del complejo, suscripción y precios de lista |
| [staff-y-super-admin](producto/staff-y-super-admin.md) | Roles del staff y panel de super admin |
| [metricas](producto/metricas.md) | Métricas y reportes del complejo |
| [vendedores-y-referidos](producto/vendedores-y-referidos.md) | Vendedores y programa de referidos |
| [turnogol-cam](producto/turnogol-cam.md) | TurnoGol Cam y TurnoGol Replay (por ahora, solo las páginas de "Próximamente") |
| [torneos](producto/torneos.md) | Torneos (detrás del flag `tournaments`, apagado) |
| [diseno-y-textos](producto/diseno-y-textos.md) | Reglas de UX, vocabulario y textos (el diseño visual está en [`DESIGN.md`](../DESIGN.md)) |

## Técnico

| Doc | De qué trata |
|---|---|
| [arquitectura](tecnico/arquitectura.md) | Capas, módulos, Server Actions y límites |
| [multi-tenancy-y-rls](tecnico/multi-tenancy-y-rls.md) | Aislamiento entre complejos con RLS y contexto de tenant |
| [base-de-datos](tecnico/base-de-datos.md) | Tablas, enums, convenciones y migraciones |
| [jobs-y-workers](tecnico/jobs-y-workers.md) | pg-boss, colas y workers |
| [integraciones](tecnico/integraciones.md) | MercadoPago, Cloudflare R2, Upstash y ubicación (mapas) |
| [seguridad](tecnico/seguridad.md) | Auth, guards, CSRF, rate limit, secretos |
| [observabilidad](tecnico/observabilidad.md) | Sentry, logs, uptime y presupuestos de latencia |
| [testing-y-ci](tecnico/testing-y-ci.md) | Tests, CI y los checks obligatorios de `main` |
| [deploy-y-operacion](tecnico/deploy-y-operacion.md) | Cómo sale a producción web, worker y migraciones |
| [seo-tecnico](tecnico/seo-tecnico.md) | Sitemap, robots, schema y metadatos del sitio |

## Legal y guías

- [legal/privacidad](legal/privacidad.md): Ley 25.326, ARCO, retención, subprocesadores.
- [guias/runbook](guias/runbook.md): qué hacer cuando algo se rompe.
- [guias/migraciones](guias/migraciones.md): cómo escribir y aplicar una migración.
- [guias/manual-del-dueno](guias/manual-del-dueno.md): tareas del dueño, en criollo.
- [`testing/`](testing) y [`storybook/`](storybook): guías y líneas base que usan scripts del repo (no son documentación de producto).

## Fuera de esta carpeta

- [`CLAUDE.md`](../CLAUDE.md): invariantes y vetos que un modelo suele errar.
- [`CONTRIBUTING.md`](../CONTRIBUTING.md): setup, PRs, CI y migraciones.
- [`DESIGN.md`](../DESIGN.md): única autoridad de diseño visual.
- [`PRODUCT.md`](../PRODUCT.md): para quién es el panel y con qué evidencia.
- `.claude/rules/`: advertencias por zona del código, se cargan solas al tocar esos archivos.
