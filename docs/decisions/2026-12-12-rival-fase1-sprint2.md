# Decisión: RIVAL Fase 1, Sprint 2 — turno del encargado, Armar equipos y Post-partido

**Fecha:** 2026-12-12. **Decide:** Lazar (founder). Fuente de producto: [`docs/rival/RIVAL-BLUEPRINTS-FASE1.md`](../rival/RIVAL-BLUEPRINTS-FASE1.md) (Blueprints 2B-2, 3, 4 y 5B). Pantallas aprobadas: [`docs/rival/maquetas-sprint2/`](../rival/maquetas-sprint2/DECISIONES.md). Sigue a [`2026-12-11-rival-fase1-sprint1.md`](2026-12-11-rival-fase1-sprint1.md); ante contradicción con el blueprint, manda esta decisión. Fuera de alcance: todo `RIVAL-FASE-1-5-RETENCION.md`.

## Contexto

En el complejo piloto casi todos los turnos entran por WhatsApp y los carga el encargado desde la grilla: nacen sin cuenta de jugador (`bookings.player_id NULL`, `guest_name` obligatorio, `guest_phone` opcional). `rival_md_create` (migración 130) solo vincula una reserva propia, así que esos partidos salen "sin turno vinculado" y nada de lo que necesita turno verificado (Post-partido "Cargado por el equipo", y después Tu Carta y la Tabla del grupo) puede contar.

Datos de campo [FOUNDER, 2026-12-11]: el encargado anota el turno **a nombre del que pidió**; los grupos de todas las semanas están cargados como **turno fijo** (abonado; el worker deja unas 4 fechas futuras en la grilla con `guest_name = contact_name` y `abonado_id`); el teléfono lo carga **a veces**. No hay teléfono verificado del jugador ni número de WhatsApp propio de TurnoGol (decisión [2026-12-01](2026-12-01-fin-de-push-y-avisos-por-whatsapp.md), en construcción y con costo por mensaje).

## Decisión

1. **Vincular por nombre y horario, sin tocar el panel.** El partido busca en la grilla un turno del mismo complejo, a la misma hora y del mismo formato, sin cuenta (o de la propia cuenta), cuyo nombre coincida con el nombre y apellido de la cuenta de quien vincula; si no coincide, la persona escribe "¿A nombre de quién lo anotó el encargado?". Se puede vincular al armar o después desde La cancha, hasta 7 días después de la hora. El encargado no hace nada distinto y la grilla no cambia.
2. **El turno fijo se vincula una vez.** Si la fecha anterior de un Fijo quedó vinculada a un turno con `abonado_id`, la fecha nueva se vincula sola al turno de ese mismo abonado, sin nombre.
3. **Desvincular** ("No es nuestro turno") desde La cancha, para quien gestiona.
4. **Nunca se escribe en `bookings`.** El vínculo vive solo en `rival_matchdays.booking_id`; el turno no gana `player_id`, ni relación con el complejo, ni softbans.
5. **El panel no muestra nada de RIVAL en este sprint** (1H decidido: nada). Las variantes "línea de solo lectura" y "No es de ellos" quedan dibujadas.
6. **Cuestionario de división** (Blueprint 2B-2, textos exactos) se abre solo, una vez, después del primer "Voy", con "Saltar". Al terminar dice "¡Listo!": **la división no se muestra** hasta Tu Carta (Sprint 4).
7. **Armar equipos** (Blueprint 3) para quien gestiona, desde 4 titulares y antes de la hora. Motor en el servidor; nadie ve números.
8. **Post-partido** (Blueprint 4A) desde la hora del partido hasta 7 días después, con corrección hasta 24 h después de la primera carga. **Tarjeta 9:16** (Blueprint 4B) hecha en el servidor con `next/og`; la hoja de compartir **arranca en "Solo marcador"**; con "Con destacados" salen los apodos de goleadores y Figura, **invitados incluidos**.
9. Todo lo nuevo sigue detrás de `RIVAL_V2_ALLOWLIST` (lista vacía = apagado).

## Enmiendas al blueprint

| Blueprint | Cambia a |
| --- | --- |
| 5B: un turno de grilla se asocia solo por email autenticado, link firmado del bot u OTP por WhatsApp | En el piloto, por **nombre + complejo + hora + formato**, sin OTP (no hay número propio de TurnoGol). Mitigaciones: el vínculo no toca `bookings`, se puede deshacer, todas las palabras del nombre tienen que coincidir, hay tope de búsquedas guardado en la base, nunca se muestra el nombre anotado y la respuesta no distingue "no existe" de "ya tiene partido". Buscar por nombre escrito queda para quien está en la lista y los admins de un Fijo (un miembro común del Fijo solo usa la cadena del turno fijo). Antes de abrir RIVAL sin lista, revisar si hace falta un segundo factor. |
| 5B: el turno se asocia "al jugador" | Se asocia **al partido**, no a la cuenta: el turno sigue sin `player_id`. |
| 2B-2: el resultado del cuestionario arma `Tu Carta` con división visible (`PRIMERA C ?`) | Se guardan puesto y división (las respuestas no); la división no se muestra hasta Tu Carta (Sprint 4). "Saltar" no se vuelve a preguntar en este sprint (no hay Perfil todavía). |
| 3A: equipos marcados con ⚪ / 🎽 | En pantalla, anillos blanco y celeste; los emojis quedan solo en el mensaje de WhatsApp. |
| 4A: job a las 48 h que marca `CLOSED_NO_SCORE` | Sin job. "Turno jugado sin marcador" se **deriva al leer** (turno verificado + pasaron 48 h + sin resultado). Lo usan recién Tabla del grupo y Tu Carta. |
| 4A: "Ajustar quiénes vinieron" | Quitar a alguien **borra su lugar** en el acta (sin registro de ausencia), igual que "Me bajo". |
| 4B: el switch arranca en "Marcador + destacados" | Arranca en **"Solo marcador"**. |
| Decisión del 2026-12-11: el nombre de un invitado es texto libre propio | Además puede salir en la tarjeta pública con destacados (decisión del dueño, 2026-12-12). Choca con `.claude/rules/rival.md` ("sin texto libre sobre personas; única excepción: nombre de club") y con que el invitado no aceptó ninguna regla: **va a la revisión legal antes de cargar la lista**, y la anulación del nombre a los 30 días no alcanza a una imagen ya compartida. |
| `.claude/rules/rival.md`: solo cuenta el resultado confirmado por los dos capitanes o por el encargado | "Cargado por el equipo" (lo carga quien gestiona el partido) **cuenta para lo privado del grupo**: Tabla del grupo y Tu Carta. Lo público y lo "oficial" siguen pidiendo doble confirmación (decisión del dueño, 2026-12-12). |
| 5B / Sprint 1: el vínculo es al armar | Se puede vincular **hasta 7 días después de la hora** (la misma ventana del Post-partido), para el grupo que se acuerda después de jugar (decisión del dueño, 2026-12-12). |

## Reglas donde el blueprint calla

**Vínculo**
- Turnos candidatos: mismo complejo; mismo `starts_at` que el partido; `status = 'confirmed'` (o `completed` si ya se jugó); tipo `spontaneous` o `fixed` (nunca bloqueos ni torneos); `player_id` nulo o de quien vincula; misma cantidad por lado que el partido (`courts.format`); sin otro partido abierto (nuevo o de v1).
- Coincidencia de nombre: minúsculas, sin tildes (incluye ü, ñ, ç), solo letras; palabras de 3+ letras. Coincide si **cada** palabra buscada es igual a una palabra del nombre anotado o es su comienzo con 4+ letras ("Nico" ↔ "Nicolás"; "Nico Pérez" ↔ "Nicolás Pérez"; "Juan Pedro Carlos" no matchea "Juan"). Lo escrito tiene tope de 3 palabras y 40 caracteres.
- Primero se prueba con **nombre y apellido de la cuenta** (no con el apodo: lo elige la persona y se cambia cuando quiere). Si no coincide, con lo que escriba la persona.
- El chequeo de nombre corre siempre, también cuando la persona elige cancha (elegir cancha no saltea el nombre).
- Si coinciden dos o más turnos, la persona elige la cancha (se ven cancha y formato, nunca el nombre). Si no coincide ninguno, o el turno ya tiene partido: la misma respuesta, "No encontramos un turno a ese nombre a esa hora".
- Tope: 5 búsquedas por día por persona que no terminen en vínculo (con nombre escrito o sin él), **contadas en la base**, no solo en Redis. Buscar para mostrar y después vincular cuenta una sola vez.
- Quién busca por nombre: quien está en la lista y los admins de un Fijo. Cualquier miembro del Fijo puede armar la fecha, pero para él solo corre la cadena del turno fijo.
- Cadena del turno fijo: aplica todos los filtros de candidato menos el nombre; toma la última fecha del Fijo con turno vinculado (no nulo) por nombre; el turno de ese abonado a la hora nueva tiene que ser uno solo, si no, no vincula; se puede desvincular como cualquier otro, y la hoja de La cancha dice "Se vinculó solo: es el mismo turno fijo de la semana pasada". Si alguien lo desvinculó, la cadena no vuelve a tomar ese abonado hasta que se vincule de nuevo por nombre.
- Ventana: desde que se arma hasta 7 días después de la hora vigente del turno o del partido.
- Desvincular: quien gestiona, en la misma ventana y mientras no haya resultado cargado. El partido vuelve a "Sin turno vinculado" y la lista queda igual.
- Si el complejo mueve el turno, el partido lo sigue (ya pasa hoy); si lo cancela o lo borra, queda "turno cancelado" (ya pasa hoy).

**Equipos**
- Pesos ocultos: los de la escala de divisiones; sin cuestionario, "Saltar" o invitado = 3. El puesto declarado separa defensores, delanteros y arqueros de perfil.
- Al guardar, si los titulares no son los mismos que vio el editor, no se guarda y se avisa quién se bajó y quién subió.
- Con equipos guardados, quien entra de titular (por "Voy", por invitado o subiendo del banco) va al equipo con menos titulares (empate: sin pechera). Así el que sube del banco hereda el lugar del que se bajó. Excepción: un arquero que entra con el otro arco ya ocupado en ese equipo va al otro equipo si la diferencia de tamaños queda en 1 o menos.
- "Mezclar de nuevo" sin tope: con 4 a 6 titulares, mezclando muchas veces se puede intuir quién pesa más. Se acepta: es un juego entre amigos y nunca se muestra un número.
- Se puede volver a armar hasta la hora del partido.

**Post-partido**
- Lo carga quien gestiona: creador o admin del Fijo. Si el creador dio de baja su cuenta, lo carga el admin del Fijo; en un partido suelto, nadie (el marcador cargado queda).
- La ventana usa la hora vigente del turno (si el complejo lo movió, la nueva).
- El acta son los titulares, con su equipo. Los suplentes no tienen equipo ni goles y no cuentan como "jugó".
- No se puede con el partido cancelado ni con el turno cancelado por el complejo. Sin turno vinculado sí, con el sello "Sin cancha verificada".
- Goles por lado ≤ marcador de ese lado, contando "Gol en contra". Una sola Figura, entre los que jugaron (invitados incluidos).
- Si alguien da de baja su cuenta después, sale del acta; el marcador queda.
- Marcador visible para cualquiera con el link; goles y Figura, para cualquier cuenta con sesión y el link (igual que hoy el plantel).
- Un partido que ya empezó **no se cancela** cuando su creador da de baja la cuenta (hoy la 130 lo cancela): se queda con su resultado.

## Plan técnico

Tres entregas en serie, una sesión cada una, con su propia migración aditiva (inerte hasta que el código la llame con la lista cargada). El número de cada migración se calcula sobre `origin/main` al programar (`git fetch origin && git show origin/main:src/shared/db/migrations --name-only | tail -3`) y se copia idéntica a `supabase/migrations/20260424<NNN en 6 dígitos>_nombre.sql`. Mismo régimen que la 130: tablas nuevas con RLS + FORCE sin policies y cero permisos para `turnogol_app`; funciones `SECURITY DEFINER` con `SET search_path`, `REVOKE` de PUBLIC/anon/authenticated y `GRANT EXECUTE` solo a lo de primer nivel; mismo orden de candados (baja de cuenta compartido → creador si crea → fila del partido `FOR UPDATE`); nunca se lockea una fila de `bookings` ni de `players`.

### Entrega 1 — Vincular el turno del encargado

**Migración**
- `rival_matchdays.booking_link_source text NULL` con CHECK `IN ('own','grid','fijo')` (NULL en las filas viejas = propia).
- Tabla `rival_link_attempts` (deny-all): `player_id`, `day date` (día ART), `count int`, PK (`player_id`, `day`). La escribe solo `rival_md_link_grid`; la purga el wipe de retención a los 30 días.
- `rival_md_link_grid(p_code text, p_court_id uuid, p_name text, p_commit boolean) RETURNS TABLE (outcome text, court_id uuid, court_name text, format int)`, con `#variable_conflict use_column` (las columnas de salida chocan con las de `courts`):
  - exige sesión, carta y no baneado; lockea el partido; solo quien gestiona; partido abierto, sin turno vigente, dentro de la ventana;
  - `p_name` con tope de 3 palabras y 40 caracteres; la coincidencia de nombre en SQL (`translate` + `regexp_split_to_table`, sin depender de `unaccent`);
  - `p_name NULL` = nombre y apellido de la cuenta; `p_court_id` solo elige entre los que ya coinciden;
  - `outcome` hacia afuera: `linked`, `choose` (solo cancha y formato), `not_found` (incluye "ya tiene partido"); `p_commit = false` busca sin escribir el vínculo, para la tarjeta "Encontramos tu turno";
  - cuenta el intento en `rival_link_attempts` si no termina en `linked` y corta con `rival_link_limit` al llegar a 5 en el día; la búsqueda y el vínculo del mismo turno cuentan una vez;
  - antes del nombre, la cadena del Fijo (reglas de arriba), `booking_link_source = 'fijo'`;
  - el `UPDATE` del vínculo va en un sub-bloque con `EXCEPTION WHEN unique_violation` (otro partido vinculó el mismo turno, índice `uq_rival_matchdays_open_booking`) `OR foreign_key_violation` (el panel borró el turno mientras tanto) → `not_found`; se repite el chequeo de v1 (`rival_matches` abierto con ese `booking_id`), que en la práctica solo importa para turnos propios.
- `rival_md_unlink(p_code text)`: quien gestiona, en la ventana y sin resultado cargado; `booking_id = NULL`, `booking_linked = false`, `booking_link_source = NULL`.
- `rival_md_create` no cambia: el alta con turno de grilla es "crear sin turno + `rival_md_link_grid`" en la misma transacción (`withPlayerContext`).

**Servicio y acciones** (`src/modules/rival/matchday.service.ts`, `src/app/(player)/rival/matchday-actions.ts`): `findGridBooking` (`p_commit = false`), `linkGridBooking`, `unlinkBooking`. Con `p_name`, la acción exige `canCreateAnyMatchday(email)` o ser admin del Fijo. Además de la tabla de intentos, política `rivalLinkGuess` en `src/shared/rate-limit/policies.ts` (`keyBy: 'player'`, `failMode: 'closed'`) como primer filtro. `p_name` nunca se loguea ni va a Sentry ni a breadcrumbs.

**Datos personales**: `rival_link_attempts` (solo un conteo por día, sin nombres) entra en el wipe de retención (30 días), en el export y en la lista declarada de `tests/integration/isolation-app-role.test.ts`.

**Pantallas**: Armar (`ArmarForm.tsx`, `ArmarSections.tsx`: tarjeta "Encontramos tu turno", campo de nombre, elegir cancha, "Crear partido sin turno"); La cancha (`MatchdaySections.tsx`: "Vincular turno" en `ManageBar`, hoja de vincular, estado "Turno reservado ›" con la hoja de desvincular). Copias en `rival-copy.ts`.

**Riesgo principal y su prueba obligatoria**: hoy un turno vinculado a un partido nuevo es casi siempre una reserva online. Con esta entrega pasan a estar vinculados turnos fijos y turnos cargados a mano, que el panel **borra** (`cancelAbonado` en `abonado.service.ts`, `releaseBlockBooking`) con el rol `turnogol_app`. El `ON DELETE SET NULL` de `rival_matchdays.booking_id` tiene que correr aunque la app no tenga permisos sobre esa tabla (Postgres ejecuta la acción referencial como dueño de la tabla y sin FORCE RLS, pero hay que medirlo). Test de integración con el **rol real** (`isolation-app-role`): cancelar un turno fijo con fechas vinculadas desde `cancelAbonado` y borrar un turno manual vinculado: el panel no falla y el partido queda "turno cancelado". Si falla, la entrega no sale.

**Tests**: coincidencias de nombre (igual, prefijo, tildes, todas las palabras, relleno de nombres que no matchea, tope de palabras); `p_court_id` no saltea el nombre; dos canchas; turno con `player_id` ajeno; otro complejo; otra hora; otro formato; turno cancelado; turno con partido de v1; carrera de dos vínculos al mismo turno (uno `linked`, el otro `not_found`); vínculo contra un borrado del panel en otra transacción (`not_found`, sin 500); cadena del Fijo (con abonado con cuenta ajena no vincula; dos turnos del abonado a la hora no vincula; tras desvincular no vuelve); desvincular; vincular después de la hora y después de 7 días; que ninguna salida, incluidas las de error, incluya `guest_name`; tope de intentos en la base.

**Fuera de RIVAL**: nada se escribe; se leen `bookings`, `courts`, `abonados` y `players` (nombre del actor) dentro de funciones DEFINER. El chequeo de FK al vincular toma un `FOR KEY SHARE` sobre el turno durante la transacción: un borrado del panel en ese instante espera milisegundos, como ya pasa con el alta con reserva propia.

**Bloqueo cruzado posible (muy poco probable)**: `rival_md_release_player` lockea los partidos en orden de id y un `cancelAbonado` de varias fechas vinculadas los toma (por el `SET NULL`) en el orden de borrado. Si coinciden en el mismo segundo, Postgres aborta uno; si es el panel, el encargado ve un error y reintenta. Test de dos transacciones que lo documente; si sale fácil, que `release_player` tome primero los partidos en el mismo orden que el borrado.

### Entrega 2 — Cuestionario y Armar equipos

**Migración**
- `rival_player_cards` + `position text NULL` (CHECK `goalkeeper|defender|midfielder|forward`), `division text NULL` (CHECK `amateur|primera_d|primera_c|b_metro|nacional|primera`), `profile_source text NULL` (`questionnaire|skipped`), `profile_set_at timestamptz NULL`. Las respuestas no se guardan.
- `rival_card_set_profile(p_position text, p_q1 int, p_q2 int, p_q3 int)` (cada respuesta validada en 1..3) y `rival_card_skip_profile(p_role text)`: calculan la división en SQL (3 → `amateur`, 4–5 → `primera_d`, 6–7 → `primera_c`, 8–9 → `b_metro`; techo `b_metro`); devuelven `void` (nada de puntos ni pesos hacia afuera).
- `rival_matchday_entries.team text NULL` (CHECK `white|bib`); `rival_matchdays.teams_saved_at timestamptz NULL`, `teams_manual boolean NOT NULL DEFAULT false`.
- `rival_md_team_inputs(p_code)`: solo quien gestiona; titulares con peso (1–6) y puesto. La lee el servidor; **nunca viaja al navegador**.
- `rival_md_save_teams(p_code, p_white uuid[], p_bib uuid[], p_manual boolean) RETURNS TABLE (outcome text, ...)`: lock del partido; quien gestiona; abierto, antes de la hora, ≥ 4 titulares; disjuntos, diferencia ≤ 1, ≤ 1 arquero por lado si hay 2. Si `white ∪ bib` no son los titulares actuales **no tira excepción**: devuelve `outcome = 'stale'` con los titulares actuales (un `RAISE` deja la transacción abortada y no se pueden leer los frescos). Los arrays se pasan como `ARRAY[...]::uuid[]` (ver `canteen-sale.service.ts`: `${ids}::uuid[]` se rompe con postgres-js).
- `rival_md_teams(p_code)`: equipo por lugar y `teams_saved_at` (con sesión, como `rival_md_roster`). Función nueva en vez de cambiar la firma de `rival_md_roster`.
- Trigger `BEFORE INSERT OR UPDATE OF status ON rival_matchday_entries` con condición `NEW.status = 'starter' AND NEW.team IS NULL AND (TG_OP = 'INSERT' OR OLD.status <> 'starter')`, si el partido tiene `teams_saved_at`: asigna el equipo con menos titulares, con la excepción del arquero de las reglas. Cubre "Voy", invitados y el ascenso de `rival_md_settle` sin redefinir funciones de la 130 (el reclamo de invitado no lo dispara ni lo necesita: la fila ya tiene equipo). La función del trigger lleva `SET search_path`, `REVOKE EXECUTE` y no llama a ninguna `rival_md_*` (cortan con `pg_trigger_depth() > 0`); el partido ya viene lockeado por quien escribe.

**Motor** `src/modules/rival/team-balance.ts` (TS puro, sin DB): búsqueda exhaustiva hasta 16 titulares y búsqueda local con semilla para más (hasta 26); ficha fantasma de peso 3 si son impares; costo del blueprint (`100·Δpeso + 15·ΔDEF + 15·ΔDEL + 10·ΔARQ de perfil`); "Mezclar de nuevo" elige otra partición con costo ≤ mínimo + 25 distinta de la actual y de su espejo. Devuelve solo listas de ids.

**Pantallas**: hoja del cuestionario (después del primer "Voy" si `profile_set_at` es nulo, una sola vez por cuenta); `ManageBar` con "Armar equipos"; editor a pantalla entera (cancha y lista, tocar dos, "Mezclar de nuevo", "⇅ Pecheras", "Volver a equilibrar"); hoja "Pasar equipos por WhatsApp" (`matchday-share.ts`, sin precios); anillos y píldora "Jugás con / sin pechera" en La cancha.

**Tests**: motor (tamaños, 2 arqueros separados, impares, determinismo con semilla, que no exporte pesos); `save_teams` con `stale`; respuestas del cuestionario fuera de rango; herencia (incluido el arquero) al subir del banco y al entrar a un hueco; permisos (no gestor, después de la hora); export con puesto y división; `rival_md_release_player` borra la carta con lo nuevo.

### Entrega 3 — Post-partido y tarjeta 9:16

**Migración**
- Tabla `rival_matchday_results` (sin `tenant_id`, deny-all como la 130): `matchday_id` PK FK `ON DELETE CASCADE`, `white_score` y `bib_score` smallint 0–99, `split boolean` (false = "Guardar solo el marcador"), `own_goals_white` y `own_goals_bib` smallint, `figura_entry_id` FK a `rival_matchday_entries ON DELETE SET NULL`, `saved_by` FK a `players`, `first_saved_at`, `updated_at`. `GRANT` de lectura al worker solo para el export y los tests (las acciones referenciales corren como dueño de la tabla, no necesitan permisos).
- `rival_matchday_entries.goals smallint NOT NULL DEFAULT 0` (CHECK 0–99).
- `rival_md_save_result(p_code, p_white_score, p_bib_score, p_split, p_white uuid[], p_bib uuid[], p_removed uuid[], p_goal_entries uuid[], p_goal_counts int[], p_own_white, p_own_bib, p_figura uuid) RETURNS TABLE (outcome text, ...)`: lock del partido; quien gestiona (creador, o admin del Fijo si el creador se dio de baja); no cancelado y turno no `lost`; hora vigente (`rival_md_booking_state`) `≤ now() <` hora vigente + 7 días; si ya hay resultado, `now() < first_saved_at + 24 h`. Cada id tiene que ser un titular actual: si no, `outcome = 'stale'` con el plantel actual (como `save_teams`). Goles en dos arrays paralelos (no `jsonb`: doble codificación con postgres-js y errores crudos 22003); valida rangos y topes en SQL con errores `rival_*`. Borra `p_removed`, escribe equipos finales y goles. Nunca llama a `rival_md_settle`.
- `rival_md_result(p_code)`: marcador, `split` y sello para cualquiera; goleadores y Figura solo con sesión.
- Redefinir `rival_md_release_player` (130, solo el worker) con `CREATE OR REPLACE` repitiendo `SET search_path`, misma firma: (a) cancela solo los partidos del creador cuya hora vigente es futura: uno jugado se queda con su resultado; (b) en partidos que ya empezaron borra el lugar de la persona pero **no llama a `rival_md_settle`** (nadie sube del banco a un acta cerrada). `rival_md_settle` no se toca: los demás caminos que la llaman ya cortan con `rival_expired` pasada la hora. Es el único cambio a una función existente del sprint. Test: baja del creador con resultado guardado (marcador sigue público, Figura nula si era él, nadie sube) y con el turno movido hacia adelante.

**Tarjeta**: `src/lib/rival-result-image/` con el patrón de `src/lib/story-image/render.tsx` (fuentes leídas con `fs`, buffer completo antes de responder). Fuente nueva `barlow-condensed-latin-800-normal.woff` (`@fontsource`, mismo procedimiento y tabla de `FONTS.md`); Inter 600 ya está. Rutas `src/app/api/public/rival/tarjeta/[code]/solo/route.ts` (sin sesión, cacheable un rato) y `.../destacados/route.ts` (exige sesión y resultado; `Cache-Control: private, no-store` y `Vary: Cookie`): el modo va en la ruta para que ningún CDN sirva la versión con nombres a quien no tiene sesión. Política de rate limit por IP para las dos (como `publicStory`): dibujar con `next/og` gasta CPU. Textos saneados al subconjunto latino (como `buildStoryModel`). Hoja de compartir con la precarga del archivo y `canShareFile` de `StoryShareDialog.tsx` (el `navigator.share` tiene que salir del toque, iOS).

**Datos personales**: export (`src/app/api/player/data-export/route.ts`) suma goles propios y veces Figura; el wipe por complejo y la purga a 12 meses caen por CASCADE desde `rival_matchdays`; seeds limpian la tabla nueva; `isolation-app-role.test.ts` declara la tabla nueva.

**Tests**: ventana de 7 días (con hora vigente) y de 24 h; topes de goles; Figura válida; "solo marcador"; turno `lost` y partido cancelado; `stale` si cambió el plantel; baja de cuenta con resultado guardado (el acta pierde la fila, la Figura queda nula, nadie sube del banco, el partido no se cancela); wipe por complejo con resultado y Figura; tarjeta: 200 con PNG en los dos modos, destacados sin sesión rechazado, sin precio en ningún caso.

### Qué toca fuera de RIVAL y por qué es seguro

- **Grilla, cobros, caja, bot y v1: nada.** Ninguna función nueva escribe `bookings`, `abonados`, `players` ni tablas de v1.
- Lo único que cambia para el panel es que más turnos suyos quedan referenciados por `rival_matchdays.booking_id` (entrega 1): cubierto por el test obligatorio con el rol real.
- Todo se apaga vaciando `RIVAL_V2_ALLOWLIST`; las migraciones son inertes sin código que las llame.

## Revisión adversarial (2026-12-12)

El plan pasó por `sonnet-adversarial-reviewer` con contexto limpio antes de cerrarse. Todo lo que encontró quedó incorporado arriba: el nombre que matcheaba con una sola palabra y se podía rellenar, el apodo como llave cambiante, el tope solo en Redis, "ya tiene partido" distinguible de "no existe", la mitigación "solo arma la lista" (era falsa para miembros de un Fijo), la cadena del turno fijo sin filtros, el 409 con `RAISE` que abortaba la transacción, `jsonb` y `::uuid[]`, el `foreign_key_violation` en la carrera con el panel, el trigger que decía cubrir el reclamo, la baja de cuenta que cancelaba partidos ya jugados (se arregla en `release_player`, no en `settle`), el CDN y el rate limit de la tarjeta, y el rango de las respuestas del cuestionario. Confirmó, sin ejecutarlo, que el `SET NULL` corre como dueño de la tabla y no depende de los permisos del panel (evidencia: `099_rival_v1.sql`, `rival_is_internal_write`); el test con el rol real sigue siendo obligatorio porque el del Sprint 1 borra como superusuario.

## Ajustes al programar (entrega 1, 2026-12-12)

Acordados con la sesión que orquesta al programar la entrega 1.

1. **Buscar antes de armar: `rival_md_find_grid(p_tenant_id, p_starts_at, p_fijo_id, p_name, p_in_list)`.** La tarjeta "Encontramos tu turno" (1A) aparece antes de que exista el partido y `rival_md_link_grid` necesita uno. Es la gemela de solo lectura: exige lo mismo que `link_grid` (sesión, carta aceptada, no baneado), complejo existente (`rival_tenant_unavailable`) y la ventana de armar de `rival_md_create` (después de ahora y hasta 60 días), con los mismos candidatos, la cadena del Fijo y el tope. Devuelve `outcome`, cancha y formato, más `link_source` (`own`, `grid` o `fijo`: por qué coincide, para el motivo de la tarjeta) y `by_name` (si se ofrece el campo de nombre). Nunca `guest_name` ni otro dato del turno, tampoco en errores; "ya tiene partido" sigue siendo `not_found`.
2. **`p_in_list` en `find_grid`, `link_grid` y `link_info`.** La lista vive en `RIVAL_V2_ALLOWLIST`, que la base no ve: la action la calcula siempre con el email de la sesión (`canCreateAnyMatchday`), nunca con un dato del cliente, y la base decide "busca por nombre = en la lista o admin del Fijo". Test: `tests/unit/matchday-actions-lista.test.ts` (lista vacía, miembro de un Fijo fuera de la lista, dato del cliente ignorado).
3. **Cadena del Fijo: la fecha anterior inmediata que no esté cancelada.** Si esa fecha quedó sin turno (por ejemplo, porque la desvincularon), no encadena: así "tras desvincular no vuelve" sin guardar estado. Una fecha cancelada no es origen (un vínculo equivocado que se canceló en vez de desvincularse no se propaga) y una semana suspendida no corta la cadena. Costo: una fecha armada sin vincular corta la cadena hasta que se vincule de nuevo por nombre.
4. **Fuera de los candidatos, como en el plan:** el turno con un partido de v1 abierto y el turno de otra cuenta.
5. **Tope de intentos.** Cuentan `find_grid` y `link_grid`, en la misma tabla. `rival_link_attempts.found_bookings` guarda los turnos que mostró la última búsqueda contada: confirmar uno de esos (el vínculo al crear desde Armar o "Es este, vincular") no vuelve a contar, aunque el conteo ya esté en 5; cualquier otro nombre o turno sí, y en 5 corta. En el tope, una confirmación que no da con esos turnos responde "no lo encontramos" y gasta la confirmación pendiente, sin error: con un error la transacción se deshacía, el intento no quedaba anotado y se podían probar nombres sin límite (revisión adversarial del código, 2026-12-12).
6. **Armar vincula solo lo que la persona vio en la tarjeta** y busca recién al elegir la hora (o el Fijo): cambiar complejo o día no gasta búsquedas. Sin la tarjeta (todavía buscando, o primera vez sin apodo) se arma sin turno y se vincula desde La cancha.

## Ajustes al programar (entrega 2, 2026-12-13)

Migración 133, sin tablas nuevas. Lo que la decisión no decía y se resolvió al programar:

1. **Cuándo se abre el cuestionario:** después de un "Voy" que anota de verdad (`rival_md_join` con `joined = true`), también el que sale de la vuelta del login y de la hoja de apodo, si la cuenta nunca respondió ni salteó (`rival_card_profile_pending()`, función nueva). No se abre al armar un partido ni al reclamar un lugar de invitado: quien arma y juega lo ve en su primer "Voy" a otro partido.
2. **Cerrar la hoja es "Saltar"** (como el blueprint). "Saltar" guarda arquero si se anotó de arquero, si no mediocampista, y `primera_c`. Si después llega un cuestionario completo (otra pestaña), le gana a "Saltar"; un cuestionario completo no se pisa con nada en este sprint.
3. **Guardar equipos con el turno cancelado por el complejo** da `rival_booking_lost`, como anotarse. Con menos de 4 titulares, error nuevo `rival_teams_too_few`.
4. **"Cambió la lista" (2I):** la base devuelve `stale` y no escribe. El servidor acomoda los equipos del editor a los titulares de ahora (los que se fueron salen, cada nuevo entra al equipo más corto, con la misma excepción del arquero que el trigger) y el editor los muestra con el aviso; se guarda recién con otro toque. El aviso dice "entró" y no "subió del banco": no se distingue si entró por el banco, por "Voy" o como invitado.
5. **El editor arranca de los equipos guardados** si todos los titulares tienen uno; si no, pide los más parejos. "⇅ Pecheras" no cambia el sello ("Equipos parejos" o "Editado a mano"). Con impares, tocar el lugar libre del equipo corto cruza al marcado.
6. **"Mezclar de nuevo":** la semilla la pone el servidor. Si ninguna otra mezcla queda dentro de mínimo + 25, va a la siguiente más pareja. Con más de 16 fichas, búsqueda local con 400 reinicios (mismo resultado con la misma semilla).
7. **La cancha con equipos:** sin pechera arriba y con pechera abajo; sin sesión no se ven equipos (como el plantel). En Lista, el equipo va en cada fila.
8. **`rival_md_can_manage(matchday, actor)`:** la regla "creador o admin activo del Fijo" en un helper sin EXECUTE para nadie; las funciones de la 130 y la 131 no se tocaron.

Decidido por el dueño el 2026-12-13, sobre el PR #736:

9. **Cerrar el editor con cambios sin guardar pregunta antes** (Escape, tocar afuera o "Cancelar"): "¿Descartar los cambios?" con "Sí, descartar" y "Volver" (el foco arranca en "Volver"), como el aviso de descartar de la caja. Cambio es que los equipos de ahora no sean los que abrió el editor (los guardados o la primera mezcla del motor), sin importar el orden; "⇅ Pecheras" también cuenta. Sin cambios, cierra directo.
10. **Cerrar el cuestionario = "Saltar"**, sin cambios (punto 2).
11. **Equipos desparejos después de bajas:** si quedan dos titulares o más de diferencia entre los lados (se bajaron del mismo lado y no había banco), el editor saca "Equipos parejos" y muestra "Equipos desparejos" con "Volver a equilibrar", y quien gestiona ve en La cancha "Cambió la lista. Rearmá los equipos." con "Armar equipos" resaltado. Los demás no ven el aviso. Se calcula al mostrar (`teamsUneven`), sin columna nueva.

## Ajustes al programar (entrega 3, 2026-12-14)

Migración 134. Lo que la decisión no decía, o lo que cambió por la revisión legal (que manda sobre este documento):

1. **El marcador también va solo con sesión.** Las reglas publicadas dicen "link y una cuenta" para ver el resultado. Por eso `rival_md_result` no devuelve filas sin sesión y las dos rutas de la tarjeta (`/solo` y `/destacados`) exigen jugador con sesión y términos aceptados, con `private, no-store` y `Vary: Cookie`. Viven en `src/app/api/player/rival/tarjeta/[code]/…` (no en `/api/public`) y el tope (`rivalCard`, 20 por minuto) es por cuenta, no por IP. Sin sesión, La cancha sigue diciendo "Este partido ya se jugó.".
2. **La tarjeta nunca muestra los goles en contra** (ni el número): solo goleadores con su cantidad ("Nico 2"), los tres primeros por lado y "+N". El invitado sin cuenta sale "Invitado"; sin fotos, sin logo, sin precio. Con "Solo marcador" no lleva ni un nombre.
3. **"Guardar solo el marcador" (`split = false`)**: se guarda el marcador sin equipos ni goles (todos los que jugaron van del mismo lado en la base); la Figura sí se puede elegir. La tarjeta no lleva "Sin pechera / Con pechera". Con equipos guardados antes del partido, el editor la ofrece solo si un equipo queda vacío al ajustar quiénes vinieron (ver punto 11).
4. **Corregir exige las dos ventanas**: menos de 24 h desde la primera carga **y** menos de 7 días desde la hora vigente.
5. **Quitar a alguien del acta ("Ajustar quiénes vinieron") es definitivo**, como "Me bajo": borra su lugar y una corrección posterior no lo devuelve.
6. **Comparte cualquiera con sesión** que llegue por el link (igual que ve goles y Figura); corregir, solo quien gestiona.
7. **En el editor**, bajar un marcador por debajo de los goles cargados los descarga desde el último; cambiar a alguien de equipo borra sus goles. La base vuelve a validar todo (`rival_goals_over`, `rival_figura_invalid`, `rival_invalid_input`).
8. **El export ARCO** suma, por partido, los goles propios y si fue Figura, y los marcadores que la persona cargó (sin personas). Los goles de un invitado no van al export de quien lo anotó.

Decidido por el dueño el 2026-12-14, sobre el PR #738:

9. **Guardar el resultado pide lo mismo que "Voy"**: carta aceptada y cuenta activa (`rival_welcome_required` / `rival_banned`) y sin baneo puesto por el complejo (`rival_banned`, mismo texto). Va en la migración 135 (redefine solo `rival_md_save_result`): la 134 ya estaba en `main` cuando se decidió, y una migración aplicada no se edita.
10. **Tarjeta sin goleadores ni Figura**: el recuadro se achica y el marcador queda en el centro de la tarjeta, sin hueco abajo.
11. **Con equipos guardados, si un equipo queda vacío** al ajustar quiénes vinieron, aparece "Guardar solo el marcador" y el error lo nombra.

## Pendientes antes de cargar la lista

- Revisión legal del texto de reglas: suma que el apodo de goleadores y Figura, y el nombre de un invitado, pueden salir en la tarjeta que comparte el grupo; y que el nombre con el que el complejo anotó el turno se usa para encontrarlo.
- Las tres entregas en producción y probadas en dos teléfonos (iPhone y Android), incluida la tarjeta compartida desde Safari.
