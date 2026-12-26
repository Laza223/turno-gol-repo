---
tema: Vendedores y referidos
verificado: 2026-12-26
codigo:
  - src/modules/sales
  - src/modules/sellers
  - src/server/sales
  - src/server/integrations/setter.ts
  - src/app/api/integrations/setter
  - src/app/_sales
  - src/app/(seller)
  - src/app/(super-admin)/super-admin/vendedores
  - src/modules/referrals
  - src/app/(super-admin)/super-admin/venta
  - src/app/(auth)/entrega
  - src/app/(business)/r
  - src/shared/db/schema/sellers.ts
  - src/shared/constants.ts
  - src/app/(admin)/settings/invitar
  - src/components/dashboard/ReferralShareBanner.tsx
  - supabase/migrations/20260424000094_referrals.sql
  - supabase/migrations/20260424000127_tenant_draft_status.sql
  - supabase/migrations/20260424000128_tenant_handoffs.sql
  - supabase/migrations/20260424000132_sellers.sql
---
# Vendedores y referidos

> Fuente de verdad sobre vendedores y referidos. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Dos formas de que entren complejos nuevos. **Referidos**: un complejo recomienda a otro con su link y, si el referido paga, gana un mes. **Vendedores**: una persona visita un complejo, le deja armado el sistema como "borrador" y se lo entrega al dueño con un link. Los referidos funcionan hoy; de vendedores existen el borrador, la entrega y el panel propio del vendedor, que está detrás del flag `sellers` (apagado): mientras tanto lo opera el super admin.

## Cómo funciona hoy

### Referidos entre complejos
- Programa **permanente**: no hay fecha de cierre (`REFERRAL_PROMO_ENDS_AT` ya no existe).
- Cuenta como referido cualquier complejo que se registre con el link `/r/<código>`, al que se le cargue el código en el alta asistida, o al que el super admin le asigne referidor a mano (`assignReferrer`, solo si no tiene referidor ni premio en curso). El premio se gana cuando el referido paga, aunque sea mucho después (src/modules/referrals/referral.service.ts).
- Atribución: el código debe existir; un complejo no puede ser su propio referidor (CHECK en la base); un código inválido nunca frena un alta; que quien se registra sea staff del referidor NO invalida el referido (un segundo complejo del mismo titular cuenta si paga). No hay ventana de fechas. El alta con Google existe para dueños y el código viaja en `user_metadata.referral_code`.
- Código de referido: opaco, 8 caracteres (alfabeto sin I/L/O/0/1), lo emite el sistema para todos los complejos y nunca es el slug (src/modules/referrals/referral.schema.ts). `createTenantWithTrial` lo genera con `ensureReferralCode` (best-effort; si falla queda "Generar mi link" en `/settings/invitar`). La atribución usa `/register?ref=` con respaldo en localStorage y se copia a `staff_users.signup_referral_code`. La landing `/r/<código>` no se indexa y muestra el nombre del que recomienda solo por ese código.
- Datos: `tenants.referral_code` (único), `referred_by_tenant_id`, `referral_reward_status` (`earned`, `manual_pending`, `applied`, `rejected`, `over_cap`) y `referral_reward_at`; `staff_users.signup_referral_code`. La limpieza de retención solo anula `tenants.referral_code`; `referred_by_tenant_id` y `referral_reward_*` no se tocan (son historia del referidor). `tenants` no tiene RLS: toda query proyecta columnas explícitas.

### Premio
- Por cada complejo referido que paga su primer mes, el referidor gana **1 mes bonificado**, con **tope de 6 meses por referidor** (`REFERRAL_REWARD_CAP = 6`, src/shared/constants.ts). Del séptimo referido en adelante el referidor no suma (`over_cap`); el referido igual arranca con sus 30 días.
- "Pagó su primer mes" = primer cobro real aprobado de la suscripción del referido. Se marca con un UPDATE condicionado a `referral_reward_status IS NULL` (idempotente), solo en los dos caminos de plata real (webhook en `dunning.service.ts` y el reconcile). No cuentan activación forzada por soporte, prueba extendida ni piloto sin pago. Corre en un savepoint que traga errores (un bug de referidos no frena el cobro) y un advisory lock por referidor evita pasar el tope con cobros simultáneos (src/modules/referrals/referral-reward.service.ts).
- Cada premio lo aprueba el fundador con un click en el super admin (bloque en el Pulso).
- Se aplica automático solo si el referidor está en `trialing` sin suscripción en MP, o en `trialing` con un checkout pendiente que nunca cobró: se extiende la prueba `REWARD_TRIAL_DAYS = 30`. En cualquier otro caso queda `manual_pending`. Nunca se cancela la suscripción para regalar un mes. Un referidor en `canceled`, `churned` o `deleted` pierde el premio; `suspended`/`blocked` siguen vigentes. Un referidor en plan free cae en manual.
- Referidor que ya tiene débito: método A (manual). MP cobra como siempre, el fundador devuelve ese cobro desde el panel de MercadoPago y toca "Ya lo apliqué" en el super admin; el preapproval no se toca. Se devuelve el próximo cobro aprobado (un premio, un cobro); en plan anual se devuelve 1/12; si el referidor se da de baja antes, el premio no se paga. "Primer cobro" es el primero desde que el complejo tiene referidor. El código solo registra `manual_pending` y "Ya lo apliqué": la devolución es operación manual del fundador (TurnoGol no reembolsa por API). La medición S1-S5 en el sandbox sigue pendiente antes del primer premio.

### Anuncio al complejo
- Franja en Hoy: "Obtené hasta 6 meses gratis de TurnoGol" (usa `REFERRAL_REWARD_CAP`), con "Ver condiciones" hacia `/terminos#referidos` (punto 7 de los Términos). Aparece solo para el admin (nunca el Encargado), con código generado y sin descartar (`settings.referral_banner_dismissed_at`) (src/lib/dashboard/referral-banner.ts).
- El referido arranca con los 30 días de prueba de siempre y no recibe nada extra; los 30 días no se anuncian como regalo por venir referido.

### Vendedores: lo que existe
- **Borrador**: un complejo armado en la visita es `tenant_status = 'draft'`, sin dueño y sin fila en `tenant_subscriptions` hasta la entrega. Es invisible: sin ficha pública, sin reservas online, sin cobros, fuera de métricas y de referidos. Slug provisorio `borrador-<uuid completo>`; el real se genera al entregar (src/modules/sales/draft.service.ts).
- El borrador lleva solo datos del negocio (nombre, dirección, canchas, horarios, precios). Su grilla es solo para mirar (staff en `read_only`); turnos fijos y datos de clientes se cargan después de que el dueño aceptó.
- Un trigger impide que el rol `turnogol_app` cree un complejo en `draft` o lo saque de `draft` (decide por `current_user`, no por GUC). El borrador se crea y entrega solo por el pool worker (migraciones 127 y 128).
- **Entrega**: link de un solo uso (token de 32 bytes aleatorios; se guarda solo el sha256) que vence a las **48 horas**; abrirlo no lo consume. El dueño carga nombre, celular y contraseña y acepta los términos (`terms_accepted_at`, `terms_version`). Recién ahí el complejo pasa de `draft` a `trialing` con `trial_ends_at = ahora + 30 días` y `billed_courts = max(1, canchas online)`. El staff queda con `email_verified_at` NULL: hasta confirmar el mail no puede suscribirse, reactivar, cambiar canchas facturadas ni invitar equipo. Un solo link abierto por complejo. El vendedor nunca conoce la contraseña (src/modules/sales/handoff.service.ts, src/app/(auth)/entrega).
- Desde el detalle del borrador se puede "Mostrar demo" (lo que falte se completa con valores de ejemplo). No se puede entregar a un mail que ya es de un jugador, de un complejo o de un vendedor. (src/app/_sales/draft-detail-view.tsx, src/modules/sales/handoff.service.ts)
- Con el flag `sellers` apagado, el link lo emite el **super admin** (modo venta en `/super-admin/venta`).
- **Panel del vendedor** (`/vendedor`, flag `sellers`, global `false`): arma sus borradores, los muestra y los entrega con el mismo flujo del super admin. Solo ve los suyos. `requireSeller` exige el flag, el claim y la fila activa en `sellers`, y cada página lo vuelve a pedir (src/modules/sellers/seller.guards.ts). El alta y la baja de vendedores están en `/super-admin/vendedores`.
- Las pantallas viven una sola vez en `src/app/_sales/` y las acciones en `src/server/sales/draft-actions.ts`; `/super-admin/venta` y `/vendedor` son capas finas con su guard. `src/modules/sales/` recibe un `SalesActor` (super admin o vendedor) y filtra por `seller_id`.
- **Puerta del setter** (`/api/integrations/setter/complejos`, src/server/integrations/setter.ts): un servicio nuestro arma el borrador entero en un pedido y recibe el link de entrega. Usa las mismas acciones y validaciones del modo venta, en nombre del super admin activo más antiguo de `SYSTEM_ADMIN_EMAILS`, y la auditoría lo marca con `via: setter`. El id del complejo sale de la `reference` que manda el servicio: repetir el pedido corrige el mismo borrador, cancela el link anterior y pisa lo que alguien haya tocado a mano en `/super-admin/venta`; no hay forma de nombrar un complejo que no creó él. La localidad tiene que existir con su nombre oficial en esa provincia; si no, rechaza. El punto del mapa queda como aproximado. El `GET` devuelve solo el estado y cantidades (mail confirmado, turnos fijos, reservas online). Sin `SETTER_API_SECRET` la puerta rechaza todo; tope de 60 pedidos por día.
- **Sin precio o sin horario no se inventa nada.** Si el pedido no los trae, las canchas nacen sin precio, los siete días quedan cerrados y `settings.pending_setup` dice qué falta (`savePendingSetup`, src/modules/onboarding/onboarding.service.ts). El dueño puede aceptar el complejo igual: ve un aviso en todo el panel y los puntos rojos, y en `/settings/horarios` carga las dos cosas juntas, con lo que ya había dicho puesto y vacío lo que no. Mientras tanto no aparece en el buscador ni en el sitemap, y su link dice que no está tomando reservas (`PublicTenant.pendingSetup`). Al guardar se abre y aparece. El `GET` de la puerta devuelve lo que falta en `missing`.
- Los links vencidos o cancelados sin consumir se borran a los 7 días (guardan un mail antes del consentimiento); los consumidos quedan como rastro (src/modules/sales/handoff-purge.ts, worker `data-retention-cleanup`).
- Tablas `sellers` y `tenant_sellers` (migración 132): solo las toca el pool worker, con `seller_id` explícito en el WHERE, que es la única barrera. RLS + FORCE sin policies y cero permisos para `turnogol_app` (solo el pool worker). `sellers.status` tiene dos valores (`active`, `inactive`). `tenant_sellers` tiene `tenant_id` (PK), `seller_id`, `created_at`, `handed_off_at`; `tenant_handoffs.seller_id` agregado. Las tablas no llevan texto libre. La atribución vive aparte de `tenants` a propósito (`tenants` es global y sin RLS). `/entrega` no consulta el flag `sellers`.

## Por qué
- 2026-09-26: programa de referidos "un mes por cada complejo que paga"; cuenta el primer cobro real aprobado.
- 2026-09-28: tope del premio bajado de 12 a 6 meses por referidor.
- 2026-10-22: método A manual para referidores con débito; el fundador aprueba cada premio.
- 2026-10-31: referidos permanentes, sin fecha de cierre. Las altas con código posteriores al corte que quedaron con `referred_by_tenant_id` NULL se corrigen con "Asignar referidor" en el super admin.
- 2026-11-27: el premio es un mes (30 días de prueba extra o devolución del próximo cobro), no "un mes del plan Completo" (ese plan ya no existe; el precio es por cantidad exacta de canchas).
- 2026-11-30: el vendedor es una identidad propia (tabla `sellers` con su `auth_user_id` y fila en `staff_users` con mail sintético), no un rol en `system_admins`, porque `resolveSystemAdmin` exige el mail en `SYSTEM_ADMIN_EMAILS`. El vendedor no cambia el precio del plan, la prueba de 30 días, los referidos entre complejos, el alta asistida ni la impersonación.
- 2026-12-26: un complejo armado por otro nunca lleva un precio puesto por nosotros. Se prefiere que quede cerrado y con aviso a que un jugador vea un precio que el dueño no eligió.
- 2026-12-26: la puerta del setter va por Route Handler y no por Server Action porque el que llama es otro servicio, sin sesión. Lleva secreto propio para poder cortarla sin tocar nada más.
- Borrador + entrega reemplaza al alta asistida como camino de alta en campo, por sus cuatro límites (ve todos los complejos, pide el mail del dueño de entrada, el complejo nace sin canchas ni precios, no queda registrado quién vendió). El alta asistida sigue existiendo (src/modules/tenants/assisted-signup.service.ts).

## Lo que ya no es así
- La ventana de altas hasta el 2026-10-31 sin cupos: eliminada el 2026-10-31.
- "Cada 2 complejos que traés y pagan, 1 mes", el esquema 1 a 1 manual del board y el D8 provisional: superados por la decisión del 2026-09-26. Tampoco existe la regla "el piloto no cuenta como referido hasta el día 91".
- Premio "un mes del plan Completo": ese plan no existe.
- Descartados para premiar: pausar el preapproval un ciclo, mover la fecha de cobro y cancelar y recrear la suscripción.
- El tope de 12 meses por año: es 6.
- El estado `terminated` de vendedor y las columnas `attributed_at`, `access_until`, `commission_bps`, `commission_max_months` en `tenant_sellers`: el diseño del 2026-11-30 las proponía, hoy no existen.

## No decidido
Decidido el 2026-11-30 pero **no construido** (el código todavía no lo hace):
- Comisión, liquidación y cartera del vendedor. No existen.
- Barrido de borradores sin entregar a los **30 días** (plazo decidido el 2026-12-12, `SELLER_DRAFT_POLICY` en src/modules/sales/draft.service.ts): todavía no se borra nada. El tope de borradores abiertos por vendedor sigue sin decidir (hoy, sin tope).
- Reasignación del complejo atribuido: solo el super admin, con auditoría.
- Acceso de "asesor" tras la entrega: 7 días a Hoy, Grilla, Canchas y turnos fijos (solo lectura en Hoy/grilla; sin Equipo, facturación, Mercado Pago, exportación, Caja, Jugadores ni el resto de Ajustes). El dueño lo ve en Equipo y puede cortarlo o reabrirlo (cada reapertura, otros 7 días). Nunca mueve plata ni facturación. No existen `resolveAdvisorContext` ni `access_until`.
- El porcentaje y el tope de comisión por vendedor van en la base, no en el repo. Detalle comercial en el repo privado turnogol-negocio.

Propuesto, sin construir:
- Cookie `tg_seller_session` de 2 horas, firmada con HMAC, atada al `seller_id` del JWT; `AdvisorAuth` fuera de `StaffRole`. Cartera `/vendedor` por etapa sin nombres, mails ni teléfonos. Riesgos aceptados: quien intercepte el link puede quedarse el complejo (acotado por 48 h, uso único y mail sin verificar), el vendedor no tiene segundo factor, el asesor ve nombres de clientes 7 días y su grilla no es en vivo.
- Barrido diario que pase a `deleted` los borradores sin entregar con más días que el límite y borre sus fotos de R2 (sin `wipeTenant`). No existe; el límite de días y el tope de borradores abiertos los define el dueño.
- Si se implementa `terminated` o el flag `seller_commissions` (hoy inexistente), hace falta `ALTER TYPE` / migración nueva.
