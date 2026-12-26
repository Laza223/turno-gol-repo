---
tema: Torneos
verificado: 2026-12-26
codigo:
  - src/modules/tournaments
  - src/app/(admin)/torneos
  - src/app/(public)/[slug]/torneos
  - src/modules/bookings/booking.overlap.ts
  - src/modules/cashflow/cashflow.service.ts
  - supabase/migrations/20260424000062_tournaments_tables.sql
  - supabase/migrations/20260424000064_tournament_fixture.sql
  - supabase/migrations/20260424000065_tournament_results.sql
  - supabase/migrations/20260424000066_tournament_inscriptions.sql
---
# Torneos

> Fuente de verdad sobre Torneos. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Módulo para que el complejo arme torneos (liga, eliminación o grupos con playoffs): inscribe equipos, reserva las canchas, arma el fixture, carga resultados y publica una página pública. **Está construido entero pero apagado, y fuera de todo alcance** (planes, inventarios, rediseños, auditorías, conteo de pantallas) desde el 2026-12-02: no se toca ni se cuenta, aunque el código siga ahí.

## Cómo funciona hoy

### Flag
- Detrás del flag `tournaments`, sembrado en `false` global; se prende por complejo con una fila de override. Se chequea en el layout, en la página y en cada Server Action, no solo en el menú (src/app/(admin)/torneos/layout.tsx, src/app/(admin)/torneos/actions.ts, src/modules/tournaments/tournament.flags.ts).
- Desde el repo no se puede saber si algún complejo real tiene el override prendido en producción.

### Ocupación de canchas
- Todo lo que ocupa cancha es una fila en `bookings` (`type='tournament'`, `tournament_id`, `price_snapshot=0`), una por hora y por cancha, protegida por el exclusion constraint de solapamiento. No hay tablas de slots paralelas (src/modules/tournaments/tournament-slots.service.ts).
- Las horas ya reservadas se saltean y se devuelven como conflictos. Las horas no usadas se **borran** (DELETE), no se pasan a `canceled_*`.
- El chequeo de solapamiento de torneos espeja el constraint (estados `pending_payment`, `confirmed`). El de abonados es más ancho: excluye `canceled_refunded`, `canceled_no_refund` y `expired` (src/modules/bookings/booking.overlap.ts).
- Día operativo: en un complejo con `closes_next_day`, una franja que cruza medianoche genera todas las horas bajo el mismo `bookings.date`; las de madrugada se marcan `physicallyNextDay` y el fin 24:00 se guarda como `'24:00'` (src/modules/tournaments/slot-expansion.ts).
- Modelo de dos niveles: la ocupación son horas enteras en `bookings`; cada partido tiene su propio `starts_at`/`ends_at` y apunta con `booking_id` a la hora que consume, así caben partidos de 25 minutos sin romper el turno fijo de 60 min.

### Estructura de datos
- 6 tablas: `tournaments`, `tournament_teams`, `tournament_team_players`, `tournament_stages`, `tournament_matches`, `tournament_match_events`. Además `bookings.tournament_id` y el valor `tournament` en `booking_type`. La fase 4 no agrega tablas.
- En la migración 065 se reemplazaron (DROP + ADD con otra definición) los CHECK `chk_match_home_origin` y `chk_match_away_origin` de la 064: un lado del partido tiene un solo mecanismo de alimentación (partido anterior XOR puesto de zona).

### Armado
- Formatos: `league`, `knockout`, `groups_playoff` (el relámpago es un preset de UI). Organiza solo el staff del complejo. Planteles híbridos: nombres libres, `player_id` opcional. Resultados: los carga solo el staff.
- Un torneo nace en `draft` con slug único dentro del complejo. Un equipo se inscribe con solo el nombre (único sin importar mayúsculas); capitán, teléfono y plantel son opcionales.
- `contact_player_id` se escribe por tres puertas (`addTeam`, `addTeamPlayer`, `updateTeam`) y las tres deben validar que el jugador es cliente del complejo (src/modules/tournaments/tournament-team.service.ts).
- `deleteTournament` solo borra torneos en `draft`, sin horas tomadas, sin fixture y sin plata cobrada; borra equipos y planteles junto con el torneo (src/modules/tournaments/tournament.service.ts).
- Permisos: crear, configurar y borrar con `requireAdminStaffAction`; operar con `requireOperatorStaff` (el Encargado inscribe equipos, toma horarios y carga resultados).

### Resultados, tabla y disciplina
- Motor puro en `src/modules/tournaments/standings/`. La tabla no se guarda: se calcula al leer. Desempate estilo FIFA/UEFA: head-to-head como mini-tabla entre empatados y reinicio de criterios por subgrupo.
- El acta (`tournament_match_events`) es append-only (sin policy UPDATE y REVOKE UPDATE a `turnogol_app`). Un evento cuenta solo si su partido está en estado final; los goles salen del marcador, no de los eventos.
- `YELLOWS_CONSUMED_BY_RED = true` (fijo, no configurable por torneo): la amarilla del partido en que el jugador vio la roja no acumula para la próxima suspensión (la roja se la "come"; debe 1 fecha), aunque cuenta para fair play. Las suspensiones se calculan al leer (`computeSuspensions`), sin filas guardadas (src/modules/tournaments/standings/suspensions.ts).

### Plata
- La reserva va en $0. El ingreso entra por la inscripción en Caja con categoría propia `tournament` (`cash_flows.tournament_team_id` obligatorio; arancel guardado por equipo en `tournament_teams.inscription_fee`). La Server Action genérica de Caja no ofrece esa categoría (src/modules/cashflow/cashflow.service.ts, src/modules/tournaments/tournament-payment.service.ts).
- El cobro registrado no se deshace: `registerInscriptionPayment` toma `FOR UPDATE` sobre el equipo antes del advisory lock diario, y borrar equipo o torneo con plata cobrada falla.

### Portal público
- `/[slug]/torneos` y `/[slug]/torneos/[torneoSlug]`, sin login, ISR de 300 s (src/app/(public)/[slug]/torneos/page.tsx, src/modules/tournaments/tournament-public.service.ts).
- Un torneo se ve solo si el complejo prendió el flag, lo marcó público y no es borrador; si no, 404. `is_public` es un filtro de producto encima de RLS. No publica DNI, contacto, `player_id` ni notas: solo id, nombre y zona del plantel.
- Si el super admin ocultó el complejo del buscador, estas páginas salen con `noindex`.
- Es de solo lectura y **no cobra la inscripción online**: el equipo se anota hablando con el complejo y paga en el mostrador.

### Revertir
- Revertir Torneos por completo exige una migración nueva que borre las `bookings` `type='tournament'`, dropee las tablas y `bookings.tournament_id`. El valor `tournament` del enum `booking_type` queda como valor muerto (un enum no se puede borrar).

## Por qué
- 2026-07-24: Torneos se reabrió (antes descartado como "módulo futuro v2") porque llegó demanda espontánea de dueños y el dolor era la ocupación de horarios, no el fixture. Se hizo como proyecto mayor, apagado tras flag, en 4 fases cortables (ocupación, fixture, resultados/tabla/disciplina, portal público y cobro). Las 4 están construidas.
- 2026-07-24: sin MercadoPago en v1 de torneos; el cobro es manual en Caja.
- 2026-10-30: un organizador de torneos tipo "copa fácil" no se construye ahora; se posterga sin fecha y sería otra parte de TurnoGol más adelante. RIVAL no usa este módulo ni tiene copas. El módulo del complejo no se borra.
- 2026-12-02: Torneos no entra en ningún alcance, aunque el código siga detrás del flag.
- 2026-12-15: `/organizadores` anuncia con "Próximamente" algo para quien organiza torneos desde afuera del complejo. Es solo el anuncio: no usa este módulo, no nombra funciones y no reabre su alcance ([turnogol-cam](turnogol-cam.md)).

## Lo que ya no es así
- "Torneos es módulo futuro v2 / descartado": ya no, se reabrió el 2026-07-24 y está construido.
- La decisión del 2026-09-02 (kill list que incluía torneos) quedó sin efecto el 2026-10-22.
- Fixture editable, resultados con tabla/goleadores/tarjetas/suspensiones, portal público y cobro manual en Caja ya no son propuestas: están construidos (fases 2 a 4).
- El borrador original hablaba de 8 tablas; son 6.

## No decidido
- Antes de habilitar Torneos en un complejo real faltan dos puntos: qué hacer con equipos `withdrawn`/`disqualified` (hoy conservan puntos y partidos) y la sobrecarga de `tournament_teams.seed` (siembra y sorteo de desempate). Como Torneos está fuera de todo alcance, no hay decisión activa.
