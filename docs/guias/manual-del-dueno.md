---
tema: Manual del dueño (qué tenés que hacer vos)
verificado: 2026-12-26
codigo:
  - .github/workflows/ci.yml
  - .github/workflows/db-migrate.yml
  - railway.toml
  - vercel.json
  - scripts/launch-check.ts
  - src/shared/kill-switch.ts
  - src/modules/super-admin/ops-alerts.service.ts
---
# Manual del dueño

> Guía en criollo de lo que tenés que hacer vos para que TurnoGol ande. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR. El detalle técnico está en `docs/tecnico/deploy-y-operacion.md` y los pasos de emergencia en `docs/guias/runbook.md`.

## Las piezas, en castellano
TurnoGol no es "una web": son varias cosas separadas que se hablan.
- **Vercel**: la web (`turnogol.app`). Se prende para atender cada pedido y se apaga; no puede hacer tareas de fondo.
- **Supabase**: la base de datos. Guarda todo (complejos, canchas, reservas, pagos, caja, jugadores) y maneja el login y el tiempo real de la grilla. **Si Supabase muere, TurnoGol muere.**
- **Railway**: el empleado que nunca duerme. Corre las tareas de fondo: confirmar la reserva cuando llega el aviso de pago de MercadoPago, liberar reservas sin pagar, refrescar el permiso de cobro de cada complejo, mandar mails, contestar el bot de WhatsApp, generar los turnos de los abonados, reintentar los cobros del plan. Es la pieza más crítica y la menos visible: si se cae, la web sigue andando y parece todo bien, pero por atrás no se confirma ni un pago.
- **De apoyo**: MercadoPago (cobra las señas y el plan), Resend (mails; si cae, se encolan y salen solos), Cloudflare R2 (fotos), Upstash (el portero que frena intentos de adivinar contraseñas), Sentry (la alarma de errores) y, para el bot, Kapso (la conexión con WhatsApp) y OpenAI (la inteligencia artificial que contesta).

## Qué se paga
Valores de referencia, de planes de terceros que cambian: confirmalos en cada proveedor.
- Supabase Pro ~US$25/mes (backups diarios, no se pausa).
- Vercel Pro ~US$20/mes (uso comercial).
- Railway ~US$5 a 10/mes más uso.
- Resend, Upstash, R2 y Sentry andan en plan gratis hoy.
- MercadoPago no cobra abono, cobra comisión por transacción.
- El bot de WhatsApp tiene su propio gasto (Kapso y OpenAI), aparte de este total.
- Total del orden de US$50 a 85/mes con pocos complejos.

## Lo que hay que saber de los respaldos
- **No hay PITR.** Hay un backup diario: si pasa un desastre, se pueden perder hasta 24 horas de datos (por ejemplo, las reservas de un día).
- Una vez por trimestre se prueba restaurar un backup a un proyecto de prueba: un backup que nunca restauraste no es un backup. La última prueba (2026-08-24) anduvo: la base volvió en menos de 5 minutos.
- Cuándo contratar PITR está **sin decidir** (ver al final).

## Tu rutina
- **Todos los días (2 minutos)**: abrí `turnogol.app` y mirá que cargue; mirá Sentry por errores nuevos y tu mail: a los super-admins les llegan avisos de plata, del bot y de RIVAL.
- **Una vez por semana (10 minutos)**: Railway, ¿el worker sigue "Active"? Si dice "Crashed", reiniciá (ver runbook). Supabase, ¿la base crece razonable? Super-admin > RIVAL, ¿hay denuncias sin revisar? Los descuadres de plata que detecta el sistema aparecen en Sentry y en la pestaña "Historial" de cada complejo.
- **Una vez por mes (30 minutos)**: facturas de los servicios; que exista un backup reciente en Supabase; dependencias (`pnpm outdated`); plan de Supabase y API key de Resend.
- **Una vez por trimestre**: restaurar un backup de prueba.

Si algo se rompe, andá al runbook. Regla corta: **¿está caído o filtrando datos o plata? Actuá ya. ¿Puede esperar? Anotalo.**

## Cómo se publica un cambio
```
se escribe el código -> PR -> corren seis pruebas -> se mergea -> se publica solo (web, worker y base)
```
- Para mergear tienen que pasar seis pruebas obligatorias (*Lint & Types*, *Unit Tests*, *Integration & Isolation*, *Stories*, *E2E Tests* y *Regresión visual*). No hace falta que nadie apruebe.
- **Es el único freno**: después del merge la publicación no espera nada.
- **Nunca saltearlo con `--admin` ni mergear con una prueba roja sin tu OK explícito.** Aunque el rol admin de GitHub podría hacerlo desde el PR, la regla es que no se hace.
- Los cambios en la estructura de la base (migraciones) se aplican solos a producción al mergear. Por eso hay que ser cuidadoso (ver `docs/guias/migraciones.md`).
- Hay complejos reales usando la app: **antes de todo lo que llegue a producción, se te avisa qué efecto tiene sobre ellos y se espera tu OK.**
- Si la regresión visual se pone roja porque una pantalla cambió a propósito, se regeneran las fotos sobre la rama y se miran.

## Antes de un lanzamiento importante
Correr `pnpm launch:check` con las variables de producción: 28 verificaciones (variables, permisos de base, SSL, credenciales de MercadoPago, tests, build). Ojo que **no** revisa si la prueba de restore está al día ni que las migraciones estén en los dos árboles; eso se mira a mano.

## Reglas de oro
- **Nunca toques la base a mano** (ni desde el dashboard de Supabase ni con SQL suelto). Todo cambio de datos pasa por la app o por una migración.
- **Nunca pegues una contraseña ni una cadena de conexión en un chat.**
- Si cambiás una contraseña de la base y ves `28P01` (autenticación fallida), no busques otro error: esperá unos 10 minutos y reintentá.
- Repo público: nada de nombres de clientes, precios especiales ni números de un cliente en commits o PRs.

## Estado que conviene recordar
- La web y el worker de Railway entran a la base con roles que **no saltean** el aislamiento entre complejos (`turnogol_app` la web; `turnogol_worker` solo para los barridos que miran todos los complejos). Se verifica con `pnpm launch:check`.
- No hay botón de pánico global. Se puede apagar un complejo (interruptor `suspended`), apagar las reservas online o la seña de un complejo, o hacer rollback. Ver las palancas en el runbook.
- No hay staging ni previews: se prueba en tu máquina y el PR con sus pruebas es la red de seguridad.
- Las dos apps de MercadoPago (Suscripciones y Checkout Pro) firman cada una con su clave: mirar `docs/tecnico/integraciones.md`.
- TurnoGol no reembolsa por API: la devolución la hace el complejo y el sistema la registra.
- Cuentas y casillas: `hola@turnogol.app` (comercial), `privacidad@turnogol.app`, y soporte en `turnogol@gmail.com` y el WhatsApp de TurnoGol. Si se publica una dirección nueva, hay que crearle antes su regla en Cloudflare.

## ¿Esto escala?
Vercel + Supabase + Railway aguantan cientos de complejos sin tocar nada. El día que no alcance, no se reescribe nada: se mete la web en un contenedor y se corre al lado del worker. No hay que sobreconstruir hoy.

## Lo que ya no es así
- "Pagar PITR a los 5 complejos" y "Pro toma backups point-in-time": no hay PITR contratado.
- "Si MercadoPago falla al reembolsar, la cancelación se revierte": TurnoGol ya no reembolsa por API.
- "En una urgencia podés saltearlo desde el PR": hoy la regla es no saltearlo sin tu OK.
- "La base está vacía, no hay nada que restaurar": hay complejos reales en producción.
- "29 verificaciones" de `launch:check`: son 28.
- Avisos push a los complejos: el push web se eliminó el 2026-12-01; los avisos van por mail y por WhatsApp desde el número de TurnoGol.

## No decidido
- **Cuándo contratar PITR**: hay decisiones tuyas que chocan (con el primer cliente que cobre de verdad, a los 5 complejos o a los 10 clientes activos, ~US$25/mes). Hoy no está contratado.
- **Cuándo crear un staging propio**: lo difiriste hasta tener unos 10 clientes activos (~US$10/mes).
- **Prueba completa de pagos en el sandbox de MercadoPago** (cobro diferido, recurrente, mora, cambio de monto, seña): la difiriste hasta que el primer complejo vaya a pagar el plan (~1 jornada).
- **Horario silencioso de los mails al staff, según el aviso** (decidido el 2026-12-13, **no construido**): los avisos de plata saldrían al instante y los que pueden esperar a las 08:00. Hoy todos salen al instante.
- **Limpiar las variables de producción del entorno Preview de Vercel**: paso manual pendiente.
