# RIVAL Fase 1, Sprint 4: Tu Carta, bloquear, denunciar y moderar

**Estado:** pantallas y decisiones aprobadas por el dueño el 2026-12-22. Las reglas finas y el plan técnico son propuesta de la sesión de diseño, corregida con una revisión adversarial (al final). Los textos legales los aprueba el dueño en cada PR. Lo que se construye pasa a `docs/producto/rival.md` en cada entrega, y la última saca esta carpeta del árbol. **Decide:** el dueño. Parte del Blueprint 7 (`RIVAL-BLUEPRINTS-FASE1.md`, en el commit `30861d346`) y de `docs/producto/rival.md`. Verificado contra `main` en `78a4ca1ee` (última migración: 143).

**Avance al 2026-12-26:** están construidas las entregas 1 (migraciones 144 y 147) y 2 (145) y, de la 3, suspender (146). Faltan sacar a alguien de un partido y cambiar el link de un partido. Cómo quedó lo construido lo dice `docs/producto/rival.md`, que manda sobre este plan.

Láminas: `tanda-1.png` (Tu Carta, 1A a 1G y las dos imágenes para compartir) y `tanda-2.png` (moderación, 2A a 2I). Personas, clubes y complejos inventados.

## Qué se construye

| Entrega | Qué trae | Láminas |
| --- | --- | --- |
| 1. Tu Carta | Pestaña Perfil con la Carta, editar apodo y puesto, imagen 9:16, partidos jugados del postulado | 1A a 1G |
| 2. Bloquear, denunciar y revisar | Menú en cada persona, denuncias, lista de bloqueados, pantalla de revisión en el super admin, apodo sacado | 2A a 2E, 2H, 2I (sin el botón de suspender) |
| 3. Suspender, sacar del partido y cambiar el link | Suspensión solo de RIVAL, sacar a alguien de un partido suelto o de Fijo, link nuevo | 2A, 2F, 2G, 2I |

En serie, una sesión y un PR por entrega. Todo detrás de `isMatchdayEnabled()`. No se toca grilla, panel del complejo, cobros, caja, bot ni `bookings`. En v1 se suma un chequeo de bloqueo y de suspensión en la capa de la app; para quien no tiene ninguno de los dos, v1 queda idéntico.

## Decisiones del dueño (2026-12-22)

1. **Pantallas**: van como están en las láminas.
2. **División**: no se muestra en la Carta ni en la imagen. Sale de tres preguntas que contesta cada uno y sirve para armar equipos parejos; si se luce, se contesta para arriba. Se puede sumar cuando se gane jugando.
3. **Foto al compartir**: sale de entrada si la persona tiene una, y se puede apagar en la misma hoja. La vista previa muestra exactamente lo que se comparte. Es la única excepción a "sin fotos en la tarjeta" (revisión legal del 2026-12-12): la foto propia, en la imagen propia, compartida por su dueño. La tarjeta de un resultado sigue sin fotos. Sin foto cargada, no hay interruptor y sale la inicial.
4. **Marco "Fundador"**: cuando RIVAL se abra a gente real, no en este sprint.

## Enmiendas al blueprint 7

| Blueprint | Cambia a |
| --- | --- |
| Métricas de siempre | Últimos 12 meses: los partidos se borran a ese plazo. No se crea un registro aparte |
| Interruptor para mostrar división y partidos al postularse, prendido | Sin interruptor. Se muestra cuántos partidos jugó y se avisa antes de postularse. La división, nunca |
| Celular verificado por WhatsApp y recordatorios de post-partido por mail | Fuera: "poco mail", y el bot es del complejo |
| Regenerar el link de un Fijo | Un Fijo no tiene link propio (2026-12-15): se cambia el link **de un partido**, que es por donde entra gente de afuera |
| Ruta `/perfil` | `/rival/perfil`. `/perfil` ya redirige a la Cuenta |
| Borrar solo el perfil de RIVAL, sin borrar la cuenta | Fuera del sprint. Sigue como hoy: por privacidad@turnogol.app, o borrando la cuenta. Con la cuenta viva, borrar permitía saltarse bloqueos, esperas de club y topes, y repetir denuncias |

## Reglas

**Tu Carta**
- Partidos: los que jugó de titular con su cuenta, no cancelados, con turno vigente (`verified`), en los últimos 12 meses. Sueltos y de Fijo: con resultado, o pasadas 48 h (la regla de `rival_fijo_counted`). De club: solo con resultado `confirmed`.
- Ganados: con equipos y marcador; en club, el marcador de su club. Figura: `figura_entry_id` de un partido que cuenta.
- Semanas: semanas seguidas (lunes a domingo) con al menos un partido que cuenta, por `bookings.date` (día operativo). No la corta la semana en curso ni una con un partido todavía dentro de las 48 h: si no, a quien juega el domingo le desaparecía el lunes. Se muestra desde 2. No se llama "Racha" porque en la tabla del Fijo esa palabra cuenta fechas.
- Lo que está en cero no se muestra. Nunca hay derrotas, empates ni ausencias.
- Escudo y número solo con club oficial; si no, "Agente libre".
- La ve solo su dueño. No hay link a la Carta: lo único que sale es la imagen que comparte.
- Perfil abre en la Carta para quien está en la lista. "Cuenta" lleva a `/configuracion`, sin cambios. Quien no está en la lista y aceptó las reglas llega desde el resultado de un partido ("Ver tu Carta"); su barra no cambia, y en 1C su botón es "Reservar cancha".
- Editar: apodo (1 a 18, con filtro; hoy no pasa por ninguno) y puesto. El filtro es propio del apodo: las palabras y los datos de contacto de `name-filter.ts`, sin su mínimo de 3 letras y sin "gil", que es apellido. Corre al entrar por primera vez y al cambiarlo, nunca al aceptar reglas nuevas con el apodo de siempre. Quien salteó el cuestionario lo puede contestar desde ahí; contestado, no se repite.
- El postulado muestra "Jugó N partidos" con la misma cuenta. Con cero no dice nada, tampoco si la persona no aceptó la versión de las reglas que lo cuenta. Para rival no se muestra.

**Bloquear**
- Para los dos lados: no ven los avisos del otro, no se pueden postular y las postulaciones pendientes entre ellos dejan de verse. Cuenta siempre quien publicó el aviso. Si ya lo habían aceptado, sigue en el partido pero deja de ver el WhatsApp. Vale también para los partidos abiertos de v1.
- El bloqueado que abre el link ve "Ese lugar ya no está", como quien llegó tarde. No se le dice, pero puede deducirlo si abre el mismo link sin sesión: se acepta.
- No corta grupos, clubes ni partidos en común.

**Denunciar**
- A una persona: 5 motivos cerrados. "Entró por un aviso y no vino" aparece solo a quien maneja el partido, sobre alguien aceptado por un aviso y con la hora pasada. Se hace desde la postulación aceptada, porque al ajustar quiénes vinieron su lugar se borra. El aceptado también puede denunciar a quien publicó, aunque no juegue.
- A un invitado sin cuenta, un Fijo o un club: solo "el nombre ofende".
- Hasta 5 denuncias por día y una por persona denunciada cada 30 días.
- **Ninguna denuncia tiene efecto automático.** Decide una persona.
- Cada denuncia nueva manda un mail interno sin datos personales. "Parece menor" y "me agredió" van primeras en la pantalla.
- Hueco de hoy que se cierra: los avisos se ocultan con 3 denuncias y ninguna pantalla los muestra para revisarlos.

**Moderar (super admin, no el panel del complejo)**
- Desestimar, sacar apodo (queda "Jugador" y se pide otro), sacar foto, sacar nombre de invitado, Fijo o club (`rival_name_reset`), mostrar u ocultar un aviso, suspender en RIVAL.
- Suspender: 7 días, 30 días o hasta que se levante, con motivo cerrado y confirmación. Corta toda escritura salvo bajarse, cancelar, salir y borrar los datos. No toca reservas.
- Suspender no baja a nadie de lo ya armado. Los avisos que publicó dejan de verse. Vale también en v1.
- Volver a mostrar un aviso anula las denuncias que lo ocultaron; si no, la próxima lo oculta de nuevo.
- Cada acción deja fila en `audit_logs` en la misma transacción.

**Sacar del partido**: quien maneja un partido suelto o de Fijo, antes de la hora. Hoy no se puede: sin esto, cambiar el link no saca al que ya se metió. Funciona como un "Me bajo" (sus invitados sin reclamar salen, sube el banco con su mail) y no lo saca del Fijo. En un partido de club se saca desde el club.

**Cambiar el link**: quien maneja el partido, antes de la hora. A quien ya está anotado, el link viejo lo lleva al partido; para el resto responde como uno que no existe. Así siguen sirviendo los mails ya enviados.

## Plan técnico

Régimen de la 130 a la 143: solo aditivo; tablas con RLS + FORCE, sin policies ni permisos para `turnogol_app`; funciones `SECURITY DEFINER` con `SET search_path`, REVOKE de PUBLIC, anon y authenticated, y EXECUTE solo a las de primer nivel; `rival_actor()`, carta vigente y `pg_trigger_depth()`; nunca escribir ni lockear `bookings` ni `players`; ningún trigger sobre `bookings`. Número recalculado sobre `origin/main` y copia idéntica en `supabase/migrations/`. Una función redefinida parte de su última versión. Orden de candados: baja de cuenta → nombre → clubes → Fijos → partidos → búsqueda → postulación → bloqueo o denuncia.

**Entrega 1**
- `rival_card_counted(p_player)` (interna) y `rival_card_me()`. Ninguna acepta el jugador desde afuera.
- `rival_card_edit(p_nickname, p_position)`: no toca aceptación ni división.
- `rival_search_applicants` suma `played`: cambia las columnas, así que DROP + CREATE con los permisos repuestos, como la 143. El código nuevo tolera que la columna falte durante el despliegue.
- Ruta `/api/player/rival/carta` (`solo` y `foto`): sesión, términos, `private, no-store`, tope `rivalCard`. La foto se baja solo del dominio propio de R2, con límite de tamaño y tiempo; si falla, sale la inicial.
- `stadium-chrome` (barra y encabezado) apunta Perfil a `/rival/perfil` solo para la lista. El PR 791 rediseña `/configuracion`: esta entrega no edita esa pantalla.

**Entrega 2**
- `rival_blocks (blocker, blocked)`; `rival_person_reports` (`rival_reports` es de v1) con destino persona, invitado, Fijo o club, motivo, estado y fechas. El partido de contexto va con SET NULL para no trabar su purga ni perder la denuncia; Fijo, club e invitado, con CASCADE.
- Ninguna función devuelve `player_id`: se bloquea y se denuncia por referencia (lugar del partido, miembro del Fijo, miembro del club o postulación) y la base resuelve quién es, solo si quien pide lo puede ver.
- Filtro de bloqueo en `rival_search_board`, `_public`, `_apply`, `_applicants`, `_decide`, `_mine` (si no, dice "1 postulado" y la lista sale vacía) y `_contact`. En v1, filtro de la lista y corte al pedir sumarse, en su servicio.
- Servicio aparte en `src/modules/super-admin/` con el pool worker, como `rival-moderation.service.ts`. El worker hoy tiene solo SELECT y DELETE sobre los avisos: ocultar, mostrar y desestimar van por funciones con EXECUTE solo para `turnogol_worker`.
- Baja de cuenta, descarga de datos y limpieza de bloqueos y denuncias entran en **esta** entrega.

**Entrega 3** (suspender se hizo en la migración 146, con el corte en el guard de las acciones y no en cada función de la base; faltan sacar del partido y cambiar el link)
- `rival_suspensions` en tabla propia, con una función de chequeo aparte. **No va dentro de `rival_md_require_card`**: `rival_fijo_leave` la usa y el suspendido no podría irse de un grupo, y varias escrituras no la llaman.
- Un suspendido **puede**: `rival_md_leave`, `rival_md_cancel`, `rival_md_remove_guest`, `rival_md_unlink`, `rival_fijo_leave`, `rival_club_leave`, `rival_search_close`, `rival_search_withdraw`, desbloquear y borrar la cuenta.
- **Se le corta** todo lo demás, incluidas las que hoy no piden carta: `rival_md_save_teams`, `rival_md_revert_claim`, `rival_search_report`, `rival_card_accept`; la subida de foto, y en v1 crear, publicar, pedir sumarse y entrar por link. Una prueba recorre todas las funciones de escritura y falla si aparece una sin clasificar.
- `rival_md_remove_player(p_code, p_entry)` y `rival_md_rotate_code(p_code)`, que guarda el código anterior para reconocer a los anotados.

**Pruebas**: rol real sobre una base descartable; carreras con dos conexiones (bloquear contra aceptar, sacar contra "Me bajo", cambiar el link contra anotarse, suspender contra publicar); la Carta contra la tabla de un Fijo con los mismos partidos; semana que cruza el año y turno de medianoche; que nadie lea la Carta, los bloqueos ni las denuncias de otro; que el bloqueado y el que llegó tarde reciban la misma respuesta; 390 px y celulares bajos.

## Datos personales

| Dato nuevo | Quién lo ve | Cuánto dura | Baja de cuenta | Descarga de datos |
| --- | --- | --- | --- | --- |
| La Carta | Su dueño | Se calcula, no se guarda | Desaparece | Los partidos ya salen |
| Partidos jugados al postularse | Quien maneja ese partido | Se calcula | Desaparece | Sí |
| A quién bloqueó | Quien bloqueó | Hasta desbloquear | Se borra, en los dos sentidos | Cuántos y desde cuándo, sin nombres |
| Denuncias | TurnoGol | 30 días si se desestima; 12 meses si hubo medida o quedó sin resolver | Las que hizo quedan sin autor; las que recibió se borran | Las que hizo. De las que recibió, solo la medida que se tomó: el motivo podría delatar a quien denunció |
| Suspensión | Su dueño y TurnoGol | Hasta 12 meses después de terminar | Se borra | Sí |

### Textos para `/rival/reglas` (suben `RIVAL_CARD_TERMS_VERSION`)

**Entrega 1**
- "Tu Carta suma tus partidos de los últimos 12 meses con turno reservado, los que ganaste, las veces que fuiste Figura y tus semanas seguidas jugando. La ves solo vos. Si la compartís, la imagen la ve quien la reciba. Si tenés foto, sale en la imagen, y la podés sacar antes de compartir."
- "Si te postulás a un aviso, quien maneja el partido ve también cuántos partidos jugaste en los últimos 12 meses."

**Entrega 2**
- "Podés bloquear a otra persona. Dejan de ver los avisos del otro y no se pueden postular entre ustedes. No le avisamos. Si comparten un grupo o un club, siguen ahí."
- "Podés denunciar a alguien eligiendo un motivo. La revisa una persona de TurnoGol y no le decimos quién la hizo. Una denuncia sola no tiene ningún efecto automático."
- "Guardamos una denuncia hasta 12 meses. Si no correspondía, 30 días."

**Entrega 3**
- "Si no cumplís estas reglas podemos sacar tu apodo o tu foto, o suspenderte en RIVAL. Te mostramos el motivo y hasta cuándo. Tus reservas no cambian. Si creés que es un error, escribinos a privacidad@turnogol.app."
- "Quien maneja un partido puede sacar a alguien antes de que empiece. Si era titular, sube el primero del banco."

`/privacidad` (punto 9) suma lo mismo, resumido. Cada entrega cambia también el texto fijo de la hoja "Cambiaron las reglas de RIVAL" (`TermsPrompt.tsx`).

## Fuera del sprint

Marco Fundador, borrar solo RIVAL, que la división suba o baje, perfiles y tablas públicas, cancelar un partido desde el super admin y todo lo de la Fase 1.5 y 2.

**Antes de abrir RIVAL sin lista**, además de este sprint: probar en dos teléfonos reales, decidir qué pasa con los partidos abiertos de v1 y resolver la inscripción de la base ante la AAIP.

## Revisión adversarial (2026-12-22)

La hizo un agente con contexto limpio, solo leyendo código, plan y láminas. Marcó 4 bloqueantes y 10 importantes, todos del plan. Se comprobaron en el código los de la suspensión, el filtro de apodo y el texto de reglas; todos quedaron corregidos arriba. La versión corregida no tuvo una segunda revisión y no se probó nada corriendo: cada entrega lleva la suya sobre el código real.

**Se acepta**: quien borra toda su cuenta y crea otra evita una suspensión o un bloqueo.
