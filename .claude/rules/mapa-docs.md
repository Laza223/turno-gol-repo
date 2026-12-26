---
paths:
  - "docs/**"
---

# Mapa de `docs/`

La documentación tiene una sola fuente por tema. **El código manda sobre cómo funciona hoy**; si un doc lo contradice, el doc está mal y se corrige en el mismo PR. Mapa completo: `docs/README.md`.

- `docs/producto/`: un doc por tema de producto (plan y suscripción, reservas y grilla, seña y pagos online, caja y cantina, abonados, cancelaciones y bans, jugadores y portal, staff y super admin, avisos, bot de WhatsApp, RIVAL, torneos, métricas, alta y onboarding, vendedores y referidos, diseño y textos, app oficial, TurnoGol Cam, jugador del día).
- `docs/tecnico/`: arquitectura, base de datos, multi-tenancy y RLS, jobs y workers, y el resto de los temas técnicos.
- `docs/legal/privacidad.md`: Ley 25.326, ARCO, retención y subprocesadores.
- `docs/guias/`: runbook, migraciones y manual del dueño (la puesta en marcha local está en `CONTRIBUTING.md`).
- `docs/decisiones.md`: registro de decisiones, una línea por decisión con fecha.
- **Negocio va aparte**: modelo comercial, precios especiales, clientes, ventas, marketing y competencia viven en el repo privado `turnogol-negocio` (clonado en `../turnogol-negocio`). Nunca se escriben acá.
- `DESIGN.md` (raíz) es la única autoridad de diseño; `PRODUCT.md`, el contexto de producto.

Cada doc de tema trae en su frontmatter `codigo:` las carpetas que cubre: al tocar esas carpetas, revisá y actualizá el doc. Secciones fijas: Qué es, Cómo funciona hoy, Por qué, Lo que ya no es así, No decidido. Lo que deja de valer pasa a "Lo que ya no es así"; no se crean docs paralelos. `pnpm docs:check` controla el frontmatter y que existan los archivos citados (job `Docs` del CI, no obligatorio para mergear).

Contexto histórico: la antigua `docs/spec/` (doc1 a doc20) y las carpetas viejas (`decisions/`, `operations/`, `launch/`, `rival/`, `business/`, `planning/`) quedaron reemplazadas por esta estructura; lo borrado sigue en el historial de git. "Modelo ATC" refiere al competidor de referencia. Las personas del panel: dueño (`admin`, mira de noche desde el celular) y Encargado (`manager`, el mostrador); la evidencia de uso real de `PRODUCT.md` manda.
