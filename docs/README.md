# Documentación de TurnoGol

Mapa de toda la documentación del proyecto. La **fuente de verdad** son los 19 documentos canónicos en [`spec/`](#spec--especificación-canónica-fuente-de-verdad); el resto es contexto operativo, de decisiones y de planificación. Las auditorías, planes de implementación y archivos históricos se sacaron del árbol el 2026-11-27 (siguen en el historial de git).

> Convención: los `docXX` se citan por su nombre lógico (ej. `doc12`) en CLAUDE.md y a lo largo de la doc; su ruta real es `docs/spec/docXX_*.md`.

## Estructura

| Carpeta | Qué contiene | Vigencia |
|---------|--------------|----------|
| [`spec/`](./spec) | Los 19 documentos canónicos (doc1–doc20, doc9 deprecado) | **Vigente — fuente de verdad** |
| [`launch/`](./launch) | Backlog de lanzamiento, runbook, risk register, guía launch-first | **Vigente — foco actual** |
| [`gtm/`](./gtm) | Sistema comercial: ICP, posicionamiento, oferta piloto, funnel, scripts, plan 7-30-90 | **Vigente — foco actual** |
| [`seo/`](./seo) | Plan SEO v2 (2026-12-11): estrategia, competencia, estructura del sitio, calendario de contenido y hoja de ruta. Reemplaza a `visibilidad-ia/` 00, 02, 03 y 04 | **Vigente** |
| [`visibilidad-ia/`](./visibilidad-ia) | Plan de visibilidad del 2026-10-31. Siguen vigentes 05 (autoridad externa), 06 (medición), 07 (líneas rojas) y 10 (guía del plugin) | Parcial — ver `seo/` |
| [`operations/`](./operations) | **Manual del dueño** + **checklist de infraestructura (qué pagar y dónde)**, lanzamiento, migraciones, soporte de navegadores | Vigente |
| [`planning/`](./planning) | Deploy playbook, pricing, cambios de reglas de negocio, icebox de features | Vigente |
| [`rival/`](./rival) | RIVAL, la cultura del jugador: visión, catálogo de ideas por mundo y etapa, Crack del Día (decisión del 2026-10-29) | Vigente — visión, sin construir más allá de v1 |
| [`decisions/`](./decisions) | Decisiones de sistema y de seguridad transversales | Vigente |
| [`storybook/`](./storybook) | Storybook: arquitectura y decisiones, guía para escribir stories, inventario de cobertura (300/300 archivos), reporte de QA con los bugs de a11y encontrados | Vigente |
| [`business/`](./business) | Planes originales de negocio, sistema e historias de usuario (precursores de los doc) | Referencia histórica |
| [`testing/`](./testing) | Prompts de testeo de vistas y el sistema de auditoría de tests ([`AUDITORIA_TESTS.md`](./testing/AUDITORIA_TESTS.md), con sus líneas base) | Proceso |

Archivo suelto vigente: [`infraestructura.md`](./infraestructura.md) (plan de infra prod — lo cita `planning/deploy-playbook.md`).

## spec/ — Especificación canónica (fuente de verdad)

### Capa de Negocio
- `doc1` — Problema y mercado objetivo (complejos de fútbol, Argentina)
- `doc2` — Competitive teardown vs ATC Sports
- `doc3` — 3 Personas: Marcelo (Owner/Admin), Rodrigo (Empleado), Tomás (Jugador)
- `doc4` — Monetización: suscripción mensual por canchas, MercadoPago

### Capa Funcional
- `doc5` — Requisitos no funcionales (monolito Y1, 99.5% SLA, p95 <500ms)
- `doc6` — Entidades y state machines (19 tablas + system_admins)
- `doc7` — 9 flujos end-to-end con efectos secundarios
- `doc8` — ~42 user stories con Given/When/Then
- `doc9` — **DEPRECADO** (lifecycle SaaS unificado en doc4 §2)
- `doc10` — Onboarding: wizard 4 pasos, Aha Moment = primera reserva online

### Capa Técnica
- `doc11` — 13 ADRs
- `doc12` — Tenant isolation (RLS, SET LOCAL, JWT, RLS dual)
- `doc13` — SQL completo (19 tablas + system_admins, ENUMs, índices, RLS)
- `doc14` — Tech stack (**superado**: vale el `CLAUDE.md`)
- `doc15` — API contracts

### Capa de Calidad & Operaciones
- `doc16` — Testing (~140 unit, ~50 integration, ~10 e2e)
- `doc17` — Observabilidad (Sentry, logs, métricas)
- `doc18` — Privacy/Compliance (Ley 25.326)
- `doc19` — Runbook operativo
- `doc20` — Design System (**superado**: la única autoridad de diseño es [`DESIGN.md`](../DESIGN.md), en la raíz)

## Otras referencias clave fuera de `docs/`
- `CLAUDE.md` — instrucciones del proyecto (raíz)
- `CONTRIBUTING.md` — setup, flujo de PR, migraciones, deploy (raíz)
- `DESIGN.md` — única autoridad de diseño: tokens, tipografía, superficies y componentes (raíz)
- `PRODUCT.md` — para quién y para qué es el panel, con la evidencia de uso real (raíz)
