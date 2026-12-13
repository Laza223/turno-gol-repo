# Vendedores de TurnoGol: diseño técnico

**Fecha:** 2026-11-30 (v2, con la revisión EGM incorporada) · **Estado:** propuesta, nada implementado.
**Decisión:** [`docs/decisions/2026-11-30-vendedores.md`](../decisions/2026-11-30-vendedores.md)
**Base:** `origin/main` en `579da341` (migraciones hasta la 122). Lo que este documento afirma del código sale de leerlo; nada se ejecutó. Los números de migración se recalculan contra `origin/main` al mergear cada PR.

## 0. Estado de lo construido (2026-12-12)

Partes 1 y 2 hechas, detrás del flag `sellers` (apagado). Se adaptó el diseño a lo que ya estaba en `main` (modo venta del super admin, migr. 127 y 128):

- **Migración 131**: `sellers` (con `auth_user_id` y `staff_user_id` sintético) y `tenant_sellers` (`tenant_id`, `seller_id`, `created_at`, `handed_off_at`). Las columnas de comisión (`commission_bps`, `commission_max_months`) y `access_until` **no** entraron: se suman con su parte. `tenant_handoffs` suma `seller_id`. `seller_status` es `active` / `inactive`; `terminated` llega con las comisiones.
- **El borrador es el mismo del super admin**: `src/modules/sales/` recibe un `SalesActor` (super admin o vendedor) y `actorOwnsTenant` filtra por `seller_id`. Las pantallas viven una sola vez en `src/app/_sales/` y las acciones en `src/server/sales/draft-actions.ts`; `/super-admin/venta` y `/vendedor` son capas finas con su guard.
- **El trigger `tenants_draft_guard` no cambia**: el vendedor crea su borrador por el pool worker, como el super admin.
- **Pendientes del dueño (sección 11)**: `SELLER_DRAFT_POLICY` en `draft.service.ts`. `expiryDays = 30` (decidido el 2026-12-12), sin barrido todavía; `maxOpenDrafts` en `null` = sin tope hasta que el dueño lo decida.

## 1. Contexto y glosario

TurnoGol quiere vender en persona con vendedores a comisión. El vendedor arma el complejo antes de visitarlo, se lo muestra al dueño, y si el dueño acepta se lo entrega listo para usar. Cobra un porcentaje de lo que el complejo pague por el plan durante sus primeros meses.

| Término     | Significa                                                                                                 |
| ----------- | --------------------------------------------------------------------------------------------------------- |
| Vendedor    | Persona de TurnoGol que vende en la calle. Tabla `sellers`. Nunca es super admin ni staff de un complejo. |
| Asesor      | El vendedor mientras está adentro del panel de un complejo, con acceso acotado (sección 5).               |
| Dueño       | El dueño del complejo: el `admin` que queda después de la entrega.                                        |
| Super admin | TurnoGol (`system_admins`). Crea vendedores, reasigna y liquida.                                          |
| Borrador    | Complejo en estado `draft`: armado por el vendedor, invisible, sin dueño.                                 |
| Entrega     | El momento en que el dueño reclama el borrador con un link de un solo uso.                                |
| Cobro       | Pago del complejo a TurnoGol por el plan (Mercado Pago, suscripciones).                                   |
| Liquidación | Pago de TurnoGol al vendedor por sus comisiones (transferencia manual).                                   |
| Pool web    | `getDb()`, rol `turnogol_app`, con RLS. Incluye `withSystemAdminContext`.                                 |
| Pool worker | `getWorkerDb()`, rol `turnogol_worker`, BYPASSRLS.                                                        |

## 2. Decisiones del dueño y dónde se implementan

| Decisión (doc del 30/11)                                                  | Sección          |
| ------------------------------------------------------------------------- | ---------------- |
| 1. Vendedor con identidad y panel propios                                 | 3                |
| 2 y 3. Borrador invisible, solo datos del negocio, grilla solo para mirar | 4                |
| 4. Entrega por el dueño, con su contraseña y sus términos                 | 6                |
| 5. Atribución fija; solo el super admin reasigna                          | 4.3, 6           |
| 6. Acceso de 7 días; el dueño corta y reabre (otros 7 días)               | 5.6              |
| 7. Zonas abiertas y cerradas para el asesor                               | 5.4, 5.5         |
| 8 y 9. Porcentaje del plan, tope en meses, nunca más que lo cobrado       | 7                |
| 10. Porcentaje y tope copiados al complejo en la entrega                  | 4.3, 6           |
| 11. Sigue cobrando si se va, salvo falta grave                            | 3.5, 7           |
| 12. El vendedor no mueve plata ni facturación                             | 5.5              |
| 13. Liquidación manual y extracto                                         | 7.6              |
| 14 y 15. Pocos vendedores, zonas a mano                                   | fuera de alcance |

Pendientes del dueño que todavía condicionan el diseño: la sección 11.

## 3. Identidad del vendedor

**Decisión: tabla `sellers` y un cuarto tipo de usuario.** No es una columna de rol en `system_admins`: `resolveSystemAdmin()` exige el mail en `SYSTEM_ADMIN_EMAILS` (variable de entorno, o sea un deploy por vendedor), y unos 32 usos reales de los guards de super admin lo aceptarían salvo que se parchee cada uno.

### 3.1 Claim y tipo

- `app_metadata: { is_seller: true, seller_id }`. Sin `staff_user_id` ni `tenant_id`.
- `src/modules/auth/types.ts`: `AuthUser` suma la variante `SellerUser = { type: 'seller', id, email, sellerId }`.
- `extractRealAuthUser` (`src/modules/auth/auth.middleware.ts`) resuelve `seller` antes del default de staff. `extractAuthUser` nunca lo convierte en staff.

### 3.2 Todos los caminos de login

Hoy el login solo desvía a jugadores y super admins; el resto cae en `provisionAndRouteStaff` (`src/app/(auth)/login/actions.ts:93-104`), que le grabaría `staff_user_id` al vendedor y lo mandaría a `/onboarding`, donde podría crear un complejo real como dueño. `is_seller` se agrega en cada lugar que hoy trata aparte a `is_system_admin`:

| Archivo                                      | Cambio                                                                                 |
| -------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/app/(auth)/login/actions.ts`            | Si `is_seller`, va a `/vendedor` sin pasar por `provisionAndRouteStaff`                |
| `src/app/api/auth/callback/route.ts`         | Mismo desvío                                                                           |
| `src/app/(auth)/reset-password/actions.ts`   | Hoy manda siempre a `/dashboard`: el vendedor va a `/vendedor`                         |
| `src/modules/auth/account-kind.ts`           | `hasStaffOrAdminClaims` reconoce `is_seller`, para que no se reclasifique como jugador |
| `src/modules/auth/staff-panel-path.ts`       | Ruta del panel del vendedor                                                            |
| `src/app/(admin)/settings/equipo/actions.ts` | `inviteStaffAction` rechaza un mail que sea de un vendedor                             |

Test: un caso por camino (login, callback, reset, invitación).

### 3.3 Fila en `staff_users`

Cada vendedor tiene una fila propia en `staff_users` (`sellers.staff_user_id`) para que las claves foráneas (`created_by_staff`) y `audit_logs` lleven su identidad. Esa fila usa un **mail sintético** (`seller-<seller_id>@sellers.turnogol.invalid`), para que ningún camino que busca staff por mail (`getOrCreateStaffUser`, invitaciones) la encuentre con el mail real. No tiene membresía en ningún complejo.

### 3.4 Guards

`src/modules/sellers/seller.guards.ts`: `requireSeller()` (páginas, redirige) y `requireSellerAction()` (acciones). Calcados de `system-admin.guards.ts`: claim, fila `sellers` releída en cada request, flag `sellers` y rate limit `sellerAction` en `src/shared/rate-limit/policies.ts` (mismos valores que `superAdminAction`).

### 3.5 Estados y alta

- `sellers.status`: `active` (vende y entra a sus complejos), `inactive` (dejó de vender: no entra al panel de ningún complejo, ve su extracto y **sigue sumando comisiones**), `terminated` (falta grave: no entra y deja de sumar).
- Alta en `/super-admin/vendedores`: rechaza un mail que exista en `players`, `staff_users`, `system_admins` o Auth (`email_exists`, `user_already_exists`, igual que `assisted-signup.service.ts:97`). Contraseña temporal con `generateTempPassword()` y `force_password_change`.
- El porcentaje (`commission_bps`) y el tope (`commission_max_months`) viven en `sellers` y los carga el super admin. No van en el repo.

## 4. Borrador

### 4.1 Estado `draft`

**Decisión: valor nuevo `draft` en `tenant_status`.** No entra en `subscription_status`; el borrador no tiene fila en `tenant_subscriptions` hasta la entrega, así que los barridos de facturación no lo ven y `subscribe()` tira `SubscriptionNotFoundError`.

Se comparó contra marcar un complejo `trialing` con columnas extra. Casi todo filtra por lista blanca y excluye `draft` solo; el marcador obligaba a tocar unos veinte lugares y una migración que redefine tres funciones SQL de RIVAL.

Lugares que **sí** hay que tocar (filtran por lista negra o no filtran):

| Archivo                                                    | Cambio                                                                                 |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/modules/tenants/tenant.lifecycle.ts`                  | `draft` en `PUBLIC_UNAVAILABLE_TENANT_STATUSES` (ficha, reservar, `api/public/*`, bot) |
| `src/modules/bookings/online-booking-gate.ts`              | excluir `draft`                                                                        |
| `src/shared/jobs/workers/onboarding-abandonment.worker.ts` | excluir `draft`                                                                        |
| `src/shared/jobs/workers/generate-abonado-slots.worker.ts` | `draft` en `SKIP_STATUSES`                                                             |
| `src/modules/super-admin/dashboard.service.ts`             | excluir `draft` de `getRecentSignups` y `getTenantsByStatus`                           |
| `src/modules/super-admin/activity.service.ts`              | excluir `draft` de `countActivity`                                                     |
| `src/modules/super-admin/support.service.ts`               | `FORCEABLE_TRANSITIONS` no entra ni sale de `draft`                                    |

Mapas `Record<TenantStatus, …>` que dejan de compilar y necesitan su entrada: `src/shared/db/schema/enums.ts`, `src/modules/billing/billing.types.ts`, `src/modules/tenants/tenant.types.ts`, `tenant-status-visual.tsx`, `tenants-filters.tsx`, `support-actions/constants.ts`, `admin-layout-shell.tsx`. El typecheck es la lista completa: el PR que agrega `draft` al tipo arregla todo lo que rompa.

### 4.2 Contenido y creación

- **Solo datos del negocio:** nombre, dirección, canchas, horarios y precios. **La grilla es solo para mirar**: en un borrador no se cargan reservas ni turnos fijos. Así no hay nada que borrar en la entrega, ningún aviso a jugadores y el asesor no toca cobros.
- **Slug provisorio** `borrador-<8 caracteres del id>`. El slug real se genera en la entrega con `generateUniqueSlug` (`tenant.service.ts:22`). Así un borrador vencido no ocupa el nombre del complejo.
- `tenants.email` (NOT NULL) guarda el mail sintético del vendedor hasta la entrega.
- `createDraftTenant(sellerId, input)` en `src/modules/sellers/draft.service.ts`, **por el pool worker** (el trigger de 4.4 no deja que el pool web cree un `draft`). Idempotente por un UUID generado en el cliente y usado como `tenants.id`, como `CreateTenantInput.id`.
- Carga rápida con funciones que reciben `tenantId` y no leen la sesión: `signupDraftSchema` (`src/modules/onboarding/signup-draft.schema.ts`), `validateDraft` (`signup.service.ts`), `buildUniformWeek`, `saveOnboardingSchedule`, `createOnboardingCourts` y `saveOnboardingProfile` (`src/modules/onboarding/onboarding.service.ts`). Sin suscripción, `createOnboardingCourts` no toca la facturación.
- No se usa `createComplexFromDraft`: llama a `resolveStaffTenants` y `setStaffTenantClaim` y emite `revalidatePublicListings` y `onboarding.completed`. Tampoco `createTenantWithTrial`.
- UI: los pasos de `src/app/onboarding/components/` reciben la action por prop.
- `onboarding_completed` queda en `false` en el borrador y se marca en la entrega.

### 4.3 Atribución: tabla `tenant_sellers`

Una fila por complejo, en régimen del sistema (sección 8): `tenant_id` (PK), `seller_id`, `attributed_at`, `access_until`, `commission_bps`, `commission_max_months`. Va en una tabla aparte y no como columnas de `tenants` porque `tenants` es global y sin RLS: cualquier escritura del pool web, incluido `withSystemAdminContext`, podría cambiarla. Así nadie desde la web la toca.

| Quién escribe                 | Qué                                                                                    | Pool                                                        |
| ----------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `createDraftTenant`           | crea la fila con `access_until NULL`                                                   | worker                                                      |
| `claimHandoff` (sección 6)    | `attributed_at`, `access_until = now() + 7 días`, copia porcentaje y tope del vendedor | worker                                                      |
| Dueño: cortar / reabrir (5.6) | `access_until`                                                                         | worker, tras validar al dueño con `requireAdminStaffAction` |
| Super admin: reasignar        | `seller_id`, con auditoría                                                             | worker, tras `requireSystemAdminAction`                     |

### 4.4 Trigger sobre `tenants`

Un trigger `BEFORE INSERT OR UPDATE OF status` impide que `current_user = 'turnogol_app'` inserte un complejo en `draft` o lo saque de `draft`. Decide por `current_user` y no por un GUC, porque `turnogol_app` puede fabricar GUCs (motivo en `.claude/rules/tablas-y-rls.md`, punto RIVAL).

### 4.5 Borradores vencidos

Un barrido diario pasa a `deleted` los borradores sin entregar con más días que el límite (pendiente del dueño, sección 11), por el pool worker, y borra sus fotos de R2. No se usa `wipeTenant`, que solo acepta `churned`/`blocked` y anonimiza. Como el borrador nunca tuvo reservas ni clientes, no hay datos personales que limpiar, y el slug provisorio no estorba. El tope de borradores abiertos por vendedor se chequea en `createDraftTenant`.

## 5. Sesión del asesor en el panel

### 5.1 Cookie

- `src/shared/security/seller-session-cookie.ts`, nombre `tg_seller_session`, payload `{ tenantId, sellerId, exp }`, vencimiento de 2 horas.
- El códec HMAC de `impersonation-cookie.ts` se extrae a una función compartida con **etiqueta de dominio** en lo firmado (`'impersonation'` / `'seller'`). Reusa `IMPERSONATION_COOKIE_SECRET`, así no hay variable nueva ni paso de deploy. Test: una cookie no sirve como la otra.
- **Atada a la sesión:** al leerla, `cookie.sellerId` tiene que ser igual al `seller_id` del JWT, igual que el arreglo de la impersonación.
- `enterComplexAsAdvisorAction(tenantId)` la emite desde `/vendedor`; `leaveComplexAction` la borra. La borran también los dos `signOutAction` (`src/app/(admin)/actions/auth.ts` y `src/modules/auth/sign-out.action.ts`).

### 5.2 Resolución

`resolveAdvisorContext()` en `src/modules/sellers/seller-session.server.ts` revalida en cada request: flag `sellers`, vendedor `active`, fila de `tenant_sellers` con su `seller_id`, y (`status = 'draft'` o `access_until > now()`).

### 5.3 Contrato de los guards

- Tipo `AdvisorAuth = { kind: 'advisor', tenantId, staffUserId, sellerId, role: 'advisor', isDraft }`. `'advisor'` **no** entra en la unión `StaffRole`, para no romper los `Record<StaffRole, …>` ni las ramas `role === 'admin'` existentes.
- `requireOperatorStaff`, `requireAdminStaffAction` y `requireAdminStaff` (`src/modules/staff/guards.ts`) ganan una sobrecarga: con `{ allowAdvisor: true }` devuelven `StaffActionAuth | AdvisorAuth`; sin la opción, el tipo y el comportamiento no cambian. El compilador obliga a cada llamador que abre la puerta a tratar el caso `advisor`.
- `requireBillingAdminStaffAction`, `withBillingTenant` y `withTenant` **no** reciben la opción.
- La auditoría no cambia: el asesor escribe con su propio `staff_user_id`, así que `audit_logs` ya lo identifica.

### 5.4 Qué se abre (lista cerrada, por función)

| Etapa                      | Pantalla / acción                                                                                                                                                                                                                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Borrador y entrega         | Layout del panel (rama del asesor, 5.7), `dashboard` (Hoy, solo lectura), `grilla` (solo lectura), `canchas`: `createCourtAction`, `updateCourtAction`, `toggleCourtStatusAction`, `getCourtDeactivationImpactAction`, `uploadCourtPhotoAction`, `removeCourtPhotoAction`, `reorderCourtPhotosAction` |
| Borrador y entrega         | Compartir horarios (5.8)                                                                                                                                                                                                                                                                              |
| Solo después de la entrega | `abonados` e `abonados/importar`: `previewAbonadoImportAction`, `importAbonadosAction`, `createAbonadoAction`, `previewUpdateAbonadoAction`, `updateAbonadoAction`, `cancelAbonadoAction`                                                                                                             |

Cada acción de la lista se revisa en su PR para confirmar que no toca `cash_flows` ni la suscripción. Esta tabla es el conjunto esperado del test `tests/unit/allow-advisor-guard.test.ts` (calcado de `allow-expired-guard.test.ts`): si alguien agrega `allowAdvisor` en otro lado, el test falla.

### 5.5 El asesor nunca mueve plata ni facturación

- **Canchas:** con `AdvisorAuth`, `createCourtAction` y `toggleCourtStatusAction` fuerzan `confirmBillingChange = false`. Si el cambio altera las canchas facturadas, devuelven "el dueño tiene que confirmarlo" y no llaman a `changeBilledCourts`. En un borrador no hay suscripción, así que no aplica. `setPublicPricesVisibilityAction` queda cerrada (es una decisión del dueño).
- **Turnos fijos:** nunca `settleAbonadoPeriodAction` ni `updateAbonadoAgreement`.
- **Cerrado siempre:** reservas (`reservas/actions.ts`), Caja, Jugadores, Equipo, Ajustes, facturación (`api/billing/*`, `settings/facturacion`), Mercado Pago (`api/mp/*`), exportación (`settings/datos`, `api/reports/revenue`) y la baja.

Test parametrizado: cada acción y ruta cerrada responde rechazo con una sesión de asesor.

### 5.6 Acceso después de la entrega

- `access_until = attributed_at + 7 días`.
- En Equipo, una tarjeta "Asesor de TurnoGol" muestra hasta cuándo tiene acceso, con **Cortar** (`access_until = now()`) y **Volver a abrir** (`now() + 7 días`, cuantas veces quiera). Las dos corren en el pool worker después de validar al dueño (4.3).
- Pasado `access_until`, la próxima request del asesor rebota a `/vendedor`.

### 5.7 Layout del panel

`src/app/(admin)/layout.tsx` hoy rebota a quien no es staff, exige membresía, manda a `/onboarding` si falta completarlo y arma el menú con `'manager'` por defecto (mostraría Caja y Jugadores). Se agrega una rama del asesor copiada de la de impersonación (`layout.tsx:115-148`): complejo resuelto desde la cookie, sin chequeo de `onboarding_completed`, menú solo con lo de 5.4, sin `touchStaffSeen`, sin `loadSetupAlerts`, sin identidad de push, sin `VenderDialog` y sin el código de referidos.

Se acepta que la grilla no se actualice en vivo para el asesor: Realtime lee el `tenant_id` del JWT y **no** se le agrega `tenant_id` al JWT del vendedor.

### 5.8 Compartir horarios en el borrador

`StoryShareDialog.tsx` pide `/api/public/availability` y `/api/public/story`, y los dos cortan en un borrador. El diálogo recibe por prop de dónde saca los datos: la versión pública de siempre o la del asesor, que usa una Server Action para los horarios (llama a `getPublicAvailabilityImpl`, que no corta por estado) y `/api/admin/story` para la imagen (Route Handler autenticado, con `/api/admin/push/*` como precedente). Como la grilla del borrador está vacía, la placa muestra todos los horarios libres. Va en su propio PR para que pueda salir después sin frenar el resto.

### 5.9 Middleware

`middleware.ts`: `/vendedor` y `/entrega` al matcher y a `SESSION_REFRESH_PREFIXES`; rate limit para `/entrega`. Se extiende `root-middleware.test.ts`.

## 6. Entrega

1. **Emisión.** `/vendedor/complejos/[id]/entregar` → `issueHandoff(sellerId, tenantId, ownerEmail)`. Chequea el mail contra `players`, `staff_users`, `sellers` y Auth. Guarda en `tenant_handoffs` el sha256 de 32 bytes aleatorios y el mail. Vence a las 48 horas; un índice único parcial deja uno activo por complejo y reemitir revoca el anterior. No crea usuario ni manda mail: muestra el link y un botón para mandarlo por WhatsApp. Nombre y celular del dueño **no** se piden acá: los carga el dueño al reclamar.
2. **Página.** `/entrega/[token]` en `(auth)`, sin indexar. **El GET no consume el token**: el previsualizador de WhatsApp lo quemaría. Muestra el complejo, pide nombre, celular, contraseña y la aceptación de los términos y del acceso del asesor por 7 días (texto pendiente del dueño, sección 11).
3. **Reclamo.** `claimHandoffAction(token, form)` copia la saga de `createAssistedTenant`:
   - revalida token, vencimiento y colisiones de mail;
   - `staffUserId` generado antes, y `auth.admin.createUser` con la contraseña del dueño y los claims (`staff_user_id`, `tenant_id`, `role: 'admin'`) ya adentro;
   - una transacción en el pool worker: `UPDATE tenant_handoffs SET consumed_at = now() WHERE consumed_at IS NULL … RETURNING`; `staff_users` con `email_verified_at = NULL`, `terms_accepted_at` y `terms_version = CURRENT_TERMS_VERSION` (`src/shared/terms`); `tenants` pasa de `draft` a `trialing` con `trial_ends_at = now() + TRIAL_DAYS`, mail del dueño, slug real y `onboarding_completed = true`; `tenant_sellers` con atribución, acceso y la copia del porcentaje y el tope; membresía admin; `tenant_subscriptions` con `billed_courts = max(1, canchas online)`; auditoría; mail `trial_welcome`;
   - si la transacción falla y `consumed_at` sigue vacío, se borra el usuario de Auth. Si `consumed_at` ya está, no se compensa: el commit salió y solo se perdió la respuesta;
   - después: `ensureReferralCode`, `revalidatePublicListings`, inicio de sesión y mail de verificación.
4. **Sin duplicar el arranque de la prueba.** De `createTenantWithTrial` se extrae `insertTrialScaffolding(tx, …)` (membresía, suscripción, auditoría, mail), compartida con el reclamo.
5. **El mail sin verificar es una defensa.** Con `email_verified_at = NULL`, `requireVerifiedOwnerEmail` (`email-verification.service.ts`) no deja activar el plan ni invitar al equipo hasta que el dueño confirme su mail. Si alguien intercepta el link, no puede pagar ni sumar gente sin acceso a la casilla.
6. **Idempotencia.** Un GET después de consumido muestra "tu cuenta ya está creada, ingresá". Dos envíos simultáneos: gana un solo UPDATE.
7. **Limpieza.** Los tokens vencidos sin consumir se borran a los 7 días (guardan un mail antes del consentimiento).

## 7. Comisiones

### 7.1 Un solo escritor

**El barrido diario `seller-commissions-sweep` es el único que escribe el libro.** El webhook y el reconciliador no se tocan: `findChargePaymentId` suele devolver null y el webhook ya garantiza el estado del complejo, no el historial de cobros. Como la comisión se paga 30 días después del cobro (7.4), un día de demora del barrido no cambia nada.

- Recorre **todos** los complejos con fila en `tenant_sellers` y `attributed_at` no nulo, no solo los que tienen cupo, para ver devoluciones tardías.
- Lee los cobros reusando `listInvoices` (`src/modules/billing/billing.service.ts:1510`), que ya trae los cobros de suscripción con monto. Pagina de forma explícita: hoy `searchPaymentsByReference` no pasa `limit` ni `offset`.
- Mantiene el filtro del preapproval vigente que ya aplica el cobro.
- `getBillingGateway()` no honra `MP_MOCK_ENABLED`: el barrido lleva el mismo guard que `reconcile-subscriptions.worker.ts`.

### 7.2 Cálculo

Una sola fórmula para mensual y anual:

- `months_covered`: 1 si es mensual, 12 si es anual.
- `months_commissionable = min(months_covered, tope − meses ya comisionados)`. **El tope se cuenta en meses**: un pago anual consume 12 meses de cupo y comisiona hasta el tope.
- `base = floor(plan × months_commissionable / months_covered)`, donde `plan` es la parte del cobro que corresponde al plan sin el asistente de WhatsApp: `floor(monto × plan_lista / total_lista)` con `buildPriceBreakdown` (`src/modules/billing/pricing.ts`).
- `comisión = floor(base × commission_bps / 10000)`, con el porcentaje copiado en `tenant_sellers`.
- Montos en centavos, enteros.

Las líneas no liquidadas se recalculan en cada barrido, en orden de `paid_at`; las liquidadas quedan congeladas.

### 7.3 Marcar para revisión

La línea queda `needs_review` (el super admin la mira antes de liquidar) si el monto cobrado no coincide con el esperado para el ciclo, y **siempre** en complejos de 8 o más canchas, que se cotizan aparte y comisionan el mismo porcentaje sobre lo cotizado.

### 7.4 Estados

- `pending`: cobro registrado. `payable_at = paid_at + 30 días`.
- `payable`: pasaron los 30 días y el cobro sigue aprobado.
- `paid`: incluido en una liquidación.
- `reversed`: el cobro se devolvió o se contracargó antes de liquidar.
- Si se devuelve después de liquidar: línea `clawback` negativa que se descuenta en la liquidación siguiente.

Vendedor `inactive`: sus líneas siguen el ciclo normal. `terminated`: las líneas que no estaban `paid` pasan a `reversed`.

### 7.5 Idempotencia

`UNIQUE (mp_payment_id, kind)` en `seller_commissions` y un `pg_advisory_xact_lock` por complejo durante el barrido.

### 7.6 Liquidación y extracto

En `/super-admin/vendedores`: lo liquidable por vendedor, y un botón "marcar como pagado" después de transferir por fuera. La liquidación hace `UPDATE seller_commissions SET status = 'paid', payout_id = … WHERE status = 'payable' AND seller_id = …` y crea la fila de `seller_payouts` con `idempotency_key`, así un doble clic no liquida dos veces. El vendedor ve su extracto en `/vendedor/extracto`.

## 8. Datos

Todas las tablas nuevas, en el régimen "del sistema" de `.claude/rules/tablas-y-rls.md`: RLS activado y forzado, sin policies, `REVOKE ALL` para `turnogol_app`, acceso solo desde el pool worker con `WHERE seller_id` explícito. Ninguna tiene texto libre.

| Tabla                | Columnas principales                                                                                                                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sellers`            | `id`, `email` (unique), `first_name`, `last_name`, `status`, `staff_user_id` (FK), `commission_bps`, `commission_max_months`, `created_at`                                                                                                                       |
| `tenant_sellers`     | `tenant_id` (PK, FK), `seller_id` (FK), `attributed_at`, `access_until`, `commission_bps`, `commission_max_months`                                                                                                                                               |
| `tenant_handoffs`    | `id`, `tenant_id`, `seller_id`, `token_hash` (unique), `owner_email`, `expires_at`, `consumed_at`, `revoked_at`; único parcial por `tenant_id` donde `consumed_at` y `revoked_at` son nulos                                                                      |
| `seller_commissions` | `id`, `seller_id`, `tenant_id`, `mp_payment_id`, `kind` (`commission`/`clawback`), `paid_at`, `amount_cents`, `plan_cents`, `months_covered`, `months_commissionable`, `commission_bps`, `commission_cents`, `status`, `needs_review`, `payable_at`, `payout_id` |
| `seller_payouts`     | `id`, `seller_id`, `total_cents`, `paid_at`, `marked_by`, `idempotency_key` (unique)                                                                                                                                                                             |

Además `staff_users` suma `terms_accepted_at` y `terms_version` (nulos para el staff existente).

**Arnés de aislamiento.** `tests/integration/isolation-app-role.test.ts` descubre tablas por la columna `tenant_id`, y `tenant_handoffs`, `tenant_sellers` y `seller_commissions` la tienen. Se agrega una lista declarada de tablas del sistema sin permisos que la detección excluye, con un caso `SIN PERMISOS` para cada una de las cinco tablas nuevas. El caso "`turnogol_app` no puede sacar un complejo de `draft`" va en el mismo archivo.

**Flags.** `sellers` y `seller_commissions`, en `false` con `WHERE NOT EXISTS` (patrón de `096_whatsapp_bot.sql`), con constantes en código. Se chequean en los guards del vendedor, en `resolveAdvisorContext`, en `/entrega` y en `claimHandoffAction`. Apagar `sellers` corta el panel del vendedor, las sesiones de asesor y las entregas; los borradores quedan invisibles como estaban. El valor `draft` del enum no se puede borrar (igual que la 118).

## 9. Plan por PR

Patrón de la decisión del 27/11: migración inerte, código, encendido. Cada PR pasa los cuatro chequeos de _Lint & Types_ y deja `main` desplegable.

| PR  | Migración                                                         | Qué entra                                                                                                                     | Estado al mergear                                    |
| --- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 1   | `ADD VALUE IF NOT EXISTS 'draft'`, sola                           | Nada más                                                                                                                      | Inerte                                               |
| 2   | —                                                                 | `draft` en el tipo TS, los mapas de 4.1, las siete fugas cerradas, test de integración de invisibilidad sembrando un borrador | Inerte: nadie crea borradores                        |
| 3   | `sellers`, `tenant_sellers`, trigger de 4.4, flag `sellers`       | Esquemas Drizzle, arnés de aislamiento                                                                                        | Inerte                                               |
| 4   | —                                                                 | Identidad (3.1 a 3.5), `/super-admin/vendedores` (alta, estados), `/vendedor` vacío, middleware (5.9)                         | Flag apagado                                         |
| 5   | —                                                                 | `createDraftTenant`, carga rápida, listado y edición de borradores, barrido de vencidos (4.5)                                 | Flag apagado                                         |
| 6   | —                                                                 | Cookie, contrato de guards, rama del layout, aperturas de 5.4 y 5.5, tests de lista cerrada y zonas cerradas                  | Flag apagado                                         |
| 7   | —                                                                 | Compartir horarios del asesor (5.8)                                                                                           | Flag apagado                                         |
| 8   | `tenant_handoffs`, columnas de términos de `staff_users`          | Esquemas                                                                                                                      | Inerte                                               |
| 9   | —                                                                 | Entrega completa (sección 6), tarjeta del asesor en Equipo, aperturas de turnos fijos                                         | Flag apagado                                         |
| —   | —                                                                 | Encender `sellers` con OK del dueño                                                                                           | Fase 1 en producción                                 |
| 10  | `seller_commissions`, `seller_payouts`, flag `seller_commissions` | Esquemas                                                                                                                      | Inerte                                               |
| 11  | —                                                                 | Cálculo puro, barrido, liquidación, extracto (sección 7)                                                                      | Flag apagado; se enciende antes del primer `payable` |
| 12  | —                                                                 | Mover `pulseByTenant` a `src/modules/tenants/tenant-pulse.service.ts`, exportada                                              | Sin cambio visible                                   |
| 13  | —                                                                 | Cartera (sección 10) con el flag `sellers`                                                                                    | Visible para vendedores                              |

La comisión más temprana pasa a `payable` unos 60 días después de la primera entrega (30 de prueba más 30 de espera): los PR 10 y 11 no frenan la salida a la calle.

## 10. Cartera

`/vendedor` lista los complejos del vendedor por etapa: borrador, en prueba (día N de 30), pagando (meses comisionados sobre el tope), perdido. Una lista simple; no se agregan tablas.

- Señales: `pulseByTenant` (última reserva, reservas y reservas online de 7 días; ya excluye las reservas cargadas por staff y necesita `withDisposableWorkerDb`), `tenants.last_staff_seen_at`, `tenant_subscriptions.status` y `last_payment_at`, `getProfileGaps`. **No** se devuelve `playersCount` ni nada de `getTenantActivity` o `recentOnlineBookings`, que traen mails y nombres.
- Test canario: el JSON de la cartera no contiene ningún nombre, mail ni teléfono sembrado.

## 11. Pendientes del dueño

| Pendiente                                                                | Bloquea               |
| ------------------------------------------------------------------------ | --------------------- |
| Texto de la pantalla de entrega (términos y acceso del asesor)           | PR 9                  |
| Días hasta borrar un borrador sin entregar y tope de borradores abiertos | PR 5                  |
| Plazo máximo para completar los meses que comisionan                     | PR 11                 |
| Si comisión y premio de referidos se acumulan                            | PR 11                 |
| Día de liquidación                                                       | PR 11 (solo la vista) |

## 12. Riesgos aceptados

- Quien intercepte el link de entrega puede quedarse con el complejo. Lo acotan las 48 horas, el uso único y el mail sin verificar (6.5).
- La cuenta del vendedor no tiene segundo factor.
- Durante los 7 días el asesor ve nombres de clientes en Hoy y la Grilla. Lo dice la pantalla de entrega y el dueño lo puede cortar.
- Los servicios del vendedor usan el pool worker desde la web; la barrera es el `WHERE seller_id`. Por eso los tests de aislamiento entre vendedores.
- Un cambio de bot entre el cobro y el barrido altera la proporción plan/total. Lo atrapa `needs_review`.
- La grilla del asesor no se actualiza en vivo (5.7).

## 13. Tests por fase

| Archivo                                                                  | Suite       | Qué prueba                                                                                                                                                                                   |
| ------------------------------------------------------------------------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `seller-session-cookie.test.ts`, extiende `impersonation-cookie.test.ts` | unit        | códec, etiqueta de dominio, atadura al JWT                                                                                                                                                   |
| `seller-guards.test.ts`                                                  | unit        | sin claim, fila `inactive` y `terminated`, flag apagado                                                                                                                                      |
| `seller-login-paths.test.ts`                                             | unit        | login, callback, reset e invitación con `is_seller`                                                                                                                                          |
| `allow-advisor-guard.test.ts`                                            | unit        | conjunto cerrado de 5.4                                                                                                                                                                      |
| `advisor-forbidden-zones.test.ts`                                        | unit        | cada zona de 5.5 rechaza al asesor; canchas no llaman a `changeBilledCourts`                                                                                                                 |
| `root-middleware.test.ts`, `story-route.test.ts`                         | unit        | rutas nuevas                                                                                                                                                                                 |
| `draft-invisibility.test.ts`                                             | integración | buscador, disponibilidad, sitemap, `rival_board_tenants()`, ficha, story pública, `runExpireTrials`, `runOnboardingAbandonmentSweep`, cero `notifications`; control positivo tras la entrega |
| `handoff.test.ts`                                                        | integración | un solo uso, vencido, dos envíos simultáneos, compensación con y sin `consumed_at`                                                                                                           |
| `isolation-app-role.test.ts`                                             | rol real    | cinco tablas sin permisos, trigger de `draft`, vendedor A no ve complejos de B                                                                                                               |
| `seller-commission.calc.test.ts`                                         | unit        | mensual, anual, con bot, tope mixto, redondeo, 8+ en revisión                                                                                                                                |
| `seller-commissions-sweep.test.ts`                                       | integración | idempotencia, paginación, devolución antes y después de liquidar, 30 días, liquidación con doble clic                                                                                        |
| `seller-portfolio.test.ts`                                               | integración | etapas, solo complejos propios, canario de datos personales                                                                                                                                  |
| `migrations-mirror-sync.test.ts`                                         | unit        | espejo de cada migración                                                                                                                                                                     |
