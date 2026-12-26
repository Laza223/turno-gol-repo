---
tema: Runbook de incidentes
verificado: 2026-12-26
codigo:
  - src/app/api/status/route.ts
  - src/app/api/health/route.ts
  - src/shared/kill-switch.ts
  - src/shared/jobs/run-workers.ts
  - src/shared/jobs/definitions.ts
  - src/modules/bookings/booking.expiry.ts
  - railway.toml
  - scripts/launch-check.ts
  - scripts/seed-system-admin.ts
  - src/modules/super-admin/ops-alerts.service.ts
  - src/app/(super-admin)/super-admin/rival/
---
# Runbook: qué hacer cuando algo se rompe

> Guía de operación. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR. Reemplaza al runbook viejo (doc19), a RUNBOOK_LAUNCH, al deploy-playbook y al protocolo de 48 horas. Se lee antes de que pase algo y se actualiza después de cada incidente.

## Reglas que no se negocian
- **No hay PITR.** El respaldo es un backup diario de Supabase: se puede perder hasta 24 horas de datos. Nunca restaurar directo sobre producción (ver "Restaurar un backup").
- **Nunca tocar la base a mano** (dashboard o SQL suelto) salvo que este runbook lo diga. Si hay que hacerlo: dentro de una transacción (`BEGIN ... COMMIT/ROLLBACK`) y anotando qué se hizo y por qué. Un `UPDATE` sin `WHERE` es la forma más común de perder datos.
- Hay complejos reales en producción: avisar el efecto y esperar el OK del dueño antes de cualquier cosa que los toque (merge con migraciones, deploy, SQL contra Supabase remoto, jobs, cambios de datos). No es lo mismo "DB local (Docker)" que "prod".
- Antes de reintentar algo con efecto externo que falló (migración, deploy, pago, mensaje), verificar si el primer intento ya se aplicó.
- Nunca pegar una cadena de conexión ni una contraseña en un chat.
- Repo público: los avisos, issues y notas no llevan nombres de clientes ni números de un cliente.

## Accesos críticos
Vercel, Supabase, Sentry, GitHub, MercadoPago (cuenta de billing), Resend, el monitor de uptime externo (UptimeRobot) y el registrador/DNS (Cloudflare). Cuentas externas: no se verifican desde el repo.

Estados de proveedores: status.vercel.com, status.supabase.com, resend.com/changelog.

## Primer paso: leer la salud (`/api/status`, alias `/api/health`)
- En producción el endpoint público devuelve solo el semáforo: 200 = sano, 503 = algo caído. El detalle por subsistema (base, worker, pg-boss, latido del worker, Upstash, clave de cifrado, storage) exige el token:
  `curl -H "x-status-token: $STATUS_TOKEN" https://turnogol.app/api/status`
- `STATUS_TOKEN` se carga en Vercel (Production). Si no está, el detalle no sale por ningún lado en producción y hay que ir a los logs de Vercel y a Sentry. Fuera de producción el detalle sale sin token.
- Un latido del worker de más de 30 minutos hace que devuelva 503: así se detecta un worker muerto.
- Está cerrado a propósito: el detalle completo le anunciaba a cualquiera qué pieza estaba caída (por ejemplo, rate limit degradado).

## Qué tan grave es
| Nivel | Qué es | Respuesta / resolución de referencia |
|---|---|---|
| SEV-1 | Caído, o filtración de datos | menos de 15 min / menos de 1 h |
| SEV-2 | Función crítica degradada (no se reserva, MP no cobra, no entra nadie) | menos de 30 min / menos de 4 h |
| SEV-3 | Algo secundario (mails, reportes) | menos de 2 h / menos de 24 h |
| SEV-4 | Cosmético | próximo sprint |

Con una sola persona de guardia los tiempos son referencia, no compromiso. La decisión real: **¿está caído o filtrando datos o plata? Actuar ahora. ¿Puede esperar? Anotarlo.** Post-mortem completo solo para SEV-1 e incidentes de datos; para el resto alcanza una nota de unas 5 líneas en un issue de GitHub (qué pasó, impacto, causa, cómo se resolvió, qué cambia para que no vuelva). Sin culpables: si una persona pudo romper algo, falló el sistema (un test, una alerta, un proceso).

## Palancas de emergencia (sin tocar código)
| Si pasa esto | Palanca | Dónde |
|---|---|---|
| Rompen las reservas online de un complejo | `allow_online_booking = false` | Ajustes > Reservas del complejo, o super-admin |
| Rompen los pagos con MP de un complejo | `requires_deposit = false` (todo pasa a efectivo) | ídem |
| Rompe el panel de un complejo | fila `('suspended', true, <tenantId>)` en `feature_flags` (tarda ~60 s por el cache) | SQL Editor de Supabase |
| Regresión de código en la web | Promote to Production del deployment anterior | Vercel |
| Un complejo quedó bloqueado por la prueba (`trial_expired`) | "Extender trial" con los días que correspondan: vuelve a estar en prueba y al terminar vence solo. "Forzar estado" a "Activo" también lo destraba sin cobrar, pero no es una extensión de prueba y exige que tenga suscripción. Queda activo sin fecha de corte (ningún barrido lo vuelve a vencer) y el dueño no ve en Ajustes > Suscripción el botón para activar el plan; para cortarlo hay que forzarlo a "Pago vencido", que sigue el camino de la mora, con sus mails.  | super-admin, acciones de soporte del complejo |
| El bot de WhatsApp contesta mal en un complejo | "Pausar el asistente" (`whatsapp_connections.enabled = false`). No usar la baja del Plus, que toca el cobro, ni apagar el flag `whatsapp_bot`: si el complejo tiene Plus, el worker lo vuelve a prender en su barrido diario | Ajustes > Asistente de WhatsApp del complejo (entrando como soporte), o SQL Editor de Supabase |
| Rompe lo nuevo de RIVAL | vaciar `RIVAL_V2_ALLOWLIST` (apaga todo lo nuevo de RIVAL) | variable de Vercel, con redeploy |
| Mostrar un aviso a los admins | `NEXT_PUBLIC_SERVICE_DEGRADED='true'` | variable de Vercel (exige redeploy: se incrusta en el build) |

**No existe un botón de pánico global** (ni `DISABLE_PUBLIC_BOOKING` ni similar): solo el interruptor `suspended` por complejo (src/shared/kill-switch.ts). Ante algo que obligue a cortar todo, la respuesta es complejo por complejo o rollback completo. Si el kill switch no responde en 2 s, falla abierto (no suspende).

## Rollback o seguir hacia adelante
- 500 masivo en el checkout tras un deploy reciente: **rollback inmediato**.
- Caída total con deploy de menos de 30 minutos: rollback.
- Fuga entre complejos (SEV-1): rollback más una migración que corrija la policy.
- Migración fallida: evaluar si es reversible; si es destructiva, avanzar con un arreglo de datos.
- Bug cosmético: arreglar hacia adelante.
- Un webhook de MP que no llega: no es motivo de rollback, lo cubre el worker `reconcile-pending-payments`.
- Ante duda y reloj corriendo: rollback.

### Rollback de la web
1. Vercel > Deployments > buscar el último deployment bueno > Promote to Production (o `vercel rollback`). Alternativa si el panel no responde: `git revert <commit>` y push a `main` (pasa por el candado de checks).
2. Tarda de segundos a ~2 minutos. No toca la base y **no revierte migraciones**.
3. Verificar `/api/status` en 200 y `/api/health`.
4. Abrir un issue y buscar la causa sin presión.

### Rollback del worker
En Railway, Redeploy del deployment anterior. Es seguro porque pg-boss guarda los jobs en Postgres.

### Rollback de la base
Una migración se deshace con otra migración reversa por el flujo normal (`docs/guias/migraciones.md`). Para un incidente mayor, restaurar un backup (sección siguiente).

## Problemas frecuentes

### No carga la app (SEV-1)
1. ¿Vercel o Supabase con incidente? Mirar sus páginas de estado y esperar.
2. ¿Hubo un deploy hace menos de 30 minutos? Rollback.
3. Supabase: ¿el pool de conexiones al 100%? Redeploy del mismo commit en Vercel cierra conexiones huérfanas; si persiste, mirar queries largas:
   `SELECT pid, state, query, query_start FROM pg_stat_activity WHERE state = 'active' ORDER BY query_start;` y, si una lleva más de 5 minutos, `SELECT pg_terminate_backend(<pid>);`
4. ¿DNS? `nslookup turnogol.app` y revisar Cloudflare.
5. Sin causa clara: logs de Vercel de los últimos 30 minutos y Sentry; avisar a los complejos que se está investigando.

### Pagan pero la reserva no se confirma (SEV-2)
1. ¿El evento llegó? `SELECT mp_event_id, processed_at FROM processed_webhooks ORDER BY processed_at DESC LIMIT 10;`. Si está, se recibió y procesó (si la reserva sigue pendiente, buscar el error lógico en Sentry). Si no está, MP no lo mandó, la firma era inválida o el worker todavía no lo procesó.
2. Cola del worker: `SELECT name, state, count(*) FROM pgboss_v12.job WHERE name = 'process-mp-webhook' GROUP BY name, state;` (los `failed` traen el error en `output`).
3. Ver que el worker esté vivo (sección siguiente). MP reintenta solo durante unas 24 horas; también se puede reenviar el evento desde el panel de developers de MP.
4. Si MP está caído o hay que cortar el cobro: apagar la seña con `requires_deposit = false` del complejo y avisar que el cobro online está suspendido.
5. Si el problema son las credenciales (ver "Rotar secretos"): regenerar en el panel de MP y cargarlas en Vercel y Railway, con redeploy.
- Hay dos aplicaciones de MP (Suscripciones con el token master; Checkout Pro por complejo) y cada una firma con su propia clave: `webhook-auth.ts` valida contra `MP_WEBHOOK_SECRET` y `MP_WEBHOOK_SECRET_CHECKOUT`. Si el aviso llega con 401, revisar las dos variables en Vercel.
- Orden para repuntar a otra app de MP: primero el código que acepta las dos claves, después cargar `MP_WEBHOOK_SECRET_CHECKOUT` en Vercel y verificar entregas 200, y recién después repuntar `MP_CLIENT_ID` y `MP_CLIENT_SECRET` en Vercel y Railway. Al revés, los avisos se rechazan con 401 y quedan reservas colgadas con la plata cobrada.
- TurnoGol **no reembolsa por API**: la devolución la hace el complejo y el sistema solo la registra y la lista en `/caja/cuentas`.

### Worker caído (SEV-2)
Síntomas: reservas `pending_payment` que no vencen y dejan la cancha trabada, no salen mails, el bot de WhatsApp no contesta, no se generan los turnos de abonados, no se cobra el plan, el latido de `/api/status` se pone viejo. La web parece sana: **por eso hay que mirar el worker**.
1. Railway > servicio del worker: ¿Crashed o agotó los 10 reintentos? Mirar logs.
2. Jobs sin procesar: `SELECT name, state, count(*) FROM pgboss_v12.job WHERE state IN ('created','retry') GROUP BY name, state ORDER BY 3 DESC;`
3. Reservas colgadas: `SELECT count(*) FROM bookings WHERE status = 'pending_payment' AND created_at < NOW() - INTERVAL '6 minutes';`
4. Reiniciar el worker (Restart) o redeploy si el crash es por código o variables; verificar que `WORKER_DATABASE_URL` esté cargada. Al volver retoma los jobs guardados; las colgadas pasan a `expired` en el próximo barrido (cada 5 minutos). El job por reserva se descarta a la hora, así que si estuvo caído más de 1 h solo lo recoge el barrido.
5. Último recurso si no arranca y hay canchas trabadas: pasar a `expired` las `pending_payment` de más de 6 minutos, **después de revisar que no haya pagos aprobados sin conciliar** para esas reservas.
- Con variables incompletas el worker arranca igual (no valida el entorno) y falla después: revisar las variables.
- Es un punto único de falla (una réplica). Para alta disponibilidad, `numReplicas = 2`.

### No llegan mails (SEV-3)
Las reservas se crean igual; solo falla el aviso. Mirar Resend (estado, API key, dominio verificado con SPF y DKIM y DMARC) y la cola: `SELECT state, count(*) FROM pgboss_v12.job WHERE name = 'send-email' GROUP BY state;` (muchos `failed` = error en `output`; muchos `created` = el worker no corre). Si Resend se cae, los mails quedan en cola y salen cuando vuelve. Hoy **todos los mails al staff salen al instante**: el horario silencioso solo se cumple en RIVAL.

### Alguien no puede entrar (SEV-2/3)
- Magic link: vence a la hora (3600 s, `otp_expiry` de Supabase Auth) y se usa una sola vez. Si el link "no anda", casi siempre es que lo abrió dos veces o el cliente de mail lo escaneó antes (copiar y pegar la URL). Ver en Resend si el mail salió; si salió y no llegó, spam.
- Manual, último recurso: Supabase > Authentication > Users > "Send magic link".
- Si Supabase Auth falla: Supabase Dashboard > Settings > Restart services. Los admins ya logueados siguen operando.
- Verificar `NEXT_PUBLIC_SUPABASE_URL` y la anon key si cambió algo, y redeploy.
- `28P01` justo después de cambiar una contraseña de base: esperar ~10 minutos (el pooler sirve la credencial vieja).

### Un complejo aparece suspendido y dice que pagó (SEV-2)
1. `SELECT id, name, status, trial_ends_at FROM tenants WHERE slug = '<slug>';`
2. Pagos y suscripción: últimas filas de `tenant_subscriptions` y `payments` de ese `tenant_id`.
3. Buscar el pago en MercadoPago con el `mp_payment_id`. Si está aprobado en MP y no en la base, el webhook no se procesó: ver "Pagan pero la reserva no se confirma" y reconciliar. Si pagó de verdad, reactivar el estado con transacción y disculparse ("el error fue de nuestro lado"); si el cuelgue es por la prueba, ver la palanca "Un complejo quedó bloqueado por la prueba" (arriba).
4. Dejar registro en `audit_logs`.

### Doble reserva reportada (SEV-2)
1. `SELECT b.id, b.court_id, b.date, b.time_start, b.time_end, b.status FROM bookings b WHERE b.tenant_id = '<id>' AND b.date = '<fecha>' AND b.court_id = '<cancha>' AND b.status IN ('pending_payment','confirmed') ORDER BY b.time_start;`
2. Si los horarios no se pisan (21:00-22:00 y 22:00-23:00), no es doble reserva: aclararlo.
3. Si se pisan, es un incidente real: verificar que exista la restricción `no_overlapping_bookings` (`SELECT * FROM pg_constraint WHERE conname = 'no_overlapping_bookings';`). Si no existe, es un bug crítico: una migración no se aplicó.
4. Acordar con el admin cuál queda y cancelar la otra con estado `canceled_refunded` o `canceled_no_refund` según corresponda. Si hubo seña, la devolución la hace el complejo y se registra.
5. Agregar un test que cubra el caso. La garantía es la restricción de la base, probada en `tests/integration/bookings.test.ts` (*Integration & Isolation* del CI, que bloquea el merge).

### Posible fuga entre complejos (SEV-1, máxima urgencia)
1. **Contener en menos de 5 minutos**: si lo rompió un deploy, rollback; si no se identifica rápido, es mejor tener la app caída que filtrando.
2. Evaluar: qué datos, cuántos complejos, y si fue render (cache en el front) o RLS roto.
3. Verificar RLS como el rol de la app (no como superusuario), seteando `SET LOCAL app.current_tenant_id` y contando filas de `bookings` para dos complejos distintos. Si los conteos están mal, el RLS está roto: revisar `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';`, habilitar RLS y recrear policies faltantes con una migración, y correr `pnpm test:isolation`.
4. Notificar a los complejos afectados dentro de las 48 horas y seguir el protocolo de incidente de datos (`docs/legal/`); post-mortem completo y un test nuevo de aislamiento.

### RIVAL: denuncias y nombres que no cumplen las reglas (SEV-3)
Lo normal: las denuncias se resuelven en `/super-admin/rival`. Las de una persona (apodo, foto, nombre) mandan un mail interno y aparecen en "Para revisar" (desestimar, sacar apodo, foto o nombre, suspender). Las de un aviso aparecen ahí mismo (ocultar o desestimar), sin mail. Las de un partido, o de un jugador denunciado desde el partido, tampoco mandan mail: van en "Denuncias", con "Ocultar partido" y "Quitar foto de …". Por eso hay que mirar el panel aunque no haya llegado nada.

A mano, si llega por privacidad@turnogol.app. Con el `id` del Fijo, `SELECT rival_name_reset('fijo', '<id>');` con un rol que tenga el permiso (`turnogol_worker` o el SQL editor) lo devuelve al nombre automático (día y hora). Para encontrarlo: `SELECT id, name, tenant_id FROM rival_fijos WHERE name_is_custom AND name ILIKE '%<texto>%';`. Es un cambio en producción: confirmar el `id` antes.

Un nombre de club (Mi Club, migr. 139): `SELECT rival_name_reset('club', '<id>');` lo cambia a "Club" más 6 símbolos del id, con siglas "CL", y el capitán lo puede volver a cambiar en el acto. Para encontrarlo: `SELECT id, name, archived_at FROM rival_clubs WHERE name ILIKE '%<texto>%';`.

## Restaurar un backup
- Supabase Dashboard > Settings > Backups (backup diario). **No se restaura sobre producción.** Se usa "Restore to new project" a un proyecto temporal, se verifica ahí, y los datos necesarios se importan de forma selectiva con `pg_dump` / `pg_restore`.
- Medido el 2026-08-24: la base (35 MB) volvió en menos de 5 minutos. Repuntar Vercel y Railway al proyecto restaurado no está cronometrado.
- Se puede perder hasta 24 horas de datos. Se prueba una vez por trimestre.
- Antes de un cambio destructivo en producción, tener un respaldo reciente verificado.

## Rotar secretos
- **`ENCRYPTION_KEY`** (cifra los tokens de MP de cada complejo, 64 hex): generar una nueva con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Los tokens cifrados con la clave vieja quedan ilegibles, así que hay que anular `mp_access_token`, `mp_refresh_token` y `mp_connected_at` de los complejos conectados, cargar la clave en Vercel y Railway, redeploy y pedir a cada complejo que reconecte MercadoPago desde Configuración. `pnpm launch:check` valida el formato. Mirar Sentry: los errores 401 del gateway de MP deben volver a lo normal en menos de 24 h. Nunca loguear ni devolver esos tokens.
- **Claves de Supabase** (anon y service role): Project Settings > API > rotar, actualizar en Vercel y Railway y redeploy. Invalida todas las sesiones: avisar antes. El secreto que firma los JWT lo gestiona Supabase, no TurnoGol.
- **Contraseñas de rol de base** (`turnogol_app`, `turnogol_worker`): ver `docs/tecnico/deploy-y-operacion.md`.

## Alta del primer super-admin
`pnpm seed:system-admin <email> [nombre] [apellido]` (scripts/seed-system-admin.ts, idempotente): crea el usuario de Auth si no existe (y reemplaza uno que no tenga ningún rol, con lo que pierde la contraseña que tuviera), inserta la fila en `system_admins` con el pool del worker (necesita `WORKER_DATABASE_URL` en producción) y marca el JWT con `is_system_admin`. **Paso manual obligatorio**: agregar el email a `SYSTEM_ADMIN_EMAILS` (sin eso nadie pasa el guard). El guard hace triple check: claim del JWT, fila activa y allowlist. MFA/TOTP todavía no se exige.

## Comunicación durante un incidente
- El dueño cumple todos los roles (comanda, comunica, arregla). No hay Slack ni status page pública: se coordina por un grupo de mail "TurnoGol Emergencias" y se avisa a los complejos por mail directo.
- SEV-1: primer contacto en menos de 15 minutos y novedades cada 30. SEV-2: en menos de 30 minutos y novedades cada hora.
- Ser honesto, sin jerga ("el cobro online no está disponible" y no "timeout del webhook"), sin culpar a terceros por nombre, sin prometer plazos que no se puedan cumplir, y **siempre** un mensaje de cierre con causa, duración y qué se hace para que no vuelva.
- Mensaje durante el incidente: qué falla, qué sí funciona, cuándo es la próxima novedad. Si falla el cobro online: "El cobro online está suspendido; podés seguir reservando y cobrar en efectivo o transferencia. Los pagos pendientes se procesarán cuando vuelva."
- Soporte visible para el complejo: `turnogol@gmail.com` y el WhatsApp de contacto de TurnoGol (src/lib/contact.ts).

## Checklists
**Después de cada deploy**: `/api/status` en 200; Sentry sin errores nuevos en los primeros 5 minutos; probar a mano lo que cambió; si tocó la base, migraciones aplicadas (workflow en verde y `supabase_migrations.schema_migrations` al día); si tocó auth, probar un login; mirar Sentry 15 a 30 minutos.

**Antes de un lanzamiento grande**: `pnpm launch:check` con las variables de producción (28 pasos; no cubre el drill de restore ni el espejo de migraciones, eso se mira a mano). Manual: dominio con HTTPS; Supabase Pro; Vercel con `main` como producción; variables cargadas; Upstash real; app de MP en Producción (no sandbox); webhook `https://<dominio>/api/webhooks/mercadopago` con las dos claves de firma; redirect OAuth `/api/mp/callback`, probando conectar y desconectar con un complejo piloto; Resend con dominio verificado y un magic link recibido; Sentry con DSN real; monitor de uptime apuntando a `/api/status`; clave de `service role` no expuesta; RLS en todas las tablas aisladas; política y términos publicados.

**Primeras 48 horas tras un lanzamiento**: revisar cada 15 min de 0 a 2 h, cada 60 min de 2 a 6 h, cada 3 h de 6 a 24 h y 3 veces por día de 24 a 48 h, registrando cada chequeo. Mirar el primer pago real de MP de punta a punta, los mails y los jobs de madrugada. **GO** para ampliar si no hubo fuga entre complejos, doble reserva, pago aprobado sin reconciliar, reserva trabada ni error crítico sin investigar. **NO-GO** (y el protocolo no se cierra aunque pasen las horas) ante fuga cross-tenant, pago aprobado que no confirma, base no restaurable o imposibilidad de apagar pagos o reservas rápido. Recién después se suman campañas o complejos sin supervisión manual.

**Mensual**: costos de infraestructura, alertas recurrentes, dependencias (`pnpm outdated`), plan de Supabase, API key de Resend, y que exista un backup reciente. **Trimestral**: prueba de restore a un proyecto de prueba.

## Lo que ya no es así
- Respaldos con PITR de 7 días: nunca existieron; el respaldo es diario.
- Reembolso automático por API al cancelar (y la reversión de la cancelación si MP fallaba): TurnoGol no reembolsa por API.
- Push web y sus avisos: eliminados el 2026-12-01.
- Alertas de Sentry a Slack: no hay Slack.
- Staging y previews como entorno de prueba: no existen hoy.
- El "stress test de dos terminales" a mano como paso obligatorio: en el CI la doble reserva la cubren los tests de integración, y `pnpm stress:bookings` corre como un paso de `pnpm launch:check`.
- El protocolo de 60 minutos las primeras 6 horas con uno o dos complejos piloto (propuesta del 2026-07-07): lo reemplaza la cadencia de arriba.
- Cuentas `soporte@`, `equipo@` y `legal@` como canales: no están confirmadas.

## No decidido
- Cuándo contratar PITR (ver `docs/tecnico/deploy-y-operacion.md`).
- Horario silencioso de los mails al staff **según el aviso** (decidido el 2026-12-13, **no construido**): lo que es plata (pago tardío, MP desconectado) debe salir al instante y lo que puede esperar (reserva nueva) a las 08:00. Hoy todos salen al instante.
- Un botón de pánico global: el dueño aceptó operar sin él; se reabre solo con decisión escrita.
