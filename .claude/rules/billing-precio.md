---
paths:
  - "src/modules/billing/**"
  - "src/app/(business)/precios/**"
---

# Precio del SaaS

Detalle de producto: `docs/producto/plan-y-suscripcion.md`. Importes y fórmulas: `src/modules/billing/pricing.ts`. Precios especiales y estrategia comercial viven en el repo privado `turnogol-negocio`: nunca en este repo público.

**Vigente.** Sin freemium: prueba de 30 días (`TRIAL_DAYS = 30`) y después se paga. Al vencer, el complejo pasa a `trial_expired`. No hay plan gratis: `free` queda solo como valor de enum y alias en `isExpiredStatus`, y sacarlo es una tarea propia. El precio es una lista por cantidad exacta de 1 a 7 canchas (decreciente por cancha), 20% anual prepago y cotización para 8+ (catálogo `turnogol-por-cantidad`; `/precios` lo mostraba activo el 2026-12-13, pero qué fila está activa en la base no se ve desde el repo). Bot de WhatsApp: $75.000 por mes fijo por complejo, provisorio.

- **El importe de una suscripción sale del catálogo asignado a ella** (`tenant_subscriptions.plan_id`) y de `tenant_subscriptions.billed_courts`, nunca del conteo actual de canchas online. La web y los checkouts nuevos leen la fila activa de `plans` (`loadActivePlan` toma la primera activa por `sort_order`); las suscripciones anteriores se reprecian una por una desde Superadmin, no solas. Las filas viejas de `plans` se apagan, nunca se borran (`price_versions` las referencia por FK y `audit_logs` por id).
- **Cambio de cantidad de canchas**: nunca prorrateado. En `trialing` aplica en el acto; con suscripción `active` se agenda (`pending_billed_courts` / `pending_change_at`) y lo aplica el barrido diario de `dunning-retry`. No hay techo de canchas por plan ni upgrade/downgrade de plan: un solo endpoint, `POST /api/billing/canchas`, detrás del flag `saas_upgrade`.
- **Catálogo lineal anterior** (`slug='turnogol'`, $30.000 por cancha, 10% anual): sigue calculándose para las suscripciones que lo tienen asignado. Cambiar un catálogo no toca los preapprovals de MercadoPago: un débito ya autorizado sigue con su monto hasta corregirlo con **Aplicar tarifa de lista** en Superadmin (el reconciliador registra `subscription.amount_drift`; el script histórico `scripts/billing/reprice-subscriptions.ts` es de la baja lineal). `tests/integration/pricing-sync.test.ts` asume `slug='turnogol'` como única fila activa: con el catálogo por cantidad activo hay que revisarlo.
- **Cambio de precio a clientes existentes: manual.** No hay aviso automático de 30 días.
- **TurnoGol Plus (bot)**: usa la misma lista en todos los catálogos (`PLUS_LIST_MONTHLY_CENTS`), en el mismo débito; un precio especial mensual por complejo la pisa (`plus_price_per_court_cents`: nombre viejo, guarda el monto mensual). El descuento anual se aplica a la suma plan + bot. El cobro de Plus se prende solo desde Superadmin y se ofrece a todos los complejos (decisión 2026-12-26).
- Con la prueba vigente, la primera fecha de cobro del preapproval es `tenants.trial_ends_at` (`resolveFirstChargeAt`; también al volver de una baja hecha en la prueba sin haber pagado nunca, `trialLeftAfterCancel`). Con la prueba ya vencida se cobra al autorizar (ver `.claude/rules/mercadopago.md`).

Cualquier cambio de precio, seña por defecto o lifecycle necesita decisión escrita del dueño: devolver "REQUIERE INPUT".
