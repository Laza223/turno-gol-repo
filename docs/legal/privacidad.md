---
tema: Privacidad y legal (Ley 25.326, ARCO, retención, consentimiento)
verificado: 2026-12-23
codigo:
  - src/app/(public)/privacidad/page.tsx
  - src/app/(public)/terminos/page.tsx
  - src/shared/terms.ts
  - src/modules/players/player.service.ts
  - src/modules/players/player.anonymization.ts
  - src/app/api/player/data-export/route.ts
  - src/app/(player)/eliminar-cuenta/actions.ts
  - src/app/(auth)/aceptar-terminos/AceptarTerminosForm.tsx
  - src/shared/jobs/workers/data-retention-cleanup.worker.ts
  - src/shared/ban-reasons.ts
  - src/shared/cancel-reasons.ts
  - src/modules/relationships/player-tags.ts
  - src/modules/rival/rival-terms.ts
  - src/modules/geo/geo.service.ts
---
# Privacidad y legal

> Fuente de verdad sobre privacidad y legal. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
TurnoGol guarda datos personales de jugadores, dueños y staff, y se rige por la Ley 25.326 de Protección de Datos Personales (la autoridad de control es la AAIP). Este doc junta qué datos se guardan, cuánto tiempo, cómo se aceptan los términos, cómo el jugador ejerce sus derechos (acceso, rectificación, supresión) y qué quedó pendiente. Lo que se promete al público está en `/privacidad` y `/terminos`.

## Cómo funciona hoy

### Consentimiento y +18
- Es "clickwrap" sin casilla. En el checkout debajo de los botones dice que al continuar declarás que sos mayor de 18 y aceptás los Términos; tocar Continuar es la declaración (src/app/(public)/[slug]/reservar/components/LoginGate.tsx). En `/aceptar-terminos` hay un solo botón "Acepto" con el mismo texto y link a `/terminos` (src/app/(auth)/aceptar-terminos/AceptarTerminosForm.tsx). El servidor sigue exigiendo que se acepten los términos (src/shared/terms.ts).
- El registro de aceptación es `players.agreed_to_terms_at` + `players.terms_version` + una fila en `audit_logs` (action `player.terms_accepted`, `tenant_id` NULL, versión en metadata), escrita en `acceptPlayerTerms` sin pisar un consentimiento previo (src/modules/players/player.service.ts, src/shared/db/schema/players.ts). **No existe la tabla `consent_records`.**
- `agreed_to_terms_at` puede ser NULL en jugadores que un admin creó en una reserva manual. Las cuentas que aceptaron antes del 2026-12-13 no tienen fila en `audit_logs`: su prueba es `agreed_to_terms_at` (no se rellenó hacia atrás).
- El +18 se funda en la capacidad del Código Civil y Comercial (Ley 26.579) y en el consentimiento de la Ley 25.326, no en la Ley 26.061. Es criterio legal, no se comprueba en código. La relación jugador-complejo se crea en la primera reserva y guarda `data_consent_at` (src/shared/db/schema/player-tenant-relationships.ts).
- Una cuenta de complejo o de super admin no puede ser también jugador con el mismo mail: el mensaje ofrece entrar con otra cuenta; dueños y encargados que juegan usan otra (src/app/(auth)/verify/VerifyView.tsx).
- `CURRENT_TERMS_VERSION` es `v1` (o la variable `TERMS_VERSION`). No hay modal de re-aceptación cuando cambia: el propio código dice que es futuro (src/shared/terms.ts).

### Datos que se limitan a propósito
- **Nunca texto libre sobre personas.** Etiquetas de cliente: enum cerrado de 5 (`gets_credit`, `no_credit` excluyente con `gets_credit`, `group_organizer`, `agreed_price`, `difficult`; src/modules/relationships/player-tags.ts). Una sexta es aditiva (ALTER TYPE + lista + label); el texto libre se reabre solo con el dueño.
- Motivo de bloqueo manual: lista cerrada (src/shared/ban-reasons.ts). Motivo de cancelación de reserva: lista cerrada de 8 valores con `canceled_reason_code` (src/shared/cancel-reasons.ts); la columna de texto `canceled_reason` sigue en la tabla por compatibilidad.
- Al cargar un turno se sacaron "Dar por jugado" y "Nota" (`bookings.notes_internal`: la columna sigue y se elimina en un segundo release; decisión 2026-12-01).
- Siguen existiendo campos de texto libre fuera de ese alcance: motivo de anular un fiado, "¿A nombre de quién?", descripción de movimiento de caja, motivo "Otro" al bloquear una cancha, notas de stock, notas de equipo en torneos, `notesPlayer` y `note` de cobro. Entonces la regla es "no se agrega texto libre nuevo sobre personas", no "no hay ninguno".
- Excepciones de RIVAL (Fase 1): apodo de la carta y nombre de un invitado (1 a 18 caracteres), propios del jugador o de quien anota; más el nombre de club (3 a 24 caracteres, único, con el filtro de `name-filter.ts`; lo ve el plantel y quien tenga el link para fichar y una cuenta, nunca sin sesión; se saca a pedido con `rival_name_reset('club', …)`, migr. 139). En la tarjeta un invitado sin cuenta sale como "Invitado"; el nombre de un Fijo se deriva (ej. "Martes 21hs · Complejo") salvo que un admin del grupo le ponga uno (3 a 24 caracteres, filtrado; lo ve quien tenga el link y una cuenta; se saca a pedido con `rival_name_reset`). Si un nombre de invitado salió en una imagen que el grupo ya compartió, TurnoGol no puede borrarla de afuera.
- No hay score de confiabilidad del jugador entre complejos (sería un "veraz deportivo", riesgo con la Ley 25.326): alcanza el dato por complejo.

### RIVAL Fase 1: datos y privacidad
- Se guarda 12 meses después del partido: que el jugador va (jugador o arquero, titular o banco), marcador, goles y Figura. De un Fijo, el día y la hora los ve quien tenga el link; la tabla (puntos, partidos, victorias, racha y goles de los últimos 12 meses) y el plantel, solo sus miembros; los miembros ven los resultados anteriores y cada resultado lo ve también quien tenga el link de esa fecha y una cuenta; y en la tabla aparece solo quien aceptó la versión vigente de las reglas. Cualquiera puede salir del grupo. Los Fijos se borran 12 meses después del último partido (o antes si no quedan miembros activos ni partidos). Lo hace `purgeOldMatchdayData`. El nombre de invitado se anula a los 30 días del partido (src/shared/jobs/workers/data-retention-cleanup.worker.ts).
- El apodo y la fecha de aceptación de las reglas se guardan mientras exista la cuenta; los ve cualquiera con el link del partido y una cuenta de TurnoGol. La foto de perfil, si la subió, se guarda hasta que la saque o borre su cuenta y la ve igual quien tenga el link y una cuenta. Versión de reglas guardada al aceptar: `rival-fase1-2026-12-25` (src/modules/rival/rival-terms.ts; `docs/producto/rival.md`).
- Partido de club (migr. 140): el apodo y el número de quien se anota los ve quien tenga el link del partido y una cuenta; el marcador, los goles y la Figura los cargan los capitanes y el resultado es oficial cuando lo confirman los dos clubes. Recién ahí los ve quien tenga el link y una cuenta; antes, solo los capitanes y subcapitanes de los dos clubes, y con "Sin acuerdo", nadie. Se borra con el partido a los 12 meses o cuando el complejo deja TurnoGol; un club archivado no se borra mientras le quede un partido. La descarga de datos suma los partidos de club de la persona (los dos clubes, el marcador, sus goles y si fue Figura). Al borrar la cuenta sale de los partidos de club que no empezaron, y el que armó pasa al capitán vigente.
- Avisos "Se busca" (migr. 142): se guarda qué falta, el WhatsApp de quien publica (con su consentimiento), las postulaciones (puesto o club) y las denuncias (motivo cerrado). El aviso no muestra nombres. Quien publicó ve apodo, foto y puesto, o apodo y club, de quien se postula; el WhatsApp lo ve solo quien fue aceptado, hasta la hora del partido; se borra en la limpieza semanal siguiente (`purgeOldSearchData`). Las postulaciones se borran a los 30 días del partido y el aviso cae con el partido. Salen en la descarga de datos; la baja de cuenta cierra sus avisos y borra sus postulaciones.
- Marcos y logros de Tu Carta (migr. 147): qué ganó y cuándo (`rival_card_awards`), cuántos partidos ya borrados sumaba (`past_played`), la cara dibujada y los logros que lleva en la Carta. Los lee solo su dueño, se guardan hasta la baja de la cuenta (caen con la carta) y salen en la descarga de datos. Se anotan solo a quien aceptó las reglas del 2026-12-25 o posteriores. Al borrar un partido a los 12 meses queda la cuenta, no con quién, dónde ni cuándo jugó.
- Tu Carta (migr. 144): partidos, ganados, goles, Figura y semanas seguidas de los últimos 12 meses. No se guardan: se calculan al leer, y los lee solo su dueño (`rival_card_me()` toma el jugador de la sesión). El puesto elegido se guarda mientras exista la cuenta. La imagen para compartir la genera su dueño, sale con su foto si tiene una y la puede apagar; las tarjetas de resultados siguen sin fotos. Quien maneja un aviso ve cuántos partidos jugó quien se postula, solo si esa persona aceptó las reglas del 2026-12-22 o posteriores. Los números salen en la descarga de datos.
- Bloqueos y denuncias (migr. 145): se guarda quién bloqueó a quién y, de cada denuncia, quién la hizo, a quién o a qué nombre, el motivo cerrado y la medida. Sin texto libre y sin efecto automático: la resuelve una persona de TurnoGol. A quien se denuncia o se bloquea no se le dice quién fue. El bloqueo se guarda hasta que se desbloquee; la denuncia desestimada 30 días y el resto 12 meses (`purgeOldPersonReports`, semanal). La baja de cuenta borra los bloqueos en los dos sentidos y las denuncias recibidas, y deja sin autor las hechas. La descarga de datos trae cuántas personas bloqueó y desde cuándo (sin nombres), las denuncias que hizo y, de las recibidas, solo la medida y cuándo.
- Suspensiones y turnos soltados (migr. 146): de una suspensión se guarda el motivo cerrado, desde cuándo y hasta cuándo; la ven su dueño y TurnoGol y se borra 12 meses después de terminar. De un turno soltado, qué reserva y qué cuentas lo tenían, 90 días, para que no lo vuelvan a tomar (`purgeOldRivalModeration`, semanal). La baja de cuenta borra las dos cosas y la descarga de datos las trae. Los avisos "Se busca" se ven también sin cuenta, sin ningún dato de personas.
- "Pedí tu cancha" guarda el complejo, la localidad, el Instagram del complejo, la frecuencia y quién lo pidió (`rival_venue_requests`, sin permisos para la app). Ningún contacto de una persona; el aviso interno a TurnoGol va sin datos del jugador. Se borra a los 12 meses (`purgeOldVenueRequests`), al borrar la cuenta queda sin dueño y sale en la descarga de datos.
- Si un admin saca a alguien de un Fijo, sale también de las fechas del grupo que no empezaron (decisión 2026-12-19).
- Si el jugador borra su cuenta sale de todos los partidos y Fijos y se borra su apodo (si era titular, sube el primero del banco). Si un complejo deja TurnoGol, se borran los partidos y Fijos de RIVAL de ese complejo (src/modules/players/player.anonymization.ts). La promoción del banco depende de una función de la base (migraciones 099/130) que no se reverificó línea por línea.
- El panel del complejo NO ve el plantel de RIVAL Fase 1 (las tablas no dan permisos a `turnogol_app`, migración 130; se leen solo por funciones con sesión de jugador). Desde la migración 145 el super admin revisa lo denunciado en `/super-admin/rival` y puede sacar un apodo, una foto o un nombre y ocultar un aviso, y desde la 146 soltar un turno mal tomado (ve el nombre anotado y el de la cuenta que lo tomó) y suspender en RIVAL, con fila en `audit_logs`; cancelar un partido de Fase 1 sigue haciéndose a mano en la base.
- Principios (visión de RIVAL): consentimiento por cada finalidad nueva; perfil público solo si el jugador lo elige; acceso, rectificación, supresión y exportación; solo mayores de 18; Fase 1 sin rankings individuales públicos ni perfiles abiertos (métricas y Tabla del grupo privadas para miembros activos); nunca apuestas ni "partido por plata"; un concurso con premio o prode requiere asesoría por Lealtad Comercial; los 12 meses de retención valen para lo ya guardado y la "carrera" del jugador necesita una política nueva (`docs/producto/rival.md`).

### Derechos del jugador (ARCO)
- **Acceso / exportación**: autoservicio desde `/configuracion`. `GET /api/player/data-export` devuelve un JSON con perfil, consentimientos, reservas de 12 meses, pagos de 5 años, relaciones por complejo, bans y datos de RIVAL (perfil, Fijos, partidos creados, entradas) los pedidos de cancha y los avisos, postulaciones y denuncias de "Se busca", los números, marcos y logros de Tu Carta, los bloqueos (cantidad) y las denuncias a personas y nombres. Se registra con `captureMessage('arco.data_exported')` en Sentry y no en `audit_logs`, porque esa tabla exige `tenant_id` (src/app/api/player/data-export/route.ts).
- **Eliminación de cuenta**: la hace `anonymizePlayer` desde `/eliminar-cuenta` (confirmación escribiendo el email), no el worker (src/modules/players/player.anonymization.ts, src/app/(player)/eliminar-cuenta/actions.ts). Deja email `anon-<id>@anon.local`, nombres `[eliminado]`, teléfono y avatar NULL, status `anonymized`, `ban_reason` y `ban_until` NULL; borra relaciones y bans de todos los complejos; desvincula `player_id` de reservas y pagos (se conservan por contabilidad); anula comentarios de reseñas y datos de RIVAL; registra `player.anonymized` en `audit_logs`. `notes_player` no se toca.
- **Ver, corregir o borrar** datos (incluidos los de RIVAL, o si lo anotaron como invitado y no quiere figurar): escribir a `privacidad@turnogol.app`; si no le responden bien, puede reclamar ante la AAIP (src/app/(public)/privacidad/page.tsx, src/app/(player)/rival/reglas/RivalRules.tsx). La casilla rebotaba hasta el 2026-10-31; hoy reenvía a un Gmail del dueño.
- **Plazos vigentes** (revisión legal 2026-12-12): acceso 10 días corridos (art. 14 de la Ley), gratuito una vez cada 6 meses; rectificación y supresión 5 días hábiles (art. 16). La Disposición 11/2006 de la DNPDP está derogada por la Res. AAIP 47/2018 (dato legal externo, de esa revisión).

### Retención
Política publicada en `/privacidad` (punto 5): cuenta del jugador mientras esté activa (si la elimina, se anonimiza), historial de reservas mientras la cuenta esté activa, datos financieros 5 años, audit logs 24 meses, conversaciones con el asistente de WhatsApp 30 días, datos de complejos churned 90 días, consentimientos sin vencimiento. Corregida el 2026-12-23 (decisión del 2026-12-17) para que diga lo que hace el código.

Purgas automáticas reales (worker `data-retention-cleanup`, semanal, domingos 10:00 UTC; src/shared/jobs/workers/data-retention-cleanup.worker.ts):
- `audit_logs`: 24 meses. `notifications`: 6 meses. `analytics_events`: 12 meses. `ops_alerts`: 90 días.
- `whatsapp_messages` y `whatsapp_chats`: 30 días.
- RIVAL: partidos (también los de club y su resultado oficial) 12 meses, nombres de invitado 30 días, intentos de búsqueda 30 días, pedidos de cancha 12 meses, denuncias desestimadas 30 días y el resto 12 meses, suspensiones 12 meses después de terminar, turnos soltados 90 días, postulaciones a avisos 30 días y WhatsApp de un aviso: deja de verse a la hora del partido y se borra en la limpieza semanal.
- Wipe de complejos `churned` o `blocked` cuando vence `scheduled_deletion_at`.

Cómo funciona el wipe:
- Es la obligación legal de la Ley 25.326. Usa el pool de servicio (`getWorkerDb`, BYPASSRLS) por decisión del dueño del 2026-07-09; cada DELETE conserva su `WHERE tenant_id`.
- Ya no usa `session_replication_role='replica'` (es SUSET y falla con `turnogol_worker` en producción); usa `SET CONSTRAINTS fk_bookings_payment DEFERRED` (migración 058). El resto de las FK sigue activo: una tabla nueva olvidada en la lista del wipe hace fallar la transacción (job rojo) en vez de dejar huérfanos. Un wipe ejecuta ~20 DELETE.
- Las purgas globales son best-effort con su propio try/catch. Si falla el wipe de un tenant, se loguea con `tenantId` y stage `tenant-wipe-transaction`, se acumulan las fallas y se lanza error al final (job failed visible). Sin reintento automático (`retryLimit: 0`): el reintento es la corrida semanal siguiente.

### Subprocesadores y datos que se envían
Declarados en `/privacidad`: Supabase (base y auth), Resend, Sentry, Vercel (logs 30 días y Web Analytics), Upstash, OpenAI (IA del asistente de WhatsApp), Kapso (conexión WhatsApp), Groq (audios a texto), Georef y OpenStreetMap/Photon (ubicación), y OpenFreeMap (Hyperknot Software, Hungría; dibuja el mapa, con los tiles de OpenStreetMap de respaldo: el navegador les pide las imágenes, así que reciben la IP y la zona que se mira; según su política, OpenFreeMap no guarda IP en los registros de acceso y los borra a los 7 días). MercadoPago procesa pagos. Ninguno compra datos. La transferencia internacional (art. 12) se cubre con cláusulas contractuales estándar de cada proveedor (depende de cada proveedor).
- La base de producción está en sa-east-1 (São Paulo) y la página lo dice desde el 2026-12-23 (antes decía "Estados Unidos / Unión Europea"). Supabase ya no figura con storage: las fotos se guardan en Cloudflare R2.
- El bot de WhatsApp de cada complejo usa OpenAI (modelo `gpt-6.2-sol`), no Anthropic (src/modules/whatsapp-bot/whatsapp-bot.agent.ts). La reserva por WhatsApp es sin cuenta (`guest_name` / `guest_phone`) y el ban por complejo se cruza por teléfono (`phone_hint8`) contra `tenant_player_bans` (src/modules/bans/ban.service.ts).
- "Usar mi ubicación actual" manda las coordenadas redondeadas a ~100 m, desde el servidor y sin IP ni datos de cuenta, a Georef y a OpenStreetMap/Photon como respaldo (instancia pública sin SLA: si cae, carga manual). Nunca se guardan en la base ni se loguean; en el dispositivo queda la zona redondeada a ~1 km. TurnoGol no recolecta tarjeta, CVV, biométricos, salud ni GPS continuo (src/modules/geo/geo.service.ts, src/lib/zona-storage.ts).
- Cookies: solo funcionales de sesión (Supabase Auth: access de 1 h y refresh con rotación; code-verifier de PKCE). Sin Google Analytics, Facebook Pixel ni tracking, por eso no hay banner de cookies. Las visitas se miden con Vercel Web Analytics. "Adiviná el jugador del día" guarda el avance solo en el navegador (`localStorage`) y el servidor no lo recibe (`docs/producto/jugador-del-dia.md`). El plazo exacto del refresh y los nombres de cookie no se reverificaron.
- La plata de la seña nunca pasa por TurnoGol: va directo del cliente al MercadoPago del complejo (Checkout Pro por OAuth de cada complejo).

### Datos del complejo
- Son suyos y se exportan en CSV cuando quiera: reservas, turnos fijos y clientes desde Ajustes, "Tus datos" (src/app/(admin)/settings/datos/actions.ts). La caja sigue mes a mes en Métricas; cantina y torneos no se exportan. Un complejo bloqueado no exporta (regla de la spec del 2026-10-22, no reverificada).
- El portal público de torneos (detrás del flag `tournaments`, apagado) publica nombre del torneo, fechas, formato, nombres de equipo, fixture con cancha y horario, marcadores, tabla y goleadores (nombre + camiseta). No publica DNI, teléfono, nombre del contacto, `player_id`, notas internas ni el plantel completo (src/modules/tournaments/tournament-public.service.ts).
- Responsabilidad según la spec de privacidad (criterio propio, no verificable en código): TurnoGol es responsable de dueños, staff y jugadores registrados, y encargado de los datos de jugadores que reservan en un complejo (el complejo es responsable primario). Protocolo de incidente de la spec: detección <1 h, contención <4 h, evaluación <24 h, notificación <48 h a la AAIP (si afecta a muchos titulares) y a los titulares por email; la Ley 25.326 no fija un plazo formal.

### Marketing
No hay infraestructura de consentimiento de marketing ni emails de marketing en el código (no existen `consent.marketing_granted/revoked` ni checkbox de marketing). Lo que hay es el opt-in de alertas de RIVAL (src/app/(player)/rival/alert-opt-in-state.ts). Los mails transaccionales y de servicio no admiten opt-out. "Baja en 24 h" y "nunca listas de terceros" son política, no código.

### Facturación y fiscal
- Facturación electrónica AFIP/ARCA fuera de scope de v1 (ADR-011): TurnoGol da control interno de cuánto entró y salió y un audit trail; emitir comprobantes es responsabilidad del dueño del complejo con su contador, y el onboarding avisa que las señas van directo a su MercadoPago. Se revisaría solo si más del 20% pide facturación integrada, si cambia la regulación o si una alianza (Xubio/Tango) la hace viable en menos de 3 semanas.
- Régimen fiscal propio (decisión 2026-09-02): se resuelve con un contador antes del primer cobro; hasta entonces no se toca IVA ni facturación en el código y no se afirma "+IVA" ni "precio final" en ningún texto. No consta si ya se habló con el contador.
- Referidos (`/terminos` punto 7): los meses bonificados no tienen valor en dinero, no se transfieren y solo se aplican mientras la cuenta del referidor esté vigente; tope `REFERRAL_REWARD_CAP` = 6 meses; TurnoGol puede modificar o terminar el programa respetando los meses ya ganados; un segundo complejo del mismo titular cuenta si paga su propia suscripción (solo no vale referirse a sí mismo) (src/app/(public)/terminos/page.tsx, src/shared/constants.ts).

## Por qué
- 2026-12-12: la revisión legal de RIVAL, `/privacidad` y `/terminos` la hizo una IA con fuentes oficiales (InfoLEG, SAIJ, AAIP). El dueño no va a consultar a un abogado y esa revisión es la que vale (decisión del 2026-12-12).
- 2026-11-03: por ahora no figura ningún titular (razón social, CUIT, domicilio) en los legales; no se inventan datos ni placeholders. `/privacidad` y `/terminos` se publicaron con fecha de última actualización, terceros reales y contacto operativo.
- 2026-12-13: el consentimiento pasó a clickwrap de un botón (decisión del 2026-12-13).
- 2026-12-12: la foto y el apodo de RIVAL los ve quien tenga el link y una cuenta (no hay aceptación individual por foto).
- 2026-12-03: etiquetas de cliente cerradas en 5 valores; 2026-12-01: motivos en lista cerrada.
- 2026-10-14: dueños, encargados y super admin no pueden usar el mismo mail como jugador.
- 2026-11-17: "usar mi ubicación" opcional y transitoria, declarada en `/privacidad`.

## Lo que ya no es así
- Casilla "Soy mayor de 18 años y acepto… (declaración jurada)" con fecha de nacimiento descartada (ADR-012 y portal viejo): superada desde 2026-12-13 por el clickwrap sin casilla. El modal obligatorio de re-aceptación que decía ADR-012 no está construido.
- Set inicial de etiquetas (VIP, paga tarde, no fiar, conflictivo): reemplazado por el enum de 5.
- Motivo de cancelación como texto libre (deuda abierta del 2026-09-11): resuelto el 2026-11-08 con lista cerrada.
- Eliminación hecha por el worker, nombre `[Eliminado]`, `ban_reason` `LEY_25326_DATA_DELETION`, acción `player.data_deleted` y mensaje de retención financiera de 5 años en pantalla (doc18 viejo): no coincide con el código.
- Export de datos como proceso manual con link de 48 h: reemplazado por el autoservicio de `/configuracion`.
- Plazos de 10 días hábiles para acceso y supresión, Disposición 11/2006 como marco, tablas de retención del doc18 (nombre/email +90 días, IP 30 días, dueños 5 años, facturación 10 años AFIP), bases en eu-central-1/us-east-1 y "nunca ubicación GPS" sin mencionar el botón: superados.
- Anthropic como subprocesador del bot (decisión del 2026-10-20): hoy es OpenAI + Kapso + Groq.
- La frase "en trámite previo al lanzamiento comercial" sobre la AAIP: ya no está en las páginas.
- Redacción o revisión de abogado antes del lanzamiento y la lista de documentos a producir (DPA, Cookie Policy, registro AAIP): superado por la decisión del 2026-12-12.
- Registro de consentimiento de marketing en `audit_logs` (doc18): nunca se implementó.
- Promesas de `/privacidad` y `/terminos` que el código no cumplía, sacadas de las páginas el 2026-12-23: anonimizar la cuenta tras 12 meses sin actividad (con aviso de reactivación), anonimizar el historial de reservas a los 12 meses y avisar por mail 30 días antes de cualquier cambio. Hoy la cuenta se anonimiza solo si el jugador la elimina, las reservas se conservan con la cuenta, los audit logs se purgan a los 24 meses y los cambios sustanciales se avisan por mail sin plazo fijo. No se construye el barrido de inactivos ni el aviso automático (decisión del 2026-12-17).

## No decidido
- Inscripción de la base ante la AAIP (art. 21): sin confirmar y sin constancia. Pendiente del dueño: averiguar si está inscripta y, si no, inscribirla declarando RIVAL (gratis y online en argentina.gob.ar/aaip) y revisar las cláusulas de transferencia internacional. Las páginas no afirman inscripción ni trámite.
- Cloudflare R2 guarda las fotos que suben los usuarios y no figura como subprocesador en `/privacidad`. Falta decidir cuándo agregarlo y confirmar dónde está el bucket.
- Titular en los legales (razón social, CUIT, domicilio): decidido no ponerlo por ahora; las páginas siguen sin nombrarlo.
- Diseños de RIVAL sin construir (ninguno existe en el código): perfil privado por defecto con OTP de WhatsApp (`phoneVerifiedAt`), postulación en "Se busca hoy" con `shareStatsOnSearchApply`, anonimizar actas como "Jugador dado de baja" y conservar enfriamientos al eliminar el perfil, votos de la Figura que se borran al cerrar la votación, lista de apellidos reales del Crack, y la nota de que el apodo de goleadores/Figura puede salir en la tarjeta compartida (pendiente de revisión legal). Lo único que existe es la descarga de datos en JSON.
- Datos del Agente de TurnoGol (decidido 2026-12-12, nada construido): la memoria de cada contacto es una ficha de campos cerrados sin texto libre sobre la persona, los mensajes se guardan 90 días, las fotos no se guardan (solo lo extraído) y `/privacidad` sumará que TurnoGol escribe por WhatsApp, contesta un asistente con IA y Anthropic es subprocesador. Hoy los mensajes del bot de complejos se purgan a los 30 días (decisión del 2026-12-12).
- ADR-012 (verificación de edad por checkbox/clickwrap) se revisaría si la AAIP exigiera una verificación más robusta o si se lanzara una sección para menores con tutores (no planeado).
- Baja de cuenta de un jugador con deuda: hoy se permite y no está decidido si debería bloquearse (pendiente del dueño).
- Cuándo hacer re-aceptación de términos (modal) al cambiar la versión: prometido a futuro, sin fecha.
