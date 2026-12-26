---
tema: Staff, roles y super admin
verificado: 2026-12-26
codigo:
  - src/modules/staff
  - src/modules/auth
  - src/modules/super-admin
  - src/app/(super-admin)
  - src/app/(admin)/settings
  - src/app/(admin)/canchas
  - src/app/(auth)
  - src/app/select-tenant
  - src/components/layout/admin-sidebar.tsx
  - src/shared/security/impersonation-cookie.ts
  - scripts/seed-system-admin.ts
  - src/server/middleware/with-tenant.ts
  - src/modules/tenants/assisted-signup.service.ts
---
# Staff, roles y super admin

> Fuente de verdad sobre el staff de los complejos (dueño y encargado) y el panel de super admin de TurnoGol. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Cada complejo tiene dos tipos de usuario de panel: el **dueño** (`admin`) y el **encargado** (`manager`). Además, el equipo interno de TurnoGol tiene un panel aparte, el **super admin**, para dar soporte, dar de alta complejos e impersonar.

## Cómo funciona hoy

### Roles
- `staff_role` tiene solo 2 valores: `admin` (se muestra "Dueño") y `manager` (se muestra "Encargado"). `read_only` y recepcionista ya no existen (src/shared/db/schema/enums.ts, src/modules/staff/roles.ts).
- Los dos roles son fijos: no hay editor de permisos, ni permisos granulares, ni horarios de acceso, ni PIN. Las acciones sensibles se protegen solo por rol.
- Puede haber varios `admin` por complejo; tiene que quedar al menos uno activo.

### Qué puede hacer el Encargado
- Entra a Hoy, Grilla, Agenda/Reservas, Caja (entera), Clientes y Fijos (abonados) y Torneos (si el flag está prendido) (src/modules/staff/roles.ts, src/components/layout/admin-sidebar.tsx).
- **No** entra a Ajustes (incluye Equipo, Facturación y Mercado Pago), ni a Canchas, ni a Reportes/Métricas (`/analiticas` y sus APIs son solo del dueño).
- Canchas y Reportes desaparecen del menú del encargado. Ajustes, "Agregar producto" y, en Torneos, crear el primero / cancelar / borrar se le muestran con candado y "Solo el dueño".
- Si el encargado entra a cualquier `/settings/*`, rebota a `/grilla` con el aviso "No tenés acceso a Ajustes" (src/app/(admin)/settings/layout.tsx).
- En Productos el encargado repone y da salida de stock, pero no agrega, edita ni pausa productos (src/app/(admin)/caja/productos/actions.ts).
- El checklist de arranque y el tour de Hoy son solo del dueño.
- `/canchas` es solo del dueño: la página usa `requireAdminStaff()` (el encargado rebota) y las Server Actions de canchas usan `requireAdminStaffAction()` (src/app/(admin)/canchas).

### Guards
- `requireOperatorStaff()` (admin + manager; sirve para páginas y Server Actions) y `requireAdminStaff()` / `requireAdminStaffAction()` (solo admin). No existe `requireOperatorStaffAction`. `requireBillingAdminStaffAction()` (solo admin) es para lo de pagarle a TurnoGol y confirmar el mail: no se frena por la mora ni por el plan no activo, solo en un complejo borrado o en borrador (src/modules/staff/guards.ts).
- Caja usa `requireOperatorStaff` porque también la usa el encargado. Hoy (`/dashboard`) usa el mismo guard: el encargado ve Hoy.
- El rol se relee siempre de `tenant_staff_members` (nunca del JWT) filtrando `is_active = true`. Una baja vale en el próximo request; no hay blacklist de tokens (src/modules/staff/staff.service.ts).
- `/settings/*` es solo admin por el guard del layout.

### Equipo (Ajustes > Equipo)
- Solo admin. `/staff` es un redirect a `/settings/equipo`. Cada Server Action repite `assertActorIsAdmin` leyendo el rol de la DB dentro de la transacción ("Solo un administrador puede gestionar el equipo.") (src/app/(admin)/settings/equipo/actions.ts).
- Al invitar, el rol preseleccionado es Encargado (`DEFAULT_INVITE_ROLE = 'manager'`): sumar un admin tiene que ser decisión explícita.
- Para invitar (o reenviar) el dueño tiene que haber confirmado su mail ("Confirmá tu mail para invitar a tu equipo."). En solo lectura o con el plan no activo no se toca el equipo.
- `inviteStaffAction`: upsert de `staff_users` por el pool worker, upsert en `tenant_staff_members` (si ya existía, lo reactiva con el rol elegido) e `inviteUserByEmail` con redirect a `/api/auth/callback?next=/dashboard`. La persona invitada crea su contraseña al entrar.
- No se puede invitar un mail de jugador ni de vendedor de TurnoGol, ni una cuenta de complejo que todavía no confirmó su mail.
- Una cuenta de Auth que ya existe sin ningún rol no se reusa: se borra y se crea de nuevo (`prepareInviteeAccount`). Si la cuenta ya estaba registrada y confirmada (por ejemplo, admin de otro complejo), no sale mail nuevo y la pantalla lo dice.
- "Reenviar invitación" aparece en quien fue invitado y todavía no entró nunca ("Invitación pendiente"); un miembro dado de baja ofrece "Reactivar". Si la cuenta ya confirmó el mail, al reenviar sale el de recuperación de contraseña.
- Nadie cambia su propio rol ni se puede dar de baja al último admin activo.
- Ajustes es un índice (ver `alta-y-onboarding.md`); Canchas salió de Ajustes a `/canchas`.

### Login, cuentas y complejos
- El staff entra con email y contraseña; el jugador con magic link / OAuth. Mismo formulario para admin y manager; una cuenta de jugador recibe el mensaje genérico "Email o contraseña incorrectos." (src/app/(auth)/login/actions.ts).
- Ruteo después del login: contraseña temporal → `/reset-password`; super admin → `/super-admin`; vendedor → `/vendedor`; 0 complejos → `/onboarding`; 1 → `/dashboard`; varios → `/select-tenant`.
- Reset de contraseña con Server Actions de Supabase Auth (`forgot-password`, `reset-password`).
- El registro crea un `staff_users` sin complejo; la persona queda como `admin` recién al crear el complejo en el onboarding (`createTenantAction`).
- Un mismo staff puede operar varios complejos con un rol por complejo (`tenant_staff_members`, único por tenant + staff). Usa el mismo email y elige en `/select-tenant`, que setea el `tenant_id` del JWT; nunca hay un JWT con dos tenants. No hace falta una cuenta por complejo.
- `staff_users` es global con RLS relacional (un staff ve a sus colegas del mismo complejo). No tiene policy de INSERT/UPDATE para el rol app: el alta corre por el pool worker.
- PWA: un único `manifest` con `start_url '/'`. Un staff logueado que entra a `/` no es redirigido: ve un acceso al panel (`resolveStaffPanelPath`). El push web y el service worker se eliminaron (`public/sw.js` es solo un apagador).

### Quién usa el panel (decisión de diseño, 2026-11-29)
- El encargado no es quien paga, pero su adopción decide si el producto funciona. Usuario primario del panel: el encargado en el mostrador de noche, con mouse (persona ficticia). Secundario: el dueño, que mira de noche desde el celular y casi no entra a Métricas (PRODUCT.md manda sobre doc3, que ponía al dueño en el mostrador).
- Hoy el encargado suele entrar con el usuario del dueño (cuenta compartida) y el panel no sabe quién cobra. Ni la pantalla de inicio ni la navegación pueden depender de que el encargado tenga usuario propio. Cuentas separadas: no se empujan por ahora (el código igual soporta el rol y la invitación).

### Super admin: acceso
- Es el equipo interno de TurnoGol (`system_admins`, email único). El panel está en rutas separadas (`/super-admin/*`), con noindex, y comparte el `/login` del staff (src/app/(super-admin)/super-admin/layout.tsx).
- Triple chequeo fail-closed: claim del JWT `is_system_admin`, fila en `system_admins` con `status 'active'` (manda la DB: revocación inmediata) y email de la fila en la allowlist `SYSTEM_ADMIN_EMAILS`. Cualquier fallo es indistinguible (páginas a `/login`, acciones "No autorizado."). El rate-limit lo aplica `requireSystemAdminAction` (src/modules/auth/system-admin.guards.ts).
- Hay un cuarto paso parcial: si la fila tiene `mfa_secret` sin `mfa_verified_at`, se deniega.
- **MFA TOTP no se exige de verdad**: las columnas existen, pero no hay flujo de enrolamiento ni verificación de código. La whitelist de IP se descartó (IPs dinámicas).
- Alta de un super admin: `pnpm seed:system-admin <email> [nombre] [apellido]` (idempotente). Si la cuenta ya existe y no tiene ningún rol, la reemplaza. Crea el usuario en Supabase Auth con email confirmado (password opcional por `SUPERADMIN_SEED_PASSWORD`), inserta en `system_admins` por el pool worker y setea `app_metadata` (`is_system_admin`, `system_admin_id`). Después hay que agregar el email a `SYSTEM_ADMIN_EMAILS`. `system_admins.id` es distinto de `auth.users.id`. El primer admin nunca se crea desde la app (RLS con FORCE y sin policy de INSERT; tercera variable de contexto `app.current_system_admin_id`) (scripts/seed-system-admin.ts).
- El login registra `last_login_at` / `last_login_ip` con throttle de 15 minutos.
- El panel lee cross-tenant con el rol worker (`getWorkerDb` / `withDisposableWorkerDb`, BYPASSRLS), no con el service role: con el rol de la app vería 0 filas (src/modules/super-admin/tenants.service.ts).
- "Estado del sistema" (`GET /api/admin/system-status`) lo ve solo un super admin; un admin de complejo recibe 403.

### Super admin: pantallas
- Portada = el Pulso (jugadores nuevos, reservas online y del complejo, complejos con movimiento, series, atención, premios de referidos). El menú suma Complejos, Venta, Vendedores (solo con el flag `sellers`; ver `vendedores-y-referidos.md`), Jugadores, Bot de WhatsApp y RIVAL. Cada bloque carga aislado con tope de tiempo. MRR, embudo de onboarding y webhooks siguen dentro del Pulso.
- Listado de complejos (`/super-admin/tenants`): búsqueda por nombre, slug o email, filtro por estado, 20 por página. El detalle tiene 4 pestañas por `?tab=` (resumen, suscripción, actividad, acciones).
- El MRR se calcula por suscripción activa con el precio de catálogo por cantidad de canchas (`buildPriceBreakdown`), en equivalente mensual (incluye el descuento anual y el bot). No usa `plans.price_monthly` ni la fórmula lineal. Las métricas cross-tenant nunca se exponen a un usuario de la plataforma (src/modules/super-admin/dashboard.service.ts).

### Super admin: acciones sobre un complejo
- **Alta asistida** (`/super-admin/tenants/nuevo`): crea la cuenta del dueño con email confirmado y contraseña temporal mostrada una vez (`force_password_change`), precarga los datos, acepta referido opcional, abre el wizard desde Canchas y da `TRIAL_DAYS` (30) de prueba. Audita `support.tenant.created` en la misma transacción. Rechaza si el email ya es de un jugador o de un staff con algún complejo (activo o dado de baja). Si el email quedó de un alta a medias (una cuenta que nunca tuvo complejo), la borra y da el alta de cero, con ids nuevos; super admins, vendedores y jugadores no se tocan (src/modules/tenants/assisted-signup.service.ts).
- **Forzar estado** (`FORCEABLE_TRANSITIONS`, src/modules/super-admin/support.service.ts): trialing→active; active→past_due; past_due→active|suspended; suspended→active|trial_expired; blocked→active|churned; canceled→active|trial_expired; churned→active; trial_expired→active; free→active. `deleted` y `draft` no son forzables (el borrado real es solo del cron de retención). Los destinos destructivos (`blocked`, `deleted`) exigen escribir el nombre exacto del complejo, validado también en servidor. `suspended` no es destructivo aunque corta el acceso.
- Auditoría: `support.tenant.status_forced` con el super admin como actor, más la fila propia de la transición del lifecycle (p. ej. `tenant.suspended` con reason `dunning_day_7` fijo, sin motivo del operador).
- **Reactivar** (`reactivateTenant`): desde canceled, churned, blocked, past_due, suspended, trial_expired o free, si tiene suscripción. Complejo y suscripción vuelven a `active`, abre período nuevo (+30 días mensual, +365 anual) y audita `status_forced` con reason `reactivated_by_support`. No pide nombre ni toca MercadoPago.
- **Extender prueba** (`extendTrial`): 1 a 90 días; `trial_ends_at = max(ahora, fin actual) + días`; audita `support.tenant.trial_extended`. Funciona en `trialing` y en `trial_expired`/`free` (re-arma como trialing y resetea los avisos de fin de prueba). En otro estado da `TrialNotActiveError`. La pantalla habilita "Extender trial" en esos mismos estados; en los demás muestra "Solo se puede extender con el complejo en trial o con la prueba vencida."
- **Plan**: ya no existe "cambiar plan sin cobro". Soporte puede corregir la cantidad de canchas facturadas (`changeBilledCourtsAction`: aplica ya, ajusta el monto en MercadoPago, audita `support.tenant.plan_changed`), aplicar el precio de catálogo vigente y guardar la cotización de 8+ canchas. El asistente de WhatsApp se prende o apaga por complejo (ver `bot-whatsapp.md`).
- **Cancelar suscripción**: motivo de 3 a 500 caracteres y nombre del complejo; conserva el período pagado y cancela el preapproval en MP (`cancelled` con dos L en la API de MP). Con la prueba ya vencida, el complejo queda en plan no activo.
- **Settings del complejo**: solo campos de una lista cerrada (`z.strictObject`): `requires_deposit`, `deposit_percentage` (0-100), `cancellation_policy`, `accepts_*`, `allow_online_booking`, `hide_public_prices`, `booking_advance_days` (1-60), `booking_min_advance_hours` (0-48), `late_cancel_hours` (0-24). Nunca JSON libre; audita `support.tenant.settings_updated`. El cambio y su audit no van en la misma transacción (src/modules/super-admin/support.schema.ts, support.service.ts).
- **Resetear contraseña de un staff**: solo miembros activos del complejo; genera una temporal `TG-<10 hex>`, la setea con Supabase Admin y `force_password_change=true` (el staff va a `/reset-password` al entrar); audita `support.user.password_reset`.
- **"Ocultar del buscador" / "Volver a mostrar"** (`tenants.marketplace_visible`): el complejo sale de la búsqueda, las localidades, el sitemap y RIVAL; la ficha sigue abriendo por link, con `noindex`. El complejo no puede cambiarlo desde Ajustes. Audita `support.tenant.marketplace_visibility_updated`.
- Las acciones de soporte sobre suscripciones necesitan que el complejo tenga fila en `tenant_subscriptions`; sin ella tiran `SubscriptionNotFoundError`. El catálogo vigente es por cantidad de canchas; `predio`/`complejo`/`estadio` son planes archivados (para armar fixtures de test, usar el plan activo actual).

### Impersonación
- Cookie `tg_sa_impersonate` firmada con HMAC SHA-256 (`IMPERSONATION_COOKIE_SECRET`, mínimo 16 caracteres), httpOnly, sameSite lax, TTL 1 hora (src/shared/security/impersonation-cookie.ts).
- Exige que el complejo tenga un admin activo (sirve de proxy para las FK), audita `support.impersonation.started` antes de emitir la cookie y se revalida en cada lectura contra la fila de `system_admins` y la allowlist. Hay banner "Impersonando" y el botón usa `ConfirmDialog`.
- La sesión impersonada saltea el lifecycle en páginas y Server Actions.
- En los Route Handlers (`withTenant`) la impersonación también lee un complejo blocked/churned/deleted (por ejemplo, para bajar la planilla de ingresos). Escribir por `/api/*` sigue bloqueado según el estado del complejo (src/server/middleware/with-tenant.ts).

## Por qué
- **2 roles, sin PIN (2026-06-18, migración 029)**: se quitó `read_only` y el recepcionista; el PIN de 4-6 dígitos de la spec original nunca se construyó.
- **Encargado entra a Hoy, pero no a Métricas (2026-09-19)**: Hoy es la pantalla del mostrador; las métricas son del dueño. Canchas pasó a ser solo del dueño el 2026-09-10.
- **Cuenta compartida del encargado (2026-11-29)**: el diseño no puede asumir que el encargado tiene usuario propio.
- **Impersonación y alta asistida**: se construyeron después de haberse diferido en 2026-06-18 (alta asistida desde 2026-10-22).
- **Super admin lee con rol worker** porque la RLS le devolvería 0 filas.

## Lo que ya no es así
- Los endpoints `/api/*` respondían 403 `TENANT_BLOCKED` aun impersonando: desde 2026-12-23 las lecturas pasan.
- Los tres roles (Dueño, Administrador, Recepcionista) con código de usuario de 4-6 dígitos para operaciones destructivas: hoy son 2 roles y sin PIN (superado desde 2026-06-18).
- "El manager ve casi todo, incluidas métricas, canchas y configuración general" (cambio #11): hoy no entra a Ajustes, Canchas ni Reportes (desde 2026-09-19).
- Hoy solo del admin, con el manager aterrizando en la Grilla (D5, 2026-08-01): desde 2026-09-19 el encargado ve Hoy y no rebota.
- La impersonación diferida a "Fase 2" fuera de v1: ya existe.
- Magic link para staff (ADR-002): deprecado por ADR-013; el staff entra con email y contraseña.
- Una cuenta por complejo (DECISIONES_SISTEMA, 2026-07-21): hoy un mismo email opera varios complejos.
- "Cambiar plan sin cobro" y los planes Predio/Complejo/Estadio como catálogo activo: reemplazados por precio por cantidad de canchas.
- El helper `isBlockedForStaff` ya no existe (lo reemplazó `lifecycleGateForStaff`); forzar `deleted` desde soporte quedó cerrado.
- Un manifest propio del panel con `start_url` en Hoy y `/` redirigiendo al panel (decisión 2026-11-08): no se hizo así.

## No decidido
- **MFA TOTP del super admin**: se mencionó como meta pero no está construido ni hay fecha; hoy solo hay denegación parcial si el secreto no está verificado.
- **Gobernanza del super admin (backlog v1.5, 2026-07-17)**: actor real + correlation_id + motivo obligatorio + `suspended` como estado destructivo. El actor real ya queda en `status_forced`; motivo obligatorio y `suspended` destructivo no.
- **Ordenar complejos por riesgo de churn** con signos vitales (última actividad del staff, reservas de 7 días, estado de suscripción) (propuesta de la visión v2, 2026-08-01): no hecho.
- **Cuentas propias para el encargado**: no se empujan por ahora (2026-11-29).
- Apple Sign-In: no existe en el código.
