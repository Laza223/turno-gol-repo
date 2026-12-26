---
tema: Bot de WhatsApp (asistente del complejo) y agente de TurnoGol
verificado: 2026-12-26
codigo:
  - src/modules/whatsapp-bot/
  - src/lib/kapso/
  - src/lib/groq/transcribe.ts
  - src/app/api/webhooks/whatsapp/
  - src/app/api/whatsapp/connect/
  - src/app/(admin)/settings/whatsapp/
  - src/app/(super-admin)/super-admin/whatsapp/
  - src/app/reserva/[bookingId]/whatsapp/
  - src/shared/jobs/workers/whatsapp-turn.worker.ts
  - src/shared/jobs/workers/data-retention-cleanup.worker.ts
  - src/modules/super-admin/kapso-plan.ts
  - src/modules/super-admin/whatsapp-ops-alerts.service.ts
  - src/modules/super-admin/whatsapp-silence.ts
  - src/modules/billing/pricing.ts
  - src/modules/billing/plus.service.ts
  - src/modules/tenants/tenant.lifecycle.ts
  - src/modules/bookings/booking.whatsapp.ts
  - src/modules/bookings/guest-late-cancel.ts
  - src/shared/constants.ts
---
# Bot de WhatsApp (asistente del complejo) y agente de TurnoGol

> Fuente de verdad sobre el bot de WhatsApp. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

Es un extra pago: el complejo conecta su número de WhatsApp y una IA contesta a los jugadores en su nombre. Les pasa horarios libres, responde preguntas del complejo y reserva dentro del chat. No manda mensajes masivos ni recordatorios al jugador. Se vende como "TurnoGol Plus" y en el panel aparece como "Asistente de WhatsApp".

Aparte hay un segundo proyecto, decidido pero todavía sin construir: el agente de TurnoGol, un vendedor con IA en la línea de WhatsApp de TurnoGol (ver "No decidido / falta construir").

## Cómo funciona hoy

### Producto y alcance
- Se liberó como extra pago el 2026-10-20. Tiene el flag global `whatsapp_bot` (hoy en false) y, por complejo, `whatsapp_connections.enabled` como interruptor de corte (src/modules/whatsapp-bot/whatsapp-bot.connection.ts, src/shared/db/migrations/096_whatsapp_bot.sql).
- Atiende a jugadores del complejo y no vende TurnoGol a nadie.
- Meta prohíbe los bots de IA de propósito general y permite los de atención de un negocio: por eso no es un asistente general (términos de Meta §4.7, vigentes desde 2026-01-15; dato externo, depende de Meta). No se usan librerías no oficiales de WhatsApp (tipo Baileys): violan los términos y, si banean el número, el complejo pierde su canal.
- No habilita, y cada uno necesitaría evidencia y decisión propias: recordatorios por plantilla, validación de comprobantes de transferencia, mensajes masivos o de marketing, ni asistente de propósito general. Una imagen o archivo (puede ser un comprobante) pasa la conversación a una persona.
- No hay texto libre configurable por el dueño ("reglas del bot"): el prompt se arma solo con datos del complejo (veto de texto libre sobre personas, Ley 25.326) (src/modules/whatsapp-bot/whatsapp-bot.prompt.ts).

### IA y personalidad
- Modelo: OpenAI `gpt-6.2-sol` vía Responses API (`BOT_MODEL` en src/modules/whatsapp-bot/whatsapp-bot.agent.ts). `@anthropic-ai/sdk` queda solo en `tests/bot-bench`.
- Habla como una persona del complejo, en nombre del complejo: voseo, directo, 1 o 2 líneas, sin menús ni jerga vulgar. Regla de identidad: nunca dice que es asistente virtual, bot o IA. No usa el nombre del jugador salvo al ofrecer o confirmar una reserva (src/modules/whatsapp-bot/whatsapp-bot.prompt.ts).
- Si un mensaje es personal para alguien del complejo, pasa la conversación a una persona. Un saludo solo, aunque nombre a alguien ("buenas Carlos"), no cuenta: lo contesta con el saludo del complejo y pregunta día y hora.
- Jerga: "la de 5/7" es formato; "juntamos la mitad" o "somos la mitad" es que tienen medio equipo y buscan rival o jugadores (pasa a una persona), nunca pagar la mitad.

### Qué hace (seis herramientas)
`ver_disponibilidad`, `reservar`, `cancelar`, `reprogramar`, `no_responder` y `pasar_a_humano` (src/modules/whatsapp-bot/whatsapp-bot.tools.ts).
- Contesta preguntas frecuentes con datos del complejo y muestra turnos libres.
- Reserva dentro del chat respetando `settings.requires_deposit`: si hay seña manda el link de MercadoPago y confirma al acreditarse el pago. Si MercadoPago devuelve al jugador a la web después de pagar, cae en `/reserva/{id}/whatsapp` (página estática) y el resultado se confirma por el chat (src/app/reserva/[bookingId]/whatsapp/page.tsx).
- Antes de reservar necesita cancha, día, hora y nombre que el jugador dijo o aceptó. Si el jugador dice "a las 8" y el complejo abre a la mañana y a la noche, pregunta cuál.
- Pocas vueltas: si el jugador ya eligió una opción ofrecida (y el bot tiene su nombre), o pidió reservar con día, hora, nombre y cancha o formato y está libre, reserva directo sin "te la reservo?". Si solo pregunta si hay, aunque diga su nombre, ofrece y espera el sí. Si pidió un formato y no una cancha, el bot elige una libre de ese formato y la nombra, salvo que las libres difieran en precio, techo, piso o luz: ahí pregunta cuál. Si no dice el día, toma la próxima vez que llega esa hora, lo dice por su nombre ("hoy sábado a las 22") y espera el sí. No repregunta lo que ya contestó. La descripción de `reservar` dice lo mismo, para que prompt y herramienta no se contradigan.
- Nombre recordado: el contexto suma "Nombre de su última reserva por este chat" (la última reserva que el bot hizo en ese chat, de cualquier fecha). El bot lo propone en la oferta ("Te la reservo a nombre de X, como la otra vez?") y nunca reserva con él sin mostrárselo, por si el teléfono es compartido o reserva para otro. Dura lo que dura el chat (30 días sin mensajes del jugador). Ese bloque va con rol `developer`, así que el nombre entra solo si son hasta 4 palabras de letras (`safeBookingName`); si no, el bot lo pide como siempre. Cuesta unos 25 tokens sin caché por respuesta (src/modules/whatsapp-bot/whatsapp-bot.chat.ts).
- Límites por chat: hasta 2 reservas confirmadas sin seña (`MAX_WHATSAPP_UNPAID_CONFIRMED_PER_CHAT`) y hasta 3 retenciones activas con seña (`MAX_WHATSAPP_ACTIVE_HOLDS_PER_CHAT`) (src/shared/constants.ts). Para una tercera sin seña manda el link de la página del complejo (motivo `demasiadas_reservas_sin_sena`).
- Tope anti-abuso: 30 respuestas del bot por chat y por hora, contadas en la base (src/modules/whatsapp-bot/whatsapp-bot.turn.ts).
- Pasa a una persona, con un tipo de lista cerrada (clima, reclamo, evento, otro), ante rival o jugadores, imágenes o archivos y mensajes dirigidos al dueño. Esa pausa es de 6 horas (`HANDOFF_PAUSE_MS`).
- Turnos que no salieron del chat: si el jugador pide cancelar un turno que no se reservó por el bot, la herramienta `cancelar` devuelve `reservada_por_otro_lado` y el bot pasa la conversación a una persona. El contexto suma "Otros turnos de este teléfono": reservas confirmadas del complejo cuyo teléfono coincide en los últimos 8 dígitos (`PHONE_HINT_DIGITS`) en `guest_phone`, cuenta del jugador y contacto del abonado, de solo lectura. El riesgo de falsos positivos y de teléfonos no verificados fue aceptado (src/modules/bookings/guest-late-cancel.ts). Si el jugador pregunta si tiene turno, el bot le dice día, hora y cancha sin nombrar esos títulos: hasta el 2026-12-19 el prompt le pedía contestar "con" ellos y en uso real llegó a escribirle al jugador "Figura en *Otros turnos de este teléfono*".
- Avisos fuera del chat a quien reservó por el bot: seña acreditada, link de pago vencido, seña que entró con el turno ya liberado y seña pagada dos veces (desde el 2026-12-23). Se mandan aunque el bot esté apagado o el chat pausado; exigen que el número siga conectado. Son texto libre, y WhatsApp solo lo deja mandar dentro de las 24 h del último mensaje del jugador: pasado ese plazo el aviso puede no llegar (en la seña duplicada, el mail al complejo pide avisarle y trae el teléfono). (src/modules/whatsapp-bot/whatsapp-bot.notices.ts, src/modules/payments/payment.service.ts)

### Convivencia con el dueño
- Cuando el dueño contesta un chat desde su celular, el bot se calla 6 horas en ese chat (plazo fijo, `OWNER_REPLY_PAUSE_MS`).
- Si el dueño le escribe primero a un número, se crea el chat pausado 6 h como si hubiera contestado. Del número se guarda solo teléfono, pausa y fecha; lo que escribe el dueño se guarda recién después de que el jugador escribió (src/modules/whatsapp-bot/whatsapp-bot.ingest.ts).

### Audios
- Kapso manda el texto del audio cuando puede. Como respaldo, Groq (Whisper `whisper-large-v3-turbo`) transcribe solo el audio, sin número ni nombre, con tope de 3 audios por turno. Se prende con `GROQ_API_KEY` en el worker. OpenAI no es proveedor de audio (src/lib/groq/transcribe.ts, src/modules/whatsapp-bot/whatsapp-bot.audio.ts).
- Hecho operativo del 2026-11-27 (depende de Kapso, no se pudo confirmar en el código): la cuota gratis de transcripción de Kapso se agotó ese día y el respaldo con Groq quedó probado en producción. En uso real de diciembre, los audios que entran con el chat en pausa llegan casi siempre con el texto de Kapso; nuestro código no los transcribe (Groq corre solo dentro de un turno). Con el bot activo, el bot contesta los audios como cualquier mensaje.

### Arquitectura
- Webhook `/api/webhooks/whatsapp` (el tercer webhook, junto a los de MercadoPago). Resuelve el complejo por `whatsapp_connections.phone_number_id` (UNIQUE global) desde el pool worker, porque todavía no hay contexto de tenant (migración 096) (src/app/api/webhooks/whatsapp/route.ts, src/modules/whatsapp-bot/whatsapp-bot.ingest.ts).
- El turno corre como job de pg-boss en el worker de Railway, nunca en Vercel (src/shared/jobs/workers/whatsapp-turn.worker.ts). Arranca 4 s después del primer mensaje; si lo único nuevo es un saludo ("hola", "buenas Carlos"), a los 10 s, porque casi siempre el pedido llega atrás y con 4 s el bot contestaba el saludo solo y después el pedido (`whatsappTurnSendOptions` en src/shared/jobs/definitions.ts, `isBareGreeting` en src/modules/whatsapp-bot/whatsapp-bot.greeting.ts). Equivocarse en esa detección solo cambia cuándo arranca el turno, no qué contesta.
- El envío por Kapso espera hasta 30 s (`SEND_TIMEOUT_MS`, src/lib/kapso/client.ts). Cortar antes no cancela el envío: Kapso lo manda igual, pero se da por fallado y el chat queda pausado. El 2026-12-18 Kapso tardó 10,76 s en confirmar uno que salió bien y, con el límite en 10 s, el bot quedó callado media hora en ese chat.
- `bookings.whatsapp_chat_id` va sin foreign key a propósito: con `ON DELETE SET NULL`, purgar un chat haría un UPDATE sobre reservas terminales.
- Retención: `whatsapp_messages` (por `created_at`) y `whatsapp_chats` (por `last_inbound_at`) se purgan a los 30 días; son la instrumentación del piloto (src/shared/jobs/workers/data-retention-cleanup.worker.ts).

### Conexión con Kapso (coexistencia)
- Coexistencia: el número del complejo sigue en WhatsApp Business y además va a la Cloud API (no soporta WhatsApp para Windows). Se conecta con Kapso; todo lo de Kapso vive en `src/lib/kapso/`. El webhook entra como kind `kapso` (payload v2) (src/lib/kapso/events.schema.ts).
- Alta: Kapso Customers con `external_customer_id = tenant.id`, `allowed_connection_types ['coexistence']`, `meta_billing_mode 'partner_managed'` y `language 'es'`. El dueño conecta desde Ajustes, Asistente de WhatsApp; el sistema registra el número y suscribe el webhook solo (src/lib/kapso/platform.ts, src/modules/whatsapp-bot/whatsapp-bot.connection.ts, src/app/api/whatsapp/connect/callback). Según Kapso, `meta_billing_mode` no se puede cambiar después, y los links vencen a los 30 días y crear uno nuevo revoca el anterior (comportamiento de Kapso, no verificado).
- Reconectar un número de coexistencia se hace con el parámetro `reconnect_phone_number` del setup link, nunca con un link común (contaría como otro número). Si el config ya no existe da 422 y ahí sí va un link común. Los links no se crean desde el MCP de Kapso porque no expone `meta_billing_mode`.
- Diagnóstico (depende de Kapso y Meta, no verificable en el código): "Connected" no prueba que el número reciba (error 133010 si no está registrado en Cloud API; se diagnostica enviando un texto a alguien que escribió en las últimas 24 h; no llamar `/register` nosotros, eso va al soporte de Kapso). La coexistencia se cae por `PRIMARY_INACTIVITY` (unos 14 días sin usar WhatsApp Business), `ACCOUNT_DISCONNECTED`, `USER_RE_REGISTERED`, `CHANGE_NUMBER`, `BUSINESS_DOWNGRADE` o `COMPANION_INACTIVITY` (unos 30 días).

### Planes y costos de Kapso y Meta (externos, cambian)
- Free y Pro permiten setup links de customers; Platform (USD 299) es para la Multi-partner Solution con app propia. Free admite un solo número y 2.000 mensajes por mes (cuentan entrantes, salientes y los de la app del dueño; cargar créditos no lo estira). Pro cuesta USD 25 por 100.000 mensajes y 3 números. Datos de la fuente más reciente (2026-12-05).
- Meta se cobra al costo desde los créditos de Kapso (sin el 5%, que es solo de MPS con infraestructura propia; cargar saldo con tarjeta suma unos 4 a 5%). Desde 2026-10-01 Meta cobra lo que sale por API: 1.000 mensajes de servicio gratis por número por mes y las plantillas Utility siempre se pagan.
- El proyecto está en Pro desde el 2026-12-19. El código asume sus topes en `KAPSO_PLAN` (src/modules/super-admin/kapso-plan.ts).

### Precio y cobro
- $75.000 por mes fijo por complejo, sin importar las canchas (provisorio, se están evaluando costos). `PLUS_LIST_MONTHLY_CENTS = 7_500_000` (src/modules/billing/pricing.ts), y el código ya lo cobra.
- Un precio especial por complejo pisa la lista (columna `plus_price_per_court_cents`: el nombre quedó viejo, guarda el monto mensual). Debe ser mayor a cero: 0 es un error. Detalle comercial en el repo privado turnogol-negocio.
- Se ofrece a todos los complejos (decisión del 2026-12-26). Lo prende TurnoGol desde Superadmin.
- TurnoGol Plus (el extra que habilita el bot) lo prende solo TurnoGol desde Superadmin, y solo con la suscripción en `trialing` o `active` y sin un catálogo cotizado a medida (8 o más canchas); si no, lo niega y el aviso, que ve el super-admin, dice el motivo (en qué estado está, o que el plan es cotizado a medida). El interruptor del dueño en Ajustes (`whatsapp_connections.enabled`) no exige ese estado: solo se rechaza, como cualquier cambio del panel, en `suspended`, `trial_expired` o sin acceso. (src/modules/billing/plus.service.ts, src/modules/billing/billing.errors.ts, src/app/(admin)/settings/whatsapp/actions.ts, src/modules/staff/guards.ts)
- El bot se calla del todo en `suspended`, `blocked`, `churned`, `deleted`, `draft` y `trial_expired` (y en `canceled` cuando venció el período) y sigue igual en `past_due` (src/modules/tenants/tenant.lifecycle.ts, src/modules/whatsapp-bot/whatsapp-bot.connection.ts).

### Nombre y color
- Se vende como "TurnoGol Plus"; en la UI es "Asistente de WhatsApp". Todo lo suyo va en violeta (token `--plus`, `PlusBadge`) y el violeta significa "lo pago con IA" y nada más: nunca marca un estado, solo se usa en Ajustes del asistente y su botón de prender. Es distinto del violeta del super admin, que se eliminó (src/app/globals.css, DESIGN.md).

### Monitoreo (super admin)
- Sección "Bot de WhatsApp" en el super admin: mensajes del ciclo contra el plan, salud por complejo (src/app/(super-admin)/super-admin/whatsapp).
- Un barrido cada 5 minutos manda mail a los superadmins al 80% y al 100% del cupo de Kapso, cuando hay mensajes sin contestar hace más de 5 minutos, cuando el bot falló y pausó conversaciones, ante firma de Kapso rechazada, cuando un número está caído según Kapso (y lo marca desconectado si la causa es de desconexión; lo vuelve a marcar conectado si regresa) y cuando un número conectado y prendido lleva 6 horas de horario abierto sin recibir nada (src/modules/super-admin/whatsapp-ops-alerts.service.ts, `SILENCE_ALERT_OPEN_HOURS`).
- El plan y el ciclo salen de `KAPSO_PLAN` (Pro, 100.000 mensajes por ciclo, ancla 2026-12-19; desde el 2026-12-04 la app usa otro proyecto de Kapso). El cupo cuenta por ciclo de facturación, no por mes calendario (`kapsoCycleWindow`). Hay que actualizar esa constante a mano al cambiar de plan de Kapso.

### Pruebas
- `pnpm test:bot-bench` gasta plata y debe correrse antes de deployar cambios del bot. Un cambio del 2026-10-29 se commiteó sin correrlo por decisión del dueño; lo lanza a producción el dueño con su OK.

## Por qué

- 2026-10-20: se libera el bot del freeze como extra pago; límite en lo que Meta permite (atención de un negocio, no asistente general) y sin librerías no oficiales.
- 2026-11-27: OpenAI queda como proveedor y la identidad del bot no se toca (nunca dice que es bot o IA). Ese mismo día se fijó el precio fijo de $50.000.
- 2026-12-18: el precio fijo sube de $50.000 a $75.000 por mes, por costos.
- Texto libre del dueño: vetado, para no meter texto libre sobre personas (Ley 25.326).
- 2026-12-12: se levanta la regla de "un solo proveedor de IA" solo para el agente de TurnoGol (usa Claude); el bot de cada complejo sigue con OpenAI.
- 2026-12-19: el dueño del complejo piloto pidió que "dé menos vueltas" y que recuerde el nombre. Revisando las reservas reales, la mayoría de las vueltas eran necesarias (faltaba hora, formato o nombre) y unas pocas sobraban: se recortaron esas sin dejar de exigir día, hora, nombre y cancha (o formato, si las canchas libres de ese formato son iguales). Reservar directo queda para cuando el jugador pidió reservar, no cuando solo preguntó si hay. El nombre se propone en vez de darse por hecho, para no cargar una reserva a nombre de otra persona.

## Lo que ya no es así

- Anthropic `claude-haiku-5-5` como único proveedor del bot, seguir con Haiku sin pasar a Sonnet (decisión de octubre): superado el 2026-11-27 por OpenAI `gpt-6.2-sol`. El SDK de Anthropic quedó solo en `tests/bot-bench`; los problemas de versión de API de `@anthropic-ai/sdk` 1.3 de fines de octubre ya no aplican al bot.
- Se presentaba como "el asistente virtual del complejo" (doc del 2026-10-29): ya no, la regla de identidad lo prohíbe.
- La pausa de pase a persona no es de 12 horas ("rival e imágenes pausan 12 horas"): es de 6.
- Cuatro herramientas (doc del 2026-10-24): hoy son seis; se sumaron `reprogramar` y `no_responder`.
- El bot se apagaba en el plan gratis y "se apaga solo si el complejo baja a Gratis": superado por la prueba de 30 días sin freemium; el corte hoy es por estado (`trial_expired` y los no públicos). `free` queda solo como residuo del enum y se trata igual que `trial_expired`.
- Plan original de WhatsApp (MVP con links `wa.me` y mensajes prearmados, API oficial de Meta en vez de QR, recordatorios 30 min/1 h/3 h o 3 h/24 h antes, confirmación y "vendedor automático", bot de respuestas predefinidas): superado por el bot con IA vía Kapso y por el veto de recordatorios al jugador.
- Descartar WhatsApp en la v1 (avisos al jugador por mail y al complejo por push) y la decisión D6 de agosto (ninguna automatización dependiente de WhatsApp, se reabría con 10 complejos pagando o un design partner): superadas para el bot del complejo por la liberación del 2026-10-20. Los recordatorios y la re-oferta de horas liberadas siguen sin existir.
- Precio de $50.000 por mes (2026-11-27 a 2026-12-18): hoy $75.000.
- Agente de TurnoGol que contestaba solo desde el arranque, sin decir que es una IA salvo que se lo preguntaran, y con recordatorios a los días 2 y 7: cambiado el 2026-12-24.
- Hasta el 2026-12-19: el bot pedía el nombre en cada reserva aunque el jugador ya hubiera reservado por ese chat; preguntaba "te la reservo?" aunque el jugador hubiera dado todo, y "cuál cancha" cuando había dicho el formato; le preguntaba "le erraste de chat?" a quien saludaba al dueño por su nombre o apodo; y "juntamos la mitad" lo llegó a leer como pagar la mitad.
- `KAPSO_PLAN_MONTHLY_MESSAGES` de `whatsapp-monitor.service.ts` ya no existe, y el gasto de Anthropic ya no aplica al monitoreo (el bot usa OpenAI).

## No decidido / falta construir

### Agente de TurnoGol (decidido el 2026-12-12, nada construido)
Un vendedor con IA (Claude Opus 5.5) en la línea de WhatsApp de TurnoGol: atiende interesados nuevos, complejos en prueba, que pagan, vencidos y jugadores que escriben por error. La decisión está escrita en decisión del 2026-12-12. No existen los flags `turnogol_agent` ni `turnogol_agent_live` ni código del agente en `src/`. Reemplaza al "Asistente de TurnoGol" de solo lectura del punto 3 de la decisión del 2026-12-09 (esa decisión está en la rama `feat/seguimiento-prueba` y no llegó a `main`). Todo lo siguiente está decidido pero no construido:
- Autonomía (decisión del 2026-12-24): por ahora la IA escribe y una persona manda; cuando conteste sola, avisa en el primer mensaje que es una IA. Reemplaza la del 2026-12-13 (contestar sola, sin revisión humana previa). Siguen valiendo las reglas de copy (nada de datos inflados ni cupos falsos) y los precios son los de lista o los cargados.
- Convivencia con el dueño en la misma línea (coexistencia): un chat donde el dueño escribió en los últimos 14 días es del dueño y el agente no contesta; los chats que ya existían al prenderlo tampoco. Atiende contactos nuevos y los que el dueño le devuelve desde el super admin.
- Pasa a una persona (motivo de lista cerrada y aviso por mail al dueño) cuando piden descuento o precio especial, el complejo tiene 8 canchas o más, piden extender la prueba, el contacto está enojado o pide una persona, no sabe la respuesta o el modelo se niega.
- Acciones permitidas, con un sí del contacto en un mensaje posterior, registro en `audit_logs` y deshacer desde super admin: armar el complejo de un interesado como borrador con link de entrega (mismo circuito que vendedores, sin comisión) y cargar fijos de un complejo registrado desde una foto, solo si quien escribe es del staff. No puede extender la prueba ni cargar canchas y horarios en un complejo ya registrado. La base del borrador existe (migraciones `tenant_draft_status` y `tenant_handoffs`).
- Límites en el código y no en las instrucciones del modelo: nunca precios fuera de lista, descuentos, extender la prueba ni cambiar plan; nada de MercadoPago, cobros ni reembolsos; no toca reservas, caja o canchas de un complejo registrado; no borra ni promete funciones inexistentes. Voz de empresa sin usar el nombre del dueño; avisa que es una IA y ofrece pasar con alguien.
- Seguimiento: dentro de las 24 h del último mensaje del contacto, texto libre; fuera, solo plantillas aprobadas por Meta de lista cerrada. A un interesado se le escribe solo si aceptó en el chat; recordatorios a los días 1, 3 y 7 si deja de contestar (decisión del 2026-12-24); un mensaje por su cuenta por contacto por día; solo entre las 9 y las 21 hora argentina.
- Canales y puesta en marcha: primero WhatsApp (Kapso no trae Instagram ni Facebook; la bio y los anuncios mandan a WhatsApp). Arranca en modo sombra (escribe lo que contestaría sin mandarlo) con los flags globales `turnogol_agent` y `turnogol_agent_live` en false; se prende en vivo con OK del dueño.

### Ideas sin compromiso
- La visión v2 de agosto listaba automatizaciones donde el sistema prepara y el humano confirma (turnos sin cobrar, no-show, pre-cierre de caja, re-oferta de horas liberadas, ciclo de fijos, resumen diario, recordatorio al jugador, alerta por falla de pagos). Es una lista de ideas, no un compromiso; recordatorio al jugador y resumen diario ya fueron descartados.

### Pendiente
- Razón social visible en el sitio para la verificación de negocio de Meta: no verificado.
