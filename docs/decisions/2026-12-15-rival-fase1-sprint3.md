# Decisión: RIVAL Fase 1, Sprint 3 — estilo nuevo, Mis Fijos, Hoy y Canchas, Mi Club y búsquedas

**Fecha:** 2026-12-15. **Decide:** Lazar (founder). Fuente de producto: [`docs/rival/RIVAL-BLUEPRINTS-FASE1.md`](../rival/RIVAL-BLUEPRINTS-FASE1.md) (Blueprints 2C, 5, 6 y la firma oficial de 4A). Pantallas aprobadas: [`docs/rival/maquetas-sprint3/`](../rival/maquetas-sprint3/DECISIONES.md). Sigue a [`2026-12-12-rival-fase1-sprint2.md`](2026-12-12-rival-fase1-sprint2.md) y a [`2026-12-12-revision-legal-rival.md`](2026-12-12-revision-legal-rival.md); ante contradicción con el blueprint, manda esta decisión. Fuera de alcance: todo `RIVAL-FASE-1-5-RETENCION.md`, Tu Carta, perfil, bloqueos y pantalla de moderación (Sprint 4), y torneos.

## Decisión

1. **Estilo "Marino eléctrico"**, con el logo de RIVAL. Reemplaza a Dark Stadium en todas las pantallas completas de RIVAL, también en las de los Sprints 1 y 2 y en la tarjeta 9:16, **antes de que el dueño pruebe**.
2. **Mis Fijos**: tabla del grupo, historial, plantel y ajustes, solo para los miembros. Un admin le pone **nombre propio** al grupo y puede cambiar día y hora sin perder la tabla.
3. **Navegación de 4 pestañas (Hoy, Canchas, Equipos, Perfil) solo para quien está en la lista.** Canchas es el buscador y Mis reservas de hoy, sin modificarlos. Perfil es la Cuenta de hoy hasta el Sprint 4.
4. **Cambios del complejo: solo en pantalla, sin mails**, con "Avisar al grupo" por WhatsApp.
5. **Mi Club** con las 6 reglas y el partido entre clubes. Se programa en este sprint.
6. **Resultado oficial: los dos capitanes.** Si no coinciden, nadie define y no cuenta. El encargado no interviene y el panel no se toca.
7. **Búsquedas** al final del sprint. El tablón de v1 sigue igual; quien está en la lista ve los avisos de los dos juntos.
8. Todo lo nuevo, detrás de `RIVAL_V2_ALLOWLIST`. Ninguna entrega toca la grilla, el panel, los cobros, la caja ni el bot.

Los puntos 1 a 7 los decidió el dueño. Las reglas finas y el plan técnico de abajo son propuesta de la sesión de diseño.

## Enmiendas al blueprint

| Blueprint | Cambia a |
| --- | --- |
| 0.4: Dark Stadium, Barlow Condensed, "prohibido azul" | Marino eléctrico: fondo `#050a17`, verde `#19ff9c`, títulos y números en Archivo 900 itálica (la letra del logo). Enmienda también el punto de Dark Stadium de la decisión del 2026-12-11 |
| 5: selector de complejo arriba a la derecha | Fuera. El complejo se elige al reservar o al armar |
| 5: visitante sin sesión aterriza en la barra nueva | Sin sesión, todo igual que hoy |
| 5A: 5 prioridades de la tarjeta principal | Se suma **"Falta armar la fecha del Fijo"** y, abajo, "Después" con los otros partidos |
| 5A: "Pedí tu cancha" con contacto | Sin contacto de una persona: complejo, localidad, Instagram **del complejo** (opcional) y frecuencia |
| 5B: ante un cambio de la grilla, mail a todos; si achica el formato, pasa gente al banco | Se **deriva al leer** y se muestra qué cambió. No se mueve a nadie ni se tocan los equipos. Sin mails ni jobs |
| 6A: link de invitación del Fijo | Fuera. Al grupo se entra con "Voy" |
| 6B: año de fundación | Fuera |
| 6, reglas 2 y 6: jobs diarios para los plazos | **Sin jobs.** Los 14, 90, 7 y 30 días se derivan al leer y se asientan cuando alguien escribe |
| 4A: después de 2 correcciones decide el encargado | Nadie. Queda "Sin acuerdo", sin resultado oficial, y se puede volver a cargar dentro de los 7 días |
| 2C: WhatsApp verificado del organizador | El organizador escribe su WhatsApp al publicar y acepta mostrarlo a quien acepte (como v1) |
| 2C: división y PJ del postulante, `shareStatsOnSearchApply` | Apodo, foto si tiene y puesto. Nada más hasta el Sprint 4 |
| 2C: al descartado le figura "Cupo cerrado" | "Ese lugar ya no está", el mismo texto para el descartado y el que llegó tarde |
| Regla 9 de RIVAL v1 y `.claude/rules/rival.md`: el único texto libre es el nombre del club | También el **nombre del Fijo**, privado del grupo y con el mismo filtro |
| `.claude/rules/rival.md`: nunca tablas sobre datos auto-reportados; las tablas muestran solo la parte de arriba | Vale para las tablas **públicas**. La del grupo es privada: la ven solo sus miembros, los muestra a todos y usa el marcador que cargó quien armó el partido. La entrega 2 corrige esa regla y la del texto libre |

**Mails.** Las reglas publicadas prometen un solo mail. Con las búsquedas se suman dos: al que aceptaron, porque no tiene otra forma de enterarse, y al organizador con el **primer** postulado de cada aviso. Los manda el worker de mails que ya existe, sin jobs nuevos. **Decidido por el dueño el 2026-12-15:** van los dos por ahora; cuando exista la app nativa pasan a ser notificaciones.

## Reglas donde el blueprint calla

**Tabla del grupo**
- Cuenta una fecha si no está cancelada, su turno está vigente (`verified`) y tiene resultado, o pasaron 48 h desde la hora vigente ("se jugó, sin marcador").
- Cuentan los titulares con cuenta. Los invitados no. Un invitado que reclamó su lugar, sí.
- Con equipos: 3 puntos al que ganó, 1 al empate. "Solo el marcador" y "sin marcador" suman PJ y racha, no puntos ni victorias.
- Racha: fechas seguidas **que cuentan** en las que jugó, desde la última hacia atrás. Se muestra desde 2. Una semana suspendida no la corta.
- La lista muestra a los miembros activos. El que se fue desaparece; si vuelve, vuelve con lo suyo.
- Orden: puntos, victorias, PJ, racha, apodo. Goles: goles, menos PJ, apodo.
- Alcanza a los últimos 12 meses, porque los partidos se purgan a ese plazo.
- Si el complejo marca el turno como ausente o cancelado después, esa fecha deja de contar.

**El Fijo**
- El nombre propio va de 3 a 24 caracteres, sin saltos ni caracteres de control, con el filtro de palabras. Vacío = vuelve al automático.
- **Sin sesión se ve siempre el nombre automático**, también en la vista previa del link. El nombre propio lo ve quien tiene cuenta y el link. El mensaje que el admin manda a su grupo sí lo lleva.
- Cambiar día y hora no toca las fechas ya armadas. Si la persona que creó el Fijo ya tiene otro en ese horario y complejo, se avisa y no se guarda.
- Siempre queda al menos un admin. Si sale el único, hereda el miembro activo más antiguo. Si no queda nadie, el Fijo se archiva.
- Sacar a alguien no es un bloqueo: vuelve si toca "Voy" en una fecha.
- El que vuelve entra como jugador, nunca como admin, aunque haya creado el Fijo.
- Salir o ser sacado no baja a nadie de una fecha ya armada: para eso está "Me bajo".
- Un nombre que no cumple se avisa a privacidad@turnogol.app, que ya figura en las reglas, y TurnoGol lo vuelve al automático. El filtro de palabras no detecta todo.

**Hoy**
- Banda ámbar: un resultado sin cargar, dentro de los 7 días y solo a quien puede cargarlo.
- Tarjeta principal, la primera que exista: (1) el partido más próximo, confirmado o no, propio o de uno de mis Fijos; (2) una reserva online mía sin partido; (3) un Fijo mío sin fecha armada en los próximos 7 días; (4) vacío.
- No busca turnos de la grilla por nombre: gastaría el tope diario.
- Los partidos de v1 de la persona entran en "Después" y abren su pantalla de siempre.

**Cambio de turno**
- Se compara lo que el grupo vio por última vez (hora y cancha) con la reserva vigente.
- "Ya avisé" (quien gestiona) da por visto el cambio para todos. Si el complejo lo mueve otra vez, vuelve a aparecer. Se apaga solo al empezar el partido.
- Si la cancha nueva es de otro formato, el aviso lo dice y el organizador decide.

**Mi Club**
- Nombre único sin distinguir mayúsculas, tildes ni espacios. Siglas de 2 o 3 letras. Colores de la lista cerrada.
- El nombre de un club que no llegó a 5 en 14 días queda libre. El de un club oficial sin nadie se guarda 90 días.
- El cupo del plantel es 25. El oficial que baja de 5 sigue siendo oficial, pero no puede jugar contra otro club hasta volver a 5.
- Espera de 7 días solo al irse de un club **oficial**. Espera de 30 días para fundar: solo quien fundó y se fue, o dejó vencer el suyo.
- Subcapitán con 6 o más; si baja de 6, vuelve a jugador.
- La página del club la ve solo su plantel. Quien tiene el link para fichar ve nombre, escudo y camiseta, sin nombres de personas.
- "Inactivo" (90 días sin resultado oficial) se deriva y en este sprint no se muestra.
- Irse o ser sacado del club también baja de sus partidos que no empezaron. En los que ya empezaron, el lugar y los goles quedan.

**Partido de club**
- Lo arma el capitán o el subcapitán. Cada jugador se anota por su club y cada club tiene la mitad del cupo. Sin invitados, sin banco y sin Armar equipos.
- El link para el otro capitán es distinto del link del partido. Lo acepta un capitán o subcapitán de otro club oficial con 5 o más.
- Se gestiona por rol **vigente**: si cambia el capitán, gestiona el nuevo.
- Oficial: turno vigente, al menos `ceil(formato × 0,6)` cuentas por club (3 en Fútbol 5), y confirmación del otro club. Todo dentro de los 7 días de la hora vigente.
- Confirmar manda el marcador que se vio. Si cambió mientras tanto, no confirma y muestra el nuevo.
- Confirmado, no se edita más.
- Propone un **club**, no una persona: nadie de ese club puede confirmar, aunque cambie de rol o de club. La primera carga es la ronda 1 y cada corrección pasa el turno al otro club. Si después de la segunda corrección tampoco confirman, queda `no_agreement`. Volver a cargar arranca otra vez en la ronda 1, dentro de los 7 días.
- Cambiar el marcador borra los goles cargados que ya no entran en él.
- Si uno de los dos clubes se queda sin nadie antes de confirmar, el partido queda sin resultado oficial.
- Sin sesión se ven el complejo, el día, la hora y "Partido de club". Los nombres de los clubes, con cuenta.
- Cada capitán carga solo los goles de su club. Figura: una, la elige quien propone.

**Búsquedas**
- Publica quien gestiona, con turno vigente, antes de la hora y con lugares libres. Una búsqueda abierta por partido.
- Se cierra sola al llenarse, al empezar, al cancelarse o al perder el turno. Se deriva al leer.
- Pueden abrir el link y postularse también cuentas que no están en la lista. La lista decide quién publica y quién ve la pantalla de avisos.
- Hasta 5 postulaciones pendientes por persona. Retirarse deja volver a postularse; el descartado no puede hacerlo en ese aviso.
- **El aceptado entra al partido, no al Fijo**: no ve la tabla ni el historial.
- El WhatsApp se lee solo con la postulación aceptada, anotado en el partido y antes de la hora.
- Denunciar un aviso: motivos cerrados, los de v1. Con 3 denuncias que cuentan (mismo filtro que v1) el aviso se oculta.

## Plan técnico

Seis entregas **en serie**: comparten `rival-copy.ts`, la pantalla del partido, el export, la retención y `rival_md_release_player`. La migración de cada una se numera sobre `origin/main` al programar y se copia idéntica a `supabase/migrations/`.

**Reglas para todas las migraciones** (las de la 130): solo aditivas; tablas con RLS + FORCE, sin policies y sin permisos para `turnogol_app`; funciones `SECURITY DEFINER` con `SET search_path`, `REVOKE` de PUBLIC/anon/authenticated y `GRANT EXECUTE` solo a las de primer nivel; toda escritura exige `rival_actor()`, carta y cuenta activa, y corta con `pg_trigger_depth() > 0`. Nunca se escribe ni se lockea `bookings` ni `players`, y no hay triggers sobre `bookings`.

**Permisos del worker.** Cada tabla nueva da a `turnogol_worker` `SELECT` y `DELETE`, más `UPDATE` donde la limpieza lo use. Sin eso el export falla para **todos** los jugadores, no solo para los de la lista. Las lecturas nuevas del export van aisladas: si una falla, se registra, el archivo avisa qué parte faltó y el resto sale. Cada tabla nueva entra en `arco-data-export.test.ts`.

**Interruptor.** "Estar en la lista" es siempre `isMatchdayEnabled()` **y** `canCreateAnyMatchday(email)`: flag global prendido y email en la lista. Toda página y acción nueva chequea por su cuenta `isMatchdayEnabled()` y los términos aceptados, porque las acciones se pueden llamar sin pasar por la pantalla.

**Orden de candados, siempre el mismo:** baja de cuenta (compartido) → candados por nombre, en orden alfabético → clubes, en orden de id → Fijos, en orden de id → partidos, en orden de id → búsqueda → postulación.

- Clubes y Fijos se toman con `FOR NO KEY UPDATE`, no con `FOR UPDATE`: insertar un miembro o un lugar toma un candado de clave sobre esa fila por la FK, y `FOR UPDATE` chocaría con él.
- `rival_md_release_player` hoy toma **primero los partidos**. Desde la entrega 2 toma antes los Fijos de la persona, y desde la 4, antes que eso, sus clubes y los de los partidos de club que arma. Se reescribe el orden completo; no alcanza con sumarle pasos al final.
- El borrado de un complejo también toma sus Fijos antes de borrar miembros.
- Cada entrega suma pruebas con dos conexiones a la vez: la baja de cuenta contra cada escritura nueva.

Cuando una entrega redefine una función, parte de su **última** versión en `main` y repite `SET search_path`.

### Entrega 1 — Estilo nuevo (sin migración)

- `stadium.css`: tokens nuevos (tabla en `rival.css` de las maquetas). Se mantienen los nombres `--rs-*` y `.rival-stadium`, así ningún componente cambia por el color.
- `stadium-font.ts`: Archivo 900 itálica en lugar de Barlow Condensed, solo en las pantallas de RIVAL. Es más ancha: revisar cortes con nombres largos.
- Logo en `StadiumRoot` y en las cabeceras, medidor de lugares, pestañas, botones.
- Título del partido: día y hora grandes; complejo y cancha abajo.
- Tarjeta 9:16 (`src/lib/rival-result-image/`): colores, logo y Archivo, que ya está en `story-image/fonts`. Sacar la Barlow solo si nadie más la usa.
- `DESIGN.md`: la sección "Dark Stadium" pasa a "Marino eléctrico".
- Fuera: el tablón y las pantallas de v1 no cambian.
- **Pruebas**: stories con axe, la tarjeta en sus dos modos, regresión visual regenerada y mirada, 390 px en Chrome y WebKit, y teléfono real.

### Entrega 2 — Mis Fijos

**Migración**
- `rival_fijos.name_is_custom boolean NOT NULL DEFAULT false`. El nombre propio va en `name`, así las funciones que ya lo leen no cambian.
- `rival_md_public`: misma firma; sin sesión y con `name_is_custom`, devuelve el nombre automático (día, hora y complejo).
- `rival_fijo_members.member_id uuid NOT NULL DEFAULT gen_random_uuid()`, única: ninguna lectura devuelve `player_id`.
- Lecturas, solo para miembros activos (si no, `rival_not_found`, sin distinguir "no existe"): `rival_fijo_summary`, `rival_fijo_table` (apodo, puntos, PJ, victorias, racha, goles, `is_me`), `rival_fijo_history` (paginada) y `rival_fijo_roster` (apodo, foto, rol, `member_id`).
- Escrituras con el Fijo tomado: `rival_fijo_rename`, `_set_slot`, `_set_role`, `_remove_member` y `_leave`. Releen el rol **después** del candado: dos admins que se sacan a la vez no dejan el grupo sin admin.
- **`rival_md_create` se redefine.** Hoy, si quien creó el Fijo se fue o lo sacaron, al armar otro en el mismo horario la función reusa el grupo y lo vuelve admin. Cambia así: `rival_fijos.creator_left_at timestamptz NULL` se marca cuando el creador sale, es sacado o da de baja la cuenta; el índice único pasa a exigir `creator_left_at IS NULL`; armar de nuevo crea un Fijo **nuevo**. Si el creador sigue en el grupo, reusa el Fijo, lo toma antes de escribir y no le cambia el rol.
- `rival_fijo_table`, `_history` y `_roster` muestran solo a quien aceptó las reglas de la entrega 2 o posteriores (la versión termina en fecha y se compara en la base). El resto no aparece hasta que las acepte, y ahí entra con lo que ya jugó.
- `rival_fijo_set_slot`: el choque con `uq_rival_fijos_creator_slot` devuelve `slot_taken`, no una excepción. Si el nombre es automático, lo recalcula.
- `rival_name_reset(p_kind, p_id)`, solo worker: vuelve un nombre al automático. Se usa a mano hasta la moderación del Sprint 4; el paso va en `docs/operations/`.

**Código**: `fijo.service.ts` y `name-filter.ts` en `src/modules/rival/` (el filtro lo comparte el club; hoy no hay ninguno en el repo), rutas `/rival/equipos` y `/rival/fijos/[id]`, acciones propias. En La cancha, la etiqueta del Fijo se vuelve link y aparece "Ver tabla del grupo", solo a miembros.

**Versión de las reglas**: sube `rival-terms.ts`. Las pantallas de RIVAL comparan la versión de la carta y piden aceptar la nueva antes de escribir (hoy `rival_md_require_card` no mira la versión). Las entregas 3 a 6 reusan esa hoja.

**Pruebas**: creador sacado que arma de nuevo en el mismo horario; admin de un Fijo que manda el `member_id` de otro; quien no aceptó las reglas nuevas no aparece; cada regla de la tabla (empate, solo marcador, 48 h, turno ausente, fecha cancelada, invitado que reclamó, el que se fue y volvió); no miembro y ex miembro no leen nada; carrera de dos admins; herencia; nombre propio que no sale sin sesión ni en la vista previa; ninguna lectura devuelve `player_id`; tiempo de la tabla con un año de fechas.

### Entrega 3 — Hoy y Canchas

**Migración**
- `rival_matchdays.seen_starts_at timestamptz NULL` y `seen_court_id uuid NULL` (sin FK: borrar una cancha no tiene que frenarse por esto).
- Trigger `BEFORE INSERT OR UPDATE OF booking_id ON rival_matchdays`, con `WHEN (NEW.booking_id IS NOT NULL)`, que guarda la hora y la cancha del turno al vincularlo. Va en la tabla de RIVAL, no en `bookings`. El `SET NULL` que dispara el panel al borrar un turno **no lo ejecuta**: la condición lo excluye.
- Los partidos vinculados antes de la migración se completan ahí mismo con su turno vigente.
- `rival_md_change(p_code)`: hora y cancha vistas y vigentes. `rival_md_ack_change(p_code, p_starts_at, p_court_id)`: quien gestiona; solo da por visto lo que esa persona tenía en pantalla (si volvió a cambiar, no).
- `rival_home()`: mis partidos próximos y los de mis Fijos, resultados que puedo cargar, reservas mías sin partido y Fijos sin fecha.
- `rival_venue_requests` (deny-all): `player_id NULL` (se anula con la baja), complejo, localidad, Instagram, frecuencia, fecha. Tope de 3 por día y cuenta, en día argentino, contado en la base.
- `rival_md_release_player` anula el jugador en sus pedidos de cancha.

**Código**
- `GET /api/player/session` y `(player)/layout.tsx` suman `rivalV2` (el interruptor de arriba, calculado en el servidor). `PlayerBottomNav` usa las 4 pestañas nuevas solo con `rivalV2`; si falta o falla, la barra de hoy.
- El selector "Reservar cancha / Mis reservas" lo dibuja `PortalFrame` con `rivalV2`, arriba de `/explorar` y `/mis-reservas`. Esas páginas no se editan.
- Ruta `/rival/hoy`. En RIVAL la barra toma el estilo nuevo; en el portal sigue en vidrio. Se esconde en el partido, Armar, Armar equipos y post-partido.
- Pestaña activa: `/rival`, `/rival/avisos` y `/rival/aviso/…` marcan Hoy; `/rival/fijos/…` y `/rival/club/…`, Equipos.
- En la compu no hay barra de abajo: con `rivalV2`, el encabezado del portal suma Hoy y Equipos.
- Pedido de cancha: guarda y avisa al dueño por el mail de `ops-alerts`, con complejo y localidad, sin datos del jugador. Si el mail falla, el pedido queda guardado.

**Pruebas**: sin lista, sin sesión y con sesión de complejo, la barra y `/explorar` quedan **idénticas** a hoy (snapshot y regresión visual); lista vacía apaga todo; mover dos veces el turno; "Ya avisé" con un cambio en el medio; el panel mueve, cancela y borra turnos vinculados con el **rol real** sin errores; Hoy en cada prioridad.

### Entrega 4 — Mi Club: fundar, fichar y gobernar

**Migración**
- `rival_clubs` (sin `tenant_id`: el club es de los jugadores): nombre, `name_key` normalizada, siglas, forma, trama, dos colores (CHECK contra las listas), `home_tenant_id NULL`, `invite_token`, `invite_paused`, `created_at`, `activated_at`, `name_changed_at`, `visual_changed_at`, `archived_at`, `name_released_at`. Índice único de `name_key` donde `name_released_at IS NULL`.
- `rival_club_members`: id propio, club, jugador, rol, número, `is_founder`, `joined_at`, `left_at`, `left_official`. Únicos parciales con `left_at IS NULL`: un club por jugador, un número por club y un capitán por club.
- **Plazos sin jobs.** `rival_club_state(club)` deriva `forming`, `expired`, `official` o `archived`. Como un índice no puede mirar el reloj, `rival_club_settle(club)` asienta lo vencido (cierra membresías y libera el nombre) y la llaman fundar, fichar y cambiar el nombre antes de escribir. Lo asienta con la fecha en que venció, no con la de ese momento: así la espera de 30 días no se estira. Fundar toma un candado por `name_key`, asienta al que tenga ese nombre si ya venció y recién ahí inserta.
- Las esperas de 7 y 30 días se calculan desde las membresías cerradas.
- Funciones `rival_club_*`: `create`, `mine`, `invite_info` (con sesión, sin personas), `join`, `set_jersey`, `rename`, `set_visual`, `set_role`, `remove`, `leave`, `rotate_invite`. La quinta cuenta activa el club dentro del mismo `join`, con el club tomado.
- `name_key` sale de `translate` + `lower`, como en la 131 (el repo no usa `unaccent`), y saca espacios, puntos y guiones.
- `invite_token` de 32 caracteres al azar.
- `rival_md_release_player`: **borra** las membresías de la persona, pasa la capitanía (subcapitán, si no el más antiguo) y archiva el club si no queda nadie.

**Código**: `club.service.ts`, `club-visual.ts` (listas cerradas) y los componentes de escudo y camiseta (SVG propio, sin dependencias ni archivos subidos; base en `club.py` de las maquetas). Rutas `/rival/club/…`.

**Pruebas**: quinta y sexta altas a la vez; dos fundadores con el mismo nombre; mismo número a la vez; tope de 25; nombre vencido, y archivado a los 89 y 91 días; esperas; capitán que se va, que da de baja su cuenta y último en irse; link rotado y pausado; que ninguna lectura sin ser del plantel devuelva personas.

### Entrega 5 — Partido de club y resultado oficial

**Migración**
- `rival_matchdays.kind` acepta `'club'` (se reemplaza el CHECK por uno más amplio).
- `rival_club_matches`: `matchday_id` PK (CASCADE), `home_club_id`, `away_club_id NULL`, `rival_token`. `rival_matchday_entries.club_id uuid NULL`.
- `rival_club_results`: `matchday_id` PK (CASCADE), marcador, club que propuso, ronda, estado (`pending`, `confirmed`, `no_agreement`), `confirmed_at`, Figura.
- **Para que las funciones viejas no entren a un partido de club:** triggers en las tablas de RIVAL que, con `kind = 'club'`, rechazan (`rival_club_only`) un lugar sin `club_id`, un invitado, un equipo `white`/`bib` y una fila en `rival_matchday_results`. Así `rival_md_join`, `_add_guest`, `_save_teams` y `_save_result` fallan solas.
- **`rival_md_can_manage` devuelve `false` en un partido de club.** No se amplía a los capitanes: `rival_md_team_inputs` la usa, y el capitán de un club leería la división oculta de los jugadores del otro. Quién gestiona un partido de club lo decide una función aparte, `rival_club_match_role`.
- Las funciones que repiten la regla adentro (`rival_md_public`, `_cancel`, `_link_grid`, `_roster`, `_remove_guest`, `_revert_claim`) y las de vincular el turno (`_unlink`, `_link_info`) se revisan una por una para `kind = 'club'`: la que hace falta usa la función nueva y el resto rechaza. Cancelar y desvincular quedan solo para el club local.
- Un lugar de club es siempre titular, con tope por club bajo el candado del partido: no hay banco. `rival_club_match_join` toma su club, confirma que la persona sigue en él y recién después toma el partido. `rival_club_leave`, `_remove` y la baja de cuenta borran el lugar en los partidos que no empezaron.
- Funciones nuevas: `rival_club_match_create`, `_accept` (por `rival_token`, con los dos clubes tomados en orden de id), `_join`, `rival_club_result_propose`, `_confirm(p_home, p_away)` y `_history`.
- `rival_md_release_player`: si quien armó un partido de club futuro da de baja su cuenta, el partido pasa al capitán vigente en lugar de cancelarse. Si el club quedó sin nadie, se cancela.

**Pantallas**: "Partido de Mi Club" en Armar, la pantalla del partido con los dos escudos, resultado, confirmar, sin acuerdo, historial oficial y la tarjeta 9:16 con escudos y sello dorado.

**Pruebas**: cada función vieja, también las de **lectura**, contra un partido de club; salir del club mientras se anota; baja de un capitán contra aceptar y confirmar a la vez; el que propone no puede confirmar, tampoco si cambia de rol; confirmar un marcador viejo; dos confirmaciones a la vez; turno perdido antes de confirmar; menos de 3 cuentas; 7 días; baja de cada capitán en cada estado; que un partido de club no entre en la tabla de ningún Fijo.

### Entrega 6 — Búsquedas

**Migración**
- `rival_searches`: partido, jugadores pedidos, arquero, rival, `published_by`, `consent_at`, `closed_at`, `hidden_at`. Una abierta por partido.
- `rival_search_contacts`: WhatsApp aparte, para poder borrarlo sin tocar el aviso.
- `rival_search_applications`: búsqueda, jugador, club (solo rival), puesto, estado, fechas. Única por búsqueda y jugador.
- `rival_search_reports`: búsqueda, quién denuncia, motivo cerrado, si cuenta.
- Funciones `rival_search_*`: `open` (deriva si sigue abierta), `public` (sin personas), `board`, `apply`, `withdraw`, `decide`, `close`, `contact`, `applicants` y `report`.
- `decide` anota a **otra** persona, así que aplica las guardas al postulante y no solo a quien acepta: candado de baja de los dos en orden de id, carta vigente y cuenta activa. Después toma el partido y vuelve a chequear lugar, arquero, baneo del complejo y turno. Para un rival, toma los clubes **antes** que el partido y confirma que el postulado sigue siendo capitán o subcapitán, que su club es oficial con 5 o más y que el partido todavía no tiene rival: la misma condición que usa el link.
- **El aceptado no entra al Fijo.** `decide` no toca `rival_fijo_members`. Como con el link podría bajarse y volver a tocar "Voy", un trigger en `rival_fijo_members` descarta el alta **nueva** de quien tiene una postulación aceptada en un partido de ese Fijo que todavía no terminó. No afecta a quien ya era miembro.
- `rival_md_release_player`: borra postulaciones, cierra sus avisos, borra su WhatsApp y anula quién denunció.

**Código**: `search.service.ts`; rutas `/rival/avisos` (lista) y `/rival/aviso/[id]` (`noindex`). La lista junta `rival_search_board` y la de v1 en el servidor; v1 no se modifica. Dos tipos nuevos en `rival-mail.service.ts`, con el horario silencioso y la revalidación de siempre.

**Pruebas**: dos aceptados para un lugar; aceptar a quien está dando de baja su cuenta; un rival por link y otro por aviso a la vez; aceptar contra un "Voy" simultáneo; WhatsApp antes, después, bajado y pasada la hora; descartado y tarde ven el mismo texto; el aceptado no lee tabla, historial ni plantel del Fijo, tampoco si se baja y vuelve; baneado del complejo; aviso sin sesión sin ningún dato de personas.

## Datos personales

| Dato nuevo | Quién lo ve | Cuánto dura | Baja de cuenta | Export |
| --- | --- | --- | --- | --- |
| Tabla e historial del Fijo | Miembros activos | Se calcula. 12 meses, con los partidos | Sus lugares se borran | Ya sale por partido |
| Nombre del Fijo | Quien tiene cuenta y el link | Con el Fijo | Queda: es del grupo | Sí |
| Pedido de cancha | TurnoGol | 12 meses | Se anula el jugador | Sí |
| Club, número y rol | El plantel. El apodo y el número, también quien ve un partido del club con cuenta | Con el club. Membresías cerradas, 60 días | Sale del club y se borran sus membresías | Sí |
| Resultado oficial | Quien tiene cuenta y el link | 12 meses después del partido | Salen sus goles y su Figura | Sí |
| Postulación | El organizador: apodo, foto y puesto. Si busca rival, apodo y club | 30 días después del partido | Se borra | Sí |
| WhatsApp del aviso | El aceptado, hasta la hora del partido | Se borra en la limpieza siguiente al partido | Se borra | Sí |
| Denuncia de un aviso | Nadie | Con el partido | Se anula quién la hizo | Sí, las propias |

- **Borrado de un complejo**: los partidos se borran antes que los Fijos, como hoy, y arrastran por CASCADE avisos, postulaciones, partidos y resultados de club. Los clubes no se borran, pero el complejo tampoco se borra de la base (queda anonimizado): hace falta un `UPDATE` que les saque el complejo de local.
- **Limpieza periódica**: suma WhatsApp vencidos, postulaciones, pedidos de cancha, y membresías cerradas hace más de 60 días (la espera más larga es de 30). Un club archivado se borra cuando su nombre ya está libre **y** no le queda ningún partido; antes, el `DELETE` fallaría por la FK todas las semanas.
- Las tablas nuevas entran en la lista declarada de `isolation-app-role.test.ts`, en el export y en la limpieza de los e2e.

### Textos para `/rival/reglas`

Listos para publicar, cada uno con la entrega que lo necesita. Suben la versión de las reglas. `/privacidad` (punto 9) suma la misma información resumida.

**Entrega 2**
- "Cuando te anotás en una fecha de un Fijo, entrás a ese grupo. Los que están en el grupo ven tus puntos, partidos jugados, victorias, racha y goles en la tabla, y los resultados anteriores. Nadie más los ve. La tabla no cuenta derrotas ni ausencias. En los resultados se ven también los goles y la Figura."
- "Podés salir del grupo cuando quieras. Dejás de aparecer en la tabla y, si volvés, aparecés de nuevo con lo que jugaste."
- "El nombre del grupo no puede ser el de una persona ni un insulto. Si ves uno que no cumple, escribinos a privacidad@turnogol.app y lo sacamos."
- Regla 2, en lugar de "Tu apodo es lo único que escribís sobre vos": "Tu apodo es lo único que se publica de lo que escribís sobre vos."
- Fila "Tus Fijos": "El día y la hora, cualquiera que tenga el link. El nombre que le puso el grupo, quien además tenga una cuenta. La tabla, los resultados y el plantel, solo los miembros."

**Entrega 3**
- "Si pedís una cancha, guardamos el complejo, la localidad y tu cuenta durante 12 meses. Lo usamos para decidir a qué complejos escribirles. No les decimos quién lo pidió."

**Entregas 4 y 5**
- "En un club, tu apodo, tu número y tu rol los ven tus compañeros de plantel. Si jugás un partido del club, tu apodo y tu número también los ve quien tenga el link del partido y una cuenta."
- "Se juega en un solo club a la vez. Si te vas o te sacan de un club oficial, esperás 7 días para fichar en otro. Si fundaste un club y te vas, esperás 30 días para fundar otro."
- "Un resultado es oficial cuando lo confirman los dos clubes. Después no se cambia. Si no coinciden, no cuenta."
- "El nombre del club lo ve quien tenga el link y una cuenta. Vale la misma regla que para el nombre del grupo."
- "Si un complejo deja TurnoGol, se borran los partidos que tu club jugó ahí. El club sigue."

**Entrega 6** (reemplaza "Te mandamos un solo mail de RIVAL")
- "Si publicás un aviso, tu WhatsApp lo ve solo quien aceptes, hasta que empiece el partido. Después lo borramos."
- "Si te postulás, el organizador ve tu apodo, tu foto si tenés una y el puesto. Si te postulás con tu club, ve tu apodo y el club. Borramos la postulación 30 días después del partido."
- "Te mandamos mail en tres casos: subiste del banco a titular, te aceptaron en un partido o se postuló el primero a tu aviso."

## Qué toca fuera de RIVAL y por qué es seguro

| Qué | Por qué es seguro |
| --- | --- |
| `GET /api/player/session` y el layout del jugador (E3) | Un campo más, falso por defecto y ante cualquier error |
| `PlayerBottomNav` y `PortalFrame` (E3) | La rama nueva corre solo con `rivalV2`, y hay prueba de que el resto queda idéntico |
| Retención, export y baja de cuenta | Solo sentencias sobre tablas de RIVAL. En la limpieza van separadas: si una falla, las demás corren |
| `rival-mail` (E6) | Dos tipos nuevos en una cola que ya existe |
| Grilla, panel, cobros, caja, bot, `bookings`, v1 | **Nada.** Se leen `bookings` y `courts` dentro de funciones de RIVAL |

Con `RIVAL_V2_ALLOWLIST` vacía nadie ve nada nuevo.

## Cuándo puede probar el dueño

Desde que salga la **entrega 2** (estilo nuevo y tabla del grupo) hay algo completo para un grupo que juega todas las semanas. La 3 lo hace más cómodo.

## Revisión adversarial (2026-12-15)

La hizo un agente con contexto limpio, solo leyendo. Marcó 3 bloqueantes, 8 importantes y 9 menores, todos del plan y ninguno de las decisiones del dueño. Confirmé en el código los tres bloqueantes y la fuga de divisiones del partido de club. Las correcciones ya están en el texto de arriba.

| Encontró | Quedó |
| --- | --- |
| La baja de cuenta toma los partidos primero: podía trabarse con Fijos y clubes | Orden de candados reescrito y pruebas con dos conexiones |
| Un creador sacado del grupo volvía como admin al armar de nuevo (ya pasa en la función de hoy) | `rival_md_create` se redefine en la entrega 2 |
| La tabla mostraba a gente que no aceptó las reglas nuevas | No aparecen hasta aceptar |
| Un capitán podía leer la división oculta de los rivales | Función aparte para partidos de club |
| Sin permiso al worker, el export de datos fallaba para todos | Permisos y lecturas aisladas |

**No se probó nada corriendo**: los candados y los permisos salen de leer el código. La revisión no abrió el blueprint ni las láminas. Las correcciones no tuvieron una segunda revisión, así que cada entrega lleva la suya sobre el código real.

## Pendientes

- **Goles y Figura de los partidos de club en la tarjeta 9:16**: mismas reglas de consentimiento que la tarjeta del Sprint 2. Revisarlo al programar la entrega 5.

- Los de la decisión del Sprint 2 antes de cargar la lista: prueba en dos teléfonos reales, incluida la tarjeta compartida desde Safari.
- Los del dueño en la revisión legal: inscripción de la base ante la AAIP.
- Antes de abrir RIVAL sin lista: pantalla de moderación y bloqueos (Sprint 4), y qué pasa con el tablón de v1.
