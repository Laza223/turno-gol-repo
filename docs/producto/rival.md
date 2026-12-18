---
tema: RIVAL (el lado jugador de TurnoGol)
verificado: 2026-12-16
codigo:
  - src/modules/rival
  - src/app/(player)/rival
  - src/app/api/player/rival
  - src/app/reserva/[bookingId]/exito/RivalBridge.tsx
  - src/modules/super-admin/rival-moderation.service.ts
  - src/modules/super-admin/rival-monitor.service.ts
  - src/shared/jobs/workers/rival-mail.worker.ts
  - src/shared/jobs/workers/data-retention-cleanup.worker.ts
  - src/shared/env.ts
  - supabase/migrations/20260424000099_rival_v1.sql
  - supabase/migrations/20260424000130_rival_matchdays.sql
  - supabase/migrations/20260424000131_rival_link_grid.sql
  - supabase/migrations/20260424000133_rival_teams.sql
  - supabase/migrations/20260424000134_rival_results.sql
  - supabase/migrations/20260424000135_rival_result_card_ban.sql
  - supabase/migrations/20260424000136_rival_fijos.sql
  - supabase/migrations/20260424000137_rival_hoy.sql
  - supabase/migrations/20260424000138_rival_fijo_otro_horario.sql
---

# RIVAL

> Fuente de verdad sobre RIVAL. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

RIVAL es el lado jugador de TurnoGol: misma cuenta y misma web (no es una app ni una marca aparte; se presenta como "RIVAL powered by TurnoGol"). Sirve para juntar al grupo para un partido en un complejo que usa TurnoGol: quien arma pasa un link, cada uno confirma con "Voy" y los que sobran quedan en el banco. La visión es más grande (que el picado se viva como un club, con historia y figuras), pero hoy está construido armar y confirmar partidos, armar equipos, cargar y compartir el resultado y ver la tabla del grupo (Mis Fijos).

## Qué está prendido y para quién

Hay dos modelos de partido que conviven. No comparten tablas (el nuevo no toca ninguna tabla, trigger ni función de v1).

| | v1 | Fase 1 (modelo nuevo) |
|---|---|---|
| Qué es | Partido del grupo + partidos abiertos ("Faltan N", "Se busca arquero", "Busca rival") | Partido suelto o Fijo, con "La cancha" como pantalla del partido, invitados y vínculo con el turno del encargado |
| Quién lo ve | Todos los jugadores, mientras el flag `rival` esté prendido | Solo quien arma: los emails de `RIVAL_V2_ALLOWLIST`, más los miembros activos de un Fijo (para las fechas de su Fijo). Sumarse a un partido nuevo puede cualquiera con cuenta y el link |
| Cómo se prende | Flag global `rival` | Flag `rival` **y** al menos un email en `RIVAL_V2_ALLOWLIST` |
| Look | Vidrio del portal | "Marino eléctrico": siempre oscuro, con el logo de RIVAL, solo en La cancha, Armar partido, Mis Fijos, sus hojas y la tarjeta 9:16 |

- **Flag `rival`**: fila de `feature_flags` con `tenant_id` NULL, sin override por complejo (RIVAL es cross-tenant). La migración la siembra en `false` (src/modules/rival/rival.flags.ts). Que esté prendido en producción no se puede comprobar desde el repo; la decisión del dueño de prenderlo es del 2026-10-29. Apagado, `/rival` y las rutas de RIVAL dan 404, la ficha del complejo no muestra "Partidos abiertos" y el link de la barra inferior no aparece.
- **`RIVAL_V2_ALLOWLIST`** (variable de entorno, emails separados; src/shared/env.ts): se lee en cada llamada, pero cambiarla pide redeploy. **Lista vacía = todo lo nuevo apagado** (es el interruptor de emergencia): `/rival/armar` da 404, los links de 12 símbolos dicen "no disponible" y las acciones se rechazan. Quién está en la lista hoy depende del entorno, no del repo.
- Quien está en la lista y entra a `/rival/nuevo` va a `/rival/armar`; con `desde` (repetir partido) o `necesito` (buscar rival) se queda en v1. Un miembro de un Fijo fuera de la lista sigue armando con v1 y ve el link a la próxima fecha de su Fijo.
- En la reserva confirmada, con Fase 1 prendido, "Armar partido" es la acción principal para quien puede armar y "Avisarle al grupo" queda abajo (src/app/reserva/[bookingId]/exito/RivalBridge.tsx). Es idempotente por reserva: si ya hay partido, el botón pasa a "Ver partido" (con partido de v1, "Ver tu partido"). En Mis reservas sigue como extra secundario ("Armar el partido").
- Todo lo de Fase 1 no toca grilla, cobros, caja, bot ni v1. El panel del complejo no muestra nada de RIVAL y el complejo no ve el plantel.

## Cómo funciona hoy

### Reglas comunes
- Solo mayores de 18: se declara al crear la cuenta de TurnoGol (clickwrap, ADR-012).
- El partido se ve sin cuenta; la cuenta se pide al tocar "Voy". Sin cuenta se ve complejo, día, hora y cuántos van; nunca nombres ni fotos.
- Bajarse no tiene penalidad y no se registra quién se bajó.
- Los bans que frenan a un jugador en RIVAL (organizar y sumarse) son el ban global (`players.status = banned`) y el ban manual del complejo (`tenant_player_bans` con `banned_by`). Los softbans automáticos por ausencias o cancelación tardía no (castigan reservar online, no jugar con otros). Lo que se cuenta en RIVAL nunca cambia precio, acceso ni reputación ante el complejo.
- Armar un partido no reserva la cancha. Los mensajes de WhatsApp de RIVAL nunca llevan precios; el contacto es siempre un link `wa.me` que abre el jugador, no mensajes de TurnoGol.
- Vocabulario de pantalla (manda el código): "Partidos" / "partidos abiertos", "Mis partidos", "Armar un partido" (un solo botón; la intención se elige adentro), "Quiero sumarme", "Pedir sumarme", "Publicar en RIVAL" / "Dejar de publicar", "Voy" / "Voy al banco", "Faltan 3" / "Falta 1", "Se busca arquero", "Busca rival", "El banco". Nunca "Falta Uno" ni "Nos Falta Uno" (marcas de la competencia). Una sola acción verde por pantalla.

### v1 (flag `rival`)
- **Partido**: se elige un complejo activo de TurnoGol de una lista. Con reserva confirmada del organizador en ese complejo y hora lleva el sello "Reservada en TurnoGol" (se deriva al leer, no se guarda). Sin reserva, "Ya tengo la cancha" es obligatorio (no hay partidos sin cancha). La hora ofrece 19:00 a 22:00 y "Otra hora" cada 30 min, filtradas por el horario del complejo; es solo ayuda de pantalla, el servidor no valida el horario (src/modules/rival/rival-hours.ts).
- **Armar** empieza por "¿Qué necesitás?": "Me faltan jugadores", "Busco rival" o "Solo para mi grupo". Las dos primeras publican en los partidos abiertos al crear; "Publicar en RIVAL" desde la vista queda para el partido "Solo para mi grupo". `offline_count` son los lugares cubiertos fuera de la app (declarados, sin guardar personas): "Faltan N" = capacidad - confirmados - offline_count. En "Busco rival" el cupo es el de tu equipo.
- **Nivel del partido**: Tranqui, Parejo o Picante, lo declara el organizador para ese partido (no se infiere ni es atributo de la persona; avisa, no bloquea).
- **Cupo duro, banco y promoción automática**: los hacen triggers de la base (`RAISE EXCEPTION rival_*`), no el código de la app. Todo camino que toca participantes lockea primero la fila del partido. La app no borra nada (`REVOKE DELETE`).
- **Quien se bajó** puede volver por el link como alta nueva; quien fue sacado por el organizador o rechazado no vuelve por el link. Los partidos publicados vencen solos a la hora del partido.
- **Qué ve cada uno**: cualquiera con sesión y el link ve nombre corto y foto de los confirmados. Posición, zona, partidos jugados y antigüedad los ve solo el organizador. La ficha del solicitante no muestra ausencias. Los partidos abiertos nunca muestran personas.
- **Contacto**: el aceptado de un partido abierto ve el WhatsApp del organizador, guardado en `rival_match_contacts` con consentimiento por publicación; se borra al cancelar y por el worker de retención. La casilla "Guardar este número en mi cuenta" (sin marcar) lo guarda en `players.phone`.
- **Perfil v1**: nombre corto, foto opcional (R2, clave aleatoria, barrido de huérfanos; el super admin puede quitarla), posición (Arquero, Defensor, Mediocampista, Delantero o "Donde me pongan") y zona. Para armar alcanzan el nombre y aceptar las reglas; posición y zona se piden al sumarse (al capitán de un equipo rival, solo la zona). La versión de reglas de v1 es `rival-2026-10-22` (`RIVAL_TERMS_VERSION`, src/modules/rival/rival.service.ts).
- **Zona**: texto "Ciudad, Provincia" de cualquier localidad de Argentina, elegido con buscador y guardado en `players.zone` (máx. 120 caracteres). Los valores viejos de la lista cerrada siguen siendo válidos. "Luján" y "Luján, Buenos Aires" son valores distintos: agrupar por zona requeriría normalizar y no se hizo. `players.preferred_area` sigue existiendo y editándose en `/configuracion` como "Zona preferida".
- **Denuncias**: motivos cerrados (`not_exists`, `spam`, `offensive`, `minor`), sin texto libre. El partido se oculta con 3 denuncias de personas distintas (cuentas de 7 días o más, con una reserva completada o un partido RIVAL jugado, y que no sean el organizador); las demás igual llegan al super admin (`/super-admin/rival`: monitor y moderación).
- **Alertas por mail** de "hay partido" con opt-in por complejo (se activan desde los partidos abiertos, se listan en `/configuracion` con "Dejar de avisarme"), tope de un mail por día por jugador; "Busca rival" no genera alerta. El intent por mail suma automático solo con perfil completo y nunca deshace un "Me bajo" (riesgo de que alguien escriba el email de otro: aceptado por el dueño).
- **Sin sesión**: "Voy", "Armar un partido" y "Pedir sumarme" crean la cuenta y vuelven solos; quien llega directo a `/rival/nuevo` va a `/ingresar`.
- **Ficha del complejo**: muestra "Partidos abiertos" (hasta 4) solo con flag prendido y si hay publicados.
- **Tablas** (migración 099): `rival_matches`, `rival_participants`, `rival_alert_subscriptions` (con `tenant_id`), `rival_match_contacts`, `rival_reports` (sin `tenant_id`) y `rival_alert_sends` (dedupe de alertas, solo del worker). RLS + FORCE por `app.current_player_id`: el staff no las ve. `rival_matches.booking_id` es ON DELETE SET NULL: borrar la reserva deja el partido sin sello y no lo bloquea.
- `/rival` es indexable (`robots.ts` bloquea solo lo de adentro; el sitemap lo incluye solo con el flag prendido).

### Fase 1 (flag + allowlist)
- **Tablas** (migración 130, `rival_*` con RLS + FORCE sin policies y REVOKE para la app): `rival_matchdays`, `rival_matchday_entries`, `rival_fijos`, `rival_fijo_members`, `rival_player_cards`. Se accede solo por funciones `rival_md_*`, `rival_card_accept` y `rival_fijos_mine`. La migración 131 suma `rival_link_attempts`. Toda escritura exige `rival_actor()`, toma el candado de baja de cuenta y después la fila del partido. Una reserva abierta tiene un solo partido (v1 o nuevo, chequeo en ambos sentidos; índice `uq_rival_matchdays_open_booking`).
- **Tipos**: solo "casual" (Partido suelto) y "fijo" (Un Fijo). Estados del partido: `open` / `canceled` (una L).
- **La cancha**: link privado del grupo `/rival/p/[code]` (código de 12 símbolos; `/rival/cancha/[code]` es la pantalla del partido nuevo). Vista Lista por defecto en F8 a F11, cancha en F4 a F7. Pueden gestionar el creador y, en un Fijo, cualquier admin activo del Fijo.
- **Armar partido** (`/rival/armar`): con turno (datos de la reserva; Fijo del mismo día preelegido) o sin turno (complejo, día, hora, formato y aviso ámbar "Sin turno reservado"; `booking_id` nullable con `booking_linked`). Termina en la hoja "¡Partido armado!" con mensaje de WhatsApp sin precios. Máximo 3 partidos activos por organizador.
- **Cupo**: base = formato × 2 (F4=8, F5=10, F6=12, F7=14, F8=16, F9=18, F11=22; el código acepta formatos de 4 a 11) y hasta 4 lugares extra de titulares; el excedente va a El banco. Hasta 2 arqueros titulares; un arquero que sube con los 2 arcos ocupados entra como jugador. El ascenso del banco llena todos los lugares libres en orden de llegada y saltea baneados. Pasada la hora del partido no se anota ni se baja nadie. Si el complejo cancela o mueve el turno nadie recibe mail (se ve en Hoy y en La cancha); si lo cancela, nadie más se anota, pero sí se puede bajar y cancelar. Al bajarse, el primero del banco sube y recibe mail.
- **Invitados** (+1): los anota alguien que ya está en el partido, con nombre de pila (hasta 18 caracteres), vínculo (Amigo, Familiar, Compañero, Invitado) y puesto; hasta 3 por persona por partido; quien anota declara que es mayor de 18 y está avisado (frase bajo el botón, sin casilla). Si el anfitrión se baja, sus invitados sin reclamar salen con él. El invitado puede reclamar su lugar con su cuenta (con confirmación) y desde ahí se ve su apodo; el anfitrión o el admin del Fijo pueden revertirlo mientras el partido no haya pasado de hora. Quien no quiere figurar escribe a privacidad@turnogol.app.
- **Fijos**: membresía estilo WhatsApp, una fila por (fijo, jugador); quien confirma "Voy" entra solo, el ex-miembro se reactiva, cualquier miembro arma la próxima fecha, y si el único admin sale hereda el miembro más antiguo. El nombre del Fijo se deriva del día y la hora, salvo que un admin le ponga uno (ver Mis Fijos).
- **Primer ingreso**: la hoja de apodo no tiene casillas; el apodo (1 a 18 caracteres) es lo único que se pide y "Al seguir aceptás las reglas de RIVAL" es la aceptación, que se graba en `rival_player_cards` con la versión `rival-fase1-2026-12-16` (`RIVAL_CARD_TERMS_VERSION`, src/modules/rival/rival-terms.ts). Quien tiene una versión anterior ve la hoja "Cambiaron las reglas de RIVAL" y no puede escribir nada nuevo hasta aceptar; bajarse, cancelar y salir de un grupo no la piden.
- **Vincular el turno que carga el encargado** (migración 131; sin tocar `bookings` ni el panel; el vínculo vive solo en `rival_matchdays.booking_id` + `booking_link_source`): `rival_md_find_grid` busca un turno del mismo complejo y la misma hora, sin cuenta (o de la propia), de tipo spontaneous o fixed, confirmado o completado, con la cantidad por lado igual a `courts.format` y sin otro partido abierto. El nombre anotado debe coincidir con nombre y apellido de la cuenta (no con el apodo): minúsculas, sin tildes, palabras de 3+ letras, cada palabra igual o comienzo de 4+ letras. Si no hay match, la persona escribe "¿A nombre de quién lo anotó el encargado?"; con dos candidatos se elige mostrando cancha y formato, nunca el nombre anotado. Se puede vincular hasta 7 días después de la hora. Un Fijo se vincula una vez: la fecha nueva se vincula sola al turno del mismo abonado; se desvincula con "No es nuestro turno".
- **Anti-adivinanza**: tope de 5 búsquedas por día ART por persona que no terminen en vínculo (`rival_link_attempts`) más rate limit `rivalLinkGuess` (10 por 10 min, fail closed); la respuesta no distingue "no existe" de "ya tiene partido".
- **Cuestionario de división** (migración 133): se abre una vez, después de un "Voy" que anota de verdad, si la cuenta nunca respondió ni salteó (`rival_card_profile_pending()`). No se abre al armar ni al reclamar un lugar de invitado. Cerrar la hoja es "Saltar": guarda arquero si se anotó de arquero, si no mediocampista, y `primera_c`. Un cuestionario completo le gana a "Saltar" y no se pisa. Escala: AMATEUR, PRIMERA D, PRIMERA C (por defecto), B METRO (techo de lo que uno declara), NACIONAL y PRIMERA (solo con partidos oficiales verificados). El número nunca se muestra.
- **Armar equipos** (src/modules/rival/team-balance.ts): lo ve quien gestiona, desde 4 titulares (`rival_teams_too_few`) y antes de la hora. El motor corre en el servidor y los pesos nunca viajan al navegador; solo se ve "Equipos parejos" o "Editado a mano". Arranca de los equipos guardados si todos los titulares tienen uno. "Mezclar de nuevo" va a otra mezcla pareja. Con el turno cancelado por el complejo no guarda (`rival_booking_lost`).
  - Si cambió la lista mientras se editaba, la base devuelve `stale` y no escribe: el editor acomoda a los que entraron, avisa, y se guarda con otro toque.
  - Quien entra de titular con equipos guardados recibe equipo por trigger. Si quedan dos o más de diferencia por bajas, quien gestiona ve "Equipos desparejos" y "Cambió la lista. Rearmá los equipos."; los demás no.
  - Cerrar con cambios sin guardar pregunta "¿Descartar los cambios?". Sin sesión no se ven equipos.
- **Post-partido** (migraciones 134 y 135, src/modules/rival/post-match.ts): lo carga quien gestiona, desde la hora del partido hasta 7 días después. Corregir exige las dos ventanas: menos de 24 h desde la primera carga y menos de 7 días desde la hora del partido. Marcador, equipos, goles opcionales (la suma por lado no supera el marcador) y una sola Figura opcional, sin votación. Guardar pide lo mismo que "Voy": carta aceptada, cuenta activa y sin baneo del complejo.
  - "Guardar solo el marcador" guarda sin equipos ni goles; la Figura se puede elegir igual. Con equipos guardados aparece solo si un equipo queda vacío al ajustar quiénes vinieron.
  - Sacar a alguien en "Ajustar quiénes vinieron" es definitivo: una corrección no lo devuelve.
  - Marcador, goles y Figura se ven **solo con sesión**: `rival_md_result` no devuelve filas sin ella. Sin sesión, La cancha dice "Este partido ya se jugó.".
- **Tarjeta 9:16 del resultado** (src/app/api/player/rival/tarjeta): dos rutas, `/solo` y `/destacados`, con sesión y términos aceptados, `private, no-store` y tope por cuenta (`rivalCard`, 20 por minuto). La comparte cualquiera con sesión que llegue por el link. Muestra solo goleadores (tres por lado y "+N"); "Solo marcador" no lleva nombres. Sin fotos, sin precio.
- **Export ARCO**: suma goles propios, si fue Figura y los marcadores que cargó la persona. Los goles de un invitado no van al export de quien lo anotó.
- **Retención**: nombre de invitados anulado a los 30 días del partido; partido entero borrado a los 12 meses; un Fijo sin partidos se borra si no tiene miembros activos o pasó 1 año; `rival_link_attempts` se purga a los 30 días; borrar la cuenta lo borra todo de la persona y la baja de un partido ya empezado no lo cancela (se borra el lugar sin subir a nadie). Si un complejo deja TurnoGol se borran sus partidos y Fijos (src/shared/jobs/workers/data-retention-cleanup.worker.ts, src/modules/players/player.anonymization.ts).
- **Mails** (cola `rival-mail`, ventana silenciosa 00 a 08 ART): "quiere sumarse", "te aceptaron", "se cayó el partido", alerta de partido nuevo y, desde Fase 1, "subió del banco a titular". Fuera por decisión del dueño ("poco mail"): "Se bajó alguien", "Entraste al partido", "Tu reserva se cayó" y la alerta de "Busca rival".

- **Mis Fijos** (`/rival/equipos` y `/rival/fijos/[id]`, migración 136, src/modules/rival/fijo.service.ts): solo para los miembros del grupo; quien no lo es recibe el mismo 404 que un grupo que no existe, y ninguna lectura devuelve `player_id`. Con un solo Fijo se abre directo. Se entra también desde La cancha.
  - **Tabla**: puntos (ganar 3, empatar 1), partidos, victorias y racha de los últimos 12 meses; vista de goles si se cargó alguno. No cuenta derrotas ni ausencias. Suman las fechas con turno vinculado y resultado cargado. Aparece solo quien aceptó la versión vigente de las reglas.
  - **Historial** (de a 20, con la Figura y el marcador) y **plantel**: un admin puede hacer admin a otro o sacarlo.
  - **Ajustes**: un admin pone un nombre propio de 3 a 24 caracteres (filtro de insultos y datos de contacto, src/modules/rival/name-filter.ts; no reconoce nombres de personas) y cambia día y hora sin perder la tabla. Cualquiera puede salir.
  - El nombre propio nunca sale sin sesión, tampoco en la vista previa del link. Para sacar uno que no cumple: `docs/guias/runbook.md`.
  - Quien creó el grupo y se fue no vuelve como admin al armar otro en el mismo horario: se crea un Fijo nuevo.
- **Hoy, las 4 pestañas y "Pedí tu cancha"** (migración 137, src/modules/rival/hoy.service.ts, `/rival/hoy`): solo para quien está en `RIVAL_V2_ALLOWLIST`; para el resto la barra, el encabezado, la home, `/explorar` y `/mis-reservas` no cambian, y cualquier error al calcularlo cuenta como "no está".
  - **Barra**: Hoy, Canchas (el buscador y Mis reservas de hoy, con el selector "Reservar cancha / Mis reservas" arriba en el celular), Equipos (Mis Fijos) y Perfil (la Cuenta de hoy). En las pantallas completas de RIVAL va en Marino eléctrico y en el celular no se ve el encabezado del portal; en La cancha y Armar no hay barra. En la compu el encabezado suma Hoy y Equipos. El logo de RIVAL lleva a Hoy. Quien está en la lista pierde en el celular la pestaña "Rival" del tablón (en la compu queda el link).
  - **Hoy**: arriba "Falta el resultado" si hay uno para cargar; una sola tarjeta principal (mi próximo partido, o mi próximo turno reservado online sin partido, o el Fijo sin fecha armada en los próximos 7 días, o el estado vacío); después mis otros partidos (con los del tablón) y mis equipos con puesto y puntos. Se puede tocar "Voy" o "Arquero" desde ahí.
  - **Cambio de turno**: si el complejo mueve o cancela el turno vinculado, La cancha lo dice en pantalla (antes y ahora), sin mails ni jobs. Quien gestiona tiene "Avisar al grupo" (WhatsApp); "Ya avisé" apaga el aviso de movido para todos y solo da por visto lo que tenía en pantalla. Cancelado ofrece "Armar en otro horario". En un Fijo abre Armar con el grupo elegido y deja elegir día y hora (`?fijo=<id>&otro=1`): es una fecha más del grupo, que conserva su horario habitual, y cierra las fechas sin turno de esa semana (lunes a domingo, hora argentina) que todavía no pasaron, y la que ocupaba ese mismo horario, siempre que quien arma la pueda gestionar y no tenga resultado cargado. Abre en el próximo día del grupo. Una fecha armada fuera del horario no es origen del vínculo automático del turno fijo (`off_slot`, migración 138). La etiqueta "Fijo · Viernes 21:00" de La cancha y de Hoy muestra siempre el horario del grupo (la fecha y la hora reales van en el título), también cuando el complejo movió el turno. Donde el texto ya trae el día de la fecha (el mensaje para convocar y "Falta el resultado"), el nombre automático no va si la fecha cae en otro horario, y "Mis equipos" agrega la hora. Si la hora del grupo no es en punto o y media, "Armar en otro horario" igual la ofrece. Por cualquier otro camino el Fijo arma en su día y hora. Lo "visto" vive en `rival_matchdays` (`seen_starts_at`, `seen_court_id`); el panel y `bookings` no se tocan.
  - **Pedí tu cancha** (solo en Hoy vacío): complejo, localidad, Instagram del complejo y cada cuánto juegan. Ningún contacto de una persona. Hasta 3 por día argentino. TurnoGol recibe el mail de alertas internas sin datos del jugador. No promete escribirle al complejo. Se guarda en `rival_venue_requests` 12 meses; al borrar la cuenta queda sin dueño.

### Reglas y privacidad publicadas
`/rival/reglas` (src/app/(player)/rival/reglas/RivalRules.tsx) es el texto legal vigente desde el 2026-12-12, con la revisión legal aplicada. Su fuente es este doc: un cambio de fondo se copia a la pantalla y obliga a cambiar `RIVAL_CARD_TERMS_VERSION`. Los términos (sección 10) y la privacidad (sección 9) remiten a esa página. Lo vigente:
- Apodo: lo único que se publica de lo que escribís sobre vos; lo ven los del partido y puede salir en la tarjeta con destacados. Nada ofensivo, nada que identifique a otra persona, nada de datos de contacto.
- Sin notas, comentarios ni calificaciones sobre otras personas. Sin plata entre jugadores: TurnoGol no cobra ni reparte el costo de la cancha.
- TurnoGol puede sacar un apodo, un invitado o un partido que no cumpla las reglas y avisa por qué.
- Quién ve cada dato: apodo, foto, asistencia, invitados y marcador los ve cualquiera con el link y una cuenta de TurnoGol. De un Fijo, el día y la hora los ve cualquiera con el link; el nombre propio, quien además tenga cuenta; la tabla y el plantel, solo sus miembros; cada resultado, también quien tenga el link de esa fecha y una cuenta. El nombre con que se busca el turno se usa solo para encontrarlo y no se muestra.
- Cuánto se guarda: apodo y fecha de aceptación mientras exista la cuenta; foto hasta que se saque o se borre la cuenta; asistencia, marcador, goles y Figura 12 meses después del partido; nombre de invitado 30 días; Fijos hasta 12 meses después de su último partido; un pedido de cancha, 12 meses.
- Derechos: descargar los datos de RIVAL desde la cuenta; ver, corregir o borrar escribiendo a privacidad@turnogol.app; reclamo ante la AAIP (Ley 25.326). Al borrar la cuenta, salís de todos los partidos y Fijos y se borra el apodo; si eras titular, sube el primero del banco.
- La tarjeta nunca muestra quién hizo un gol en contra; un invitado sin cuenta sale como "Invitado".

## Por qué

- **2026-10-22, RIVAL v1**: "voy con todo", sin umbral de reversión; la revisión a 30 días sirve para elegir la próxima ola. Las métricas se instrumentan desde el día 1 (monitor en `/super-admin/rival`). Confianza media-baja: apuesta sin uso medido.
- **2026-10-29, cultura de TurnoGol**: RIVAL es el lado jugador, no solo "buscar rival". Se levantaron, cada uno con su condición, los vetos de tablas, media, figura, perfil público y push (solo partido oficial verificado, opt-in, lo negativo nunca público). Levantar un veto no es construir ya: cada ola entra con su puerta de densidad, su spec y el OK del dueño. Cada ola nueva necesita antes asesoría legal (consentimiento por finalidad, retención, imagen de terceros, concursos).
- **2026-10-30**: los goles los carga cada capitán y deben sumar el resultado confirmado (única excepción a "nada auto-reportado"); la comunidad de WhatsApp del complejo la maneja el complejo; el Crack del Día sale de RIVAL (ver No decidido); Torneos no entra en RIVAL.
- **2026-11-03**: se descarta la landing de RIVAL (no se entendía y vendía lo que viene). `/rival` es la lista de partidos abiertos y la app no muestra nada "Próximamente"; la visión vive en el repo privado `turnogol-negocio` (vision-y-estrategia) hasta construir cada ola.
- **2026-12-11, Fase 1**: RIVAL dentro de turnogol.app con la misma sesión, solo +18, sin subdominio ni app nativa por ahora; look Dark Stadium (reemplazado el 2026-12-15). Ante contradicción con los blueprints (rutas, tablas y enums "de trabajo") manda la decisión del Sprint 1. Escala de división, Armar equipos, Post-partido, Mi Club y Tu Carta están diseñados (ver No decidido). Una app nativa entra solo con decisión escrita del dueño.
- **2026-12-15, estilo y Sprint 3** (decisiones del dueño). Construidos: **el estilo** (punto 1), **Mis Fijos** (punto 2) y **Hoy y Canchas** (puntos 3 y 4, con "Pedí tu cancha"); los puntos 5 a 7 y los mails de búsquedas **no están construidos**. El plan técnico de las 6 entregas y las maquetas aprobadas se leen en el commit `30861d346` (`git show 30861d346:<ruta>`, con las rutas que tenían ahí); las reglas finas de ese plan son propuesta de la sesión de diseño.
  1. Estilo "Marino eléctrico", con el logo de RIVAL, en las pantallas completas de RIVAL y la tarjeta 9:16, antes de que el dueño pruebe. Dark Stadium no usaba el logo y los colores no eran lo que buscaba.
  2. Mis Fijos: tabla del grupo, historial, plantel y ajustes, solo para los miembros. Un admin le pone nombre propio al grupo y puede cambiar día y hora sin perder la tabla.
  3. Navegación de 4 pestañas (Hoy, Canchas, Equipos, Perfil) solo para quien está en la lista. Canchas es el buscador y Mis reservas de hoy, sin modificarlos; Perfil es la Cuenta de hoy hasta el Sprint 4.
  4. Cambios del complejo: solo en pantalla, sin mails, con "Avisar al grupo" por WhatsApp.
  5. Mi Club con las 6 reglas y el partido entre clubes, en este sprint.
  6. Resultado oficial: los dos capitanes. Si no coinciden, nadie define y no cuenta; el encargado no interviene y el panel no se toca.
  7. Búsquedas al final del sprint. El tablón de v1 sigue igual; quien está en la lista ve los avisos de los dos juntos.
  8. Todo lo nuevo detrás de `RIVAL_V2_ALLOWLIST`. Ninguna entrega toca la grilla, el panel, los cobros, la caja ni el bot.
  - Mails de búsquedas: se suman dos al que hoy prometen las reglas publicadas (al que aceptaron y al organizador con el primer postulado de cada aviso), por el worker de mails que ya existe. Van los dos por ahora; con la app nativa pasan a ser notificaciones.
- **2026-12-13 y 2026-12-14, ajustes del dueño al Sprint 2**: descartar cambios del editor pregunta antes; cerrar el cuestionario equivale a "Saltar"; equipos desparejos se avisan solo a quien gestiona; guardar el resultado pide lo mismo que "Voy"; el marcador va solo con sesión, como dicen las reglas publicadas.
- **2026-12-12, revisión legal**: invitados como "Invitado" en la tarjeta, sin fotos, la baja de cuenta quita goles y Figura. Mientras no se cambie el texto publicado, manda el texto.
- **2026-12-18, "Armar en otro horario"** (decisiones del dueño): el formulario abre con el día y la hora del grupo aunque sea lo que canceló el complejo, sin obligar a elegir; se puede armar otra fecha en la misma semana (vale el tope de 3 partidos activos); y si la fecha nueva es de otra semana, la cancelada queda abierta.
- **Siguen vetados** (decisión escrita del dueño para cambiar): texto libre sobre personas (Ley 25.326), notas o estrellas de una persona a otra, escrache y ausencias visibles, derrotas individuales visibles, karma canjeable, plata entre jugadores, apuestas y billeteras, precio en tarjetas o mensajes de WhatsApp, feed de publicaciones, chat, geolocalización, menores de 18, torneos/copas, mensajes masivos desde el sistema. Las tablas viejas de partidos abiertos no se resucitan.
- **Excepciones escritas al texto libre sobre personas**: el apodo (`rival_player_cards.nickname`, hasta 18 caracteres), el nombre de pila de un invitado (`rival_matchday_entries.guest_name`, 30 días de retención), el nombre propio de un Fijo (privado y filtrado) y, cuando exista, el nombre de club moderado. CLAUDE.md dice que la única es el nombre de club: está desactualizado desde el 2026-12-11.
- **Reglas de diseño de producto** (decisión 2026-10-29/30): lo positivo es público y lo negativo es privado o no existe; todo es privado por defecto y público solo si el jugador lo elige (opt-in por finalidad); las tablas individuales mostrarán solo la parte de arriba; la IA no nombra jugadores en lo que genera (habla de clubes y resultados); números reales o nada en copy y tarjetas (nunca un número inflado, nunca "te traemos jugadores"); idioma de fútbol, no de app (nunca "XP" ni medallitas infantiles); RIVAL se integra a WhatsApp en lugar de competirle (todo termina en algo lindo para pegar en el grupo). De esto solo existe la tabla del grupo, que es privada: hoy todo es privado.
- **Solo cuenta el partido oficial**: un turno en la grilla de un complejo TurnoGol con resultado confirmado por los dos capitanes o por el encargado. Un partido sin turno vinculado no suma en Tu Carta ni en tablas.
- **Cambios de precio, plata para premios o acuerdos con marcas**: necesitan decisión escrita aparte del dueño.
- **Glosario de Fase 1** manda sobre el README viejo: "Compartir en WhatsApp/IG", "Armar equipos", "Plantel", "Post-partido", "Tu Carta". Lema: "Cada partido cuenta".

## Lo que ya no es así

- El look "Dark Stadium" (fondo casi negro, Barlow Condensed) lo reemplazó "Marino eléctrico" el 2026-12-15: no usaba el logo de RIVAL.
- La zona como lista cerrada de 13 valores (con `RIVAL_ZONES` y CHECK `players_zone_check`) ya no existe desde 2026-11-16 (migración 115); la reemplazó la localidad libre.
- Publicar en el tablón desde la vista con "Mi equipo busca rival / Partido completo" (2026-10-28) lo reemplazó "¿Qué necesitás?" el 2026-11-03.
- La landing de RIVAL (escenas de scroll, "Ya disponible / Próximamente") se descartó el 2026-11-03. Las reglas redactadas para ella quedaron reemplazadas por `/rival/reglas`.
- "Estoy adentro" pasó a "Voy" (2026-11-29); "el tablón" ya no se dice en pantalla (queda en comentarios y en la ruta `/rival/tablon`, que redirige).
- Falta Uno (partidos abiertos de junio) se eliminó con la migración 028; "Falta Uno" no se usa como vocabulario.
- Las escalas de nivel anteriores (la "media", divisiones D, C, B, Nacional, Primera del README, categorías Novena a Selección de la landing) quedaron superadas por la escala de 6 divisiones de Fase 1.
- La Figura votada por el otro equipo (README y decisión 2026-10-29) quedó superada: en Fase 1 hay una sola Figura opcional elegida por quien gestiona, sin votación.
- Los términos "Vestuario", "Pan y queso", "Tercer tiempo", "figurita" y "Que se sepa" del README quedaron superados por el glosario de Fase 1. "Día del Partido" por aviso a la mañana ya no aplica: no hay push desde el 2026-12-01.
- El mercado de pases por temporada lo reemplazó un pase con enfriamiento de 7 días.
- Las sanciones por bajarse propuestas en el benchmark no se adoptaron: bajarse no tiene penalidad.
- Los vetos del 2026-10-21 (nivel numérico, ELO, puntajes, rankings) quedaron parcialmente levantados por la decisión del 2026-10-29; siguen escrache, karma canjeable, dividir la cancha, chat, ausencias visibles y geolocalización.
- Los vetos de la nota de estadísticas de julio 2026 sobre rankings de goles auto-reportados se reemplazaron por la excepción de los goles del capitán; sigue vigente que las stats nunca cambien precio, acceso ni reputación.
- La nota de que `/terminos` y `/privacidad` no mencionaban RIVAL quedó vieja: ambas tienen sección de RIVAL.
- `push-quiet-hours.ts` ya no existe (queda `src/modules/notifications/quiet-hours.ts`) y `src/modules/referrals` es el premio por referidos, no "Pedí tu cancha".
- El Crack del Día ya no es parte de RIVAL.

## No decidido

### Decidido pero no construido (Fase 1, resto del Sprint 3 y Sprint 4)
El Sprint 3 está diseñado y aprobado (2026-12-15, ver "Por qué"); están hechos el estilo, Mis Fijos y Hoy y Canchas. Cambia puntos de la lista de abajo: si dos capitanes no coinciden, nadie define y no cuenta (no pasa al staff); y las 4 pestañas las ve solo quien está en la lista.

Del orden de sprints (decisión 2026-12-11), el código tiene hechos los Sprints 1 y 2. Faltan:
- **Resultado oficial verificado**: solo club oficial, con doble confirmación, inmutable; tope de 2 rondas de disputa y pasa al staff; nunca se aprueba solo por tiempo.
- **Regenerar el link de un Fijo** no existe.
- **Mi Club** (Sprint 3): partido de club oficial (capitán o vice de un club con 5+ miembros activos y turno verificado), nombre único de 3 a 24 caracteres moderado, escudo SVG de 6 formas, 8 tramas, 12 colores, 1 club por usuario, nace FORMING 14 días y pasa a OFFICIAL_ACTIVE con la 5ª cuenta real 18+ (tope 25), dorsales 1..99, "Agente libre" con 7 días de enfriamiento. No hay tablas de clubes.
- **Tu Carta** (Sprint 4): PJ, VIC, FIG y RACHA (semanas ISO consecutivas con al menos un PJ verificado); avatar solo foto de Google o iniciales; escudo y dorsal solo con club oficial, si no "AGENTE LIBRE".
- **Búsquedas**: avisos públicos "Se busca hoy" en `/busquedas/[searchId]` sin nombres ("Postularme"), búsqueda de jugadores o rival solo con turno verificado y WhatsApp verificado ("Buscamos rival" solo lo acepta un capitán de otro club oficial; "Descartar" silencioso; bloqueo mutuo).
- **Moderación de Fase 1**: lista privada de bloqueados y reporte con 5 motivos cerrados (AGGRESSION, NO_SHOW_SEARCH, OFFENSIVE_NAME, WHATSAPP_SPAM, UNDERAGE_SUSPECTED) más check de bloquear. Hoy la moderación del super admin cubre partidos de v1 y fotos, no apodos ni invitados de Fase 1.
- **Reglas del 2026-10-29 sin construir**: nivel numérico, tablas de clubes e individuales, G/E/P del partido oficial, Versus, perfil y figurita públicos, contador del complejo y Diario semanal, partido de la casa, feed agregado sin personas. No existen tablas de clubes, media, perfil público ni generación de texto de IA para RIVAL.

### Propuestas sin decidir
- Todos los números del README (50 y 100 partidos, 3 partidos para un clásico, 90 días, top 10) son propuestas; los umbrales los fija el dueño al abrir cada ola con datos reales.
- Backlog de Fase 1: puente "Solicitar turno fijo" desde la ficha del complejo. Fase 2 (con 2-3 clubes oficiales en el complejo piloto): La Corona, página Estadio, Leyenda, sticker QR y La Tapa. Fase 3 (8+ clubes o 3+ complejos, con revisión legal previa): rankings públicos, zonas, temporadas, perfiles públicos, Prode, Gala y Versus público.
- Ideas del banco este doc (ninguna es compromiso): clásicos automáticos, desafío directo y revancha, rival ideal por emparejamiento, "¿Volverían a jugar?" (guardaría lo negativo como registro sobre personas: requiere asesoría legal), logros, Tu Temporada, racha semanal, tarjetas 9:16 para todo reusando `src/lib/story-image/` y la Placa de `StoryShareDialog.tsx`, página RIVAL del complejo, "Complejo de la zona", "De guardia", QR en la cancha, hinchada, historia del club por IA, Diario de la Zona, Gala, Prode TurnoGol, Desafío de la semana. La comunidad de WhatsApp del complejo la maneja el complejo (TurnoGol muestra el link); la API de Grupos de WhatsApp no sirve según el proveedor, no verificado.
- Roadmap por olas del 2026-10-21 (1.1 a 2): superpuesto y en parte reemplazado por los sprints de Fase 1. Torneos quedó fuera de RIVAL.
- Preguntas abiertas del 2026-11-01 (parcialmente respondidas por Fase 1): quién resuelve resultados distintos, reglas de la Corona (empate, inactividad, desafío), si "Fundador" depende de crear club o jugar, qué se ve de un club oculto.
- **Crack del Día**: jueguito de TurnoGol, fuera de RIVAL desde el 2026-10-30 (adivinar un futbolista en 6 intentos, igual para todos, cambia a medianoche ART, vive en la home junto al buscador de canchas). No está construido; los modos, la grilla y el guardado de racha (cuenta de mayor de 18) son propuesta; el "sin push salvo opt-in" ya no aplica.
- Pendiente técnico de v1: borrar `players.preferred_area` (con migración propia), editar posición y zona en la tarjeta "Tu perfil en RIVAL" de `/configuracion` (hoy solo tiene la foto) y dos métricas de super admin (bajas y entradas del banco) que piden una migración con `left_at` y sello en la promoción.
- Cada ola nueva necesita asesoría legal externa antes de construir; depende de afuera y no se puede comprobar desde el repo.

### Conflicto a resolver
- **Mails**: `/rival/reglas` dice que RIVAL manda "un solo mail, cuando subís del banco a titular", pero v1 sigue mandando cuatro tipos más. Mientras v1 siga prendido el texto publicado no coincide con el código (ver "Problemas de producto").
