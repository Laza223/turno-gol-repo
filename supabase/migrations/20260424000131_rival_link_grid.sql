-- 131: RIVAL Fase 1, Sprint 2, entrega 1 — vincular el partido al turno que
-- carga el encargado en la grilla. Decisión: docs/decisions/2026-12-12-rival-fase1-sprint2.md
-- (puntos 1 a 5 y "Plan técnico → Entrega 1").
--
-- 100 % aditiva sobre la 130: una columna nueva con su CHECK, una tabla nueva y
-- funciones nuevas. La única función existente que se redefine es
-- `rival_md_release_player` (misma firma, mismo SET search_path, solo el
-- worker), para que la baja de cuenta no cancele un partido que ya empezó.
-- Inerte hasta que el código la llame con `RIVAL_V2_ALLOWLIST` cargada.
--
-- Nada de esto escribe en `bookings`, `abonados` ni `players`: el vínculo vive
-- solo en `rival_matchdays.booking_id`. Se leen `bookings`, `courts`,
-- `abonados` y `players` (nombre de quien vincula) dentro de funciones DEFINER.
-- Nunca se lockea una fila de `bookings` ni de `players`. El FK al vincular toma
-- un FOR KEY SHARE sobre el turno durante la transacción (igual que el alta con
-- reserva propia de la 130): un borrado del panel en ese instante espera
-- milisegundos.
--
-- Cuando el panel BORRA un turno vinculado (`cancelAbonado`), el ON DELETE SET
-- NULL de `rival_matchdays.booking_id` corre como el dueño de la tabla y sin
-- FORCE RLS: no necesita permisos de `turnogol_app` sobre esta tabla. Lo mide
-- tests/integration/rival-link-grid-app-role.test.ts con el rol real.
--
-- Rollback manual (nada lo usa fuera de RIVAL Fase 1):
--   DROP FUNCTION rival_md_link_info(text, boolean), rival_md_unlink(text),
--     rival_md_link_grid(text, uuid, text, boolean, boolean),
--     rival_md_find_grid(uuid, timestamptz, uuid, text, boolean),
--     rival_md_grid_search(uuid, uuid, timestamptz, integer, uuid, uuid, text, uuid, boolean, boolean),
--     rival_md_link_count(uuid, text, boolean, uuid[]),
--     rival_md_grid_candidates(uuid, timestamptz, integer, uuid, uuid),
--     rival_md_name_matches(text[], text), rival_md_name_words(text);
--   DROP TABLE rival_link_attempts;
--   ALTER TABLE rival_matchdays DROP CONSTRAINT rival_matchdays_link_source_check,
--     DROP COLUMN booking_link_source;
--   y volver a crear rival_md_release_player como en la 130.

-- ─── Columna nueva ──────────────────────────────────────────────────────────
-- De dónde salió el turno vinculado: own = reserva propia; grid = turno de la
-- grilla encontrado por nombre; fijo = cadena del turno fijo (la fecha anterior
-- del Fijo). NULL en las filas viejas = propia. Desvincular la vuelve a NULL.
ALTER TABLE rival_matchdays ADD COLUMN booking_link_source text;
ALTER TABLE rival_matchdays ADD CONSTRAINT rival_matchdays_link_source_check
  CHECK (booking_link_source IS NULL OR booking_link_source IN ('own', 'grid', 'fijo'));

-- ─── Tope de búsquedas por nombre ───────────────────────────────────────────
-- Un conteo por persona y día ART, sin nombres. Lo escribe solo
-- `rival_md_link_count` (desde las funciones de búsqueda); lo purga el wipe de
-- retención a los 30 días y la baja de cuenta. `found_bookings` = los turnos
-- que mostró la última búsqueda contada: confirmar uno de ESOS no vuelve a
-- contar, aunque el conteo ya haya llegado al tope ("buscar para mostrar y
-- después vincular el mismo turno cuenta una vez"). Cualquier otro, sí.
CREATE TABLE rival_link_attempts (
  player_id      uuid    NOT NULL REFERENCES players(id),
  day            date    NOT NULL,
  count          integer NOT NULL DEFAULT 0,
  found_bookings uuid[]  NOT NULL DEFAULT '{}',
  PRIMARY KEY (player_id, day),
  CONSTRAINT rival_link_attempts_count_check CHECK (count >= 0)
);
CREATE INDEX idx_rival_link_attempts_day ON rival_link_attempts (day);

COMMENT ON TABLE rival_link_attempts IS
  'Tope de búsquedas por nombre de RIVAL (vincular el turno de la grilla). Solo un conteo por persona y día ART, sin nombres. Deny-all para la app.';

DO $$
DECLARE
  r text;
BEGIN
  ALTER TABLE rival_link_attempts ENABLE ROW LEVEL SECURITY;
  ALTER TABLE rival_link_attempts FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON rival_link_attempts FROM PUBLIC;
  -- 037 da CRUD por default a turnogol_app en toda tabla nueva: se le saca.
  REVOKE ALL ON rival_link_attempts FROM turnogol_app;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON rival_link_attempts FROM %I', r);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON rival_link_attempts TO turnogol_worker;
  END IF;
END $$;

-- ─── Coincidencia de nombre (sin depender de `unaccent`) ────────────────────
-- Minúsculas, sin tildes (incluye ü, ñ, ç), solo letras; palabras de 3+ letras.
CREATE FUNCTION rival_md_name_words(p text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(array_agg(w ORDER BY ord), '{}'::text[])
  FROM regexp_split_to_table(
         lower(translate(
           COALESCE(p, ''),
           'ÁÀÄÂÃÅáàäâãåÉÈËÊéèëêÍÌÏÎíìïîÓÒÖÔÕóòöôõÚÙÜÛúùüûÑñÇçÝýÿ',
           'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuNnCcYyy'
         )),
         '[^a-z]+'
       ) WITH ORDINALITY AS t(w, ord)
  WHERE char_length(w) >= 3
$$;

-- Coincide si CADA palabra buscada es igual a una palabra del nombre anotado o
-- una es el comienzo de la otra con 4+ letras ("Nico" ↔ "Nicolás"). Sin palabras
-- buscadas, no coincide.
CREATE FUNCTION rival_md_name_matches(p_search text[], p_booked text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT cardinality(p_search) > 0 AND NOT EXISTS (
    SELECT 1 FROM unnest(p_search) AS s(w)
    WHERE NOT EXISTS (
      SELECT 1 FROM unnest(rival_md_name_words(p_booked)) AS b(w)
      WHERE b.w = s.w
         OR (char_length(s.w) >= 4 AND char_length(b.w) >= 4
             AND (left(b.w, char_length(s.w)) = s.w OR left(s.w, char_length(b.w)) = b.w))
    )
  )
$$;

-- ─── Turnos candidatos ──────────────────────────────────────────────────────
-- Mismo complejo; mismo instante de inicio; confirmado (o jugado); turno común
-- o fijo (nunca bloqueos ni torneos); sin cuenta o de quien vincula; formato de
-- la cancha (NULL = cualquiera, solo para buscar antes de armar); sin otro
-- partido abierto, nuevo (salvo `p_exclude`) o de v1. Devuelve el nombre anotado
-- SOLO para comparar adentro: ninguna función de primer nivel lo devuelve.
CREATE FUNCTION rival_md_grid_candidates(
  p_tenant  uuid,
  p_starts  timestamptz,
  p_format  integer,
  p_actor   uuid,
  p_exclude uuid
)
RETURNS TABLE (
  booking_id uuid,
  court_id   uuid,
  court_name text,
  format     integer,
  booked_as  text,
  abonado_id uuid,
  own        boolean
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT b.id, c.id, c.name, c.format,
         CASE WHEN b.player_id IS NOT NULL
              THEN COALESCE(NULLIF(btrim(b.guest_name), ''),
                            (SELECT p.first_name || ' ' || COALESCE(p.last_name, '')
                               FROM players p WHERE p.id = b.player_id))
              ELSE b.guest_name END,
         b.abonado_id,
         b.player_id IS NOT NULL
  FROM bookings b
  JOIN courts c ON c.id = b.court_id
  WHERE b.tenant_id = p_tenant
    AND b.starts_at = p_starts
    AND b.status IN ('confirmed', 'completed')
    AND b.type IN ('spontaneous', 'fixed')
    AND (b.player_id IS NULL OR b.player_id = p_actor)
    AND (p_format IS NULL OR c.format = p_format)
    AND NOT EXISTS (
      SELECT 1 FROM rival_matchdays m
      WHERE m.booking_id = b.id AND m.status = 'open'
        AND (p_exclude IS NULL OR m.id <> p_exclude)
    )
    AND NOT EXISTS (
      SELECT 1 FROM rival_matches rm WHERE rm.booking_id = b.id AND rm.status = 'open'
    )
  ORDER BY c.name, b.id
$$;

-- ─── Tope de búsquedas por nombre ───────────────────────────────────────────
-- Fases (`p_ids` = los turnos que devolvió la búsqueda por nombre):
--   'check' (antes de buscar): lockea la fila del día y corta con
--     `rival_link_limit` en 5, salvo una confirmación (`p_commit`) con turnos
--     mostrados pendientes: esa se decide en 'gate', ya con el resultado.
--   'gate' (confirmación, después de buscar): en el tope, pasa (true) solo si todo
--     lo que encontró está entre los turnos mostrados. Si no, devuelve false y GASTA
--     la confirmación pendiente (sin RAISE: un error desharía el gasto y cada nombre
--     equivocado saldría gratis, o sea adivinar sin tope).
--   'miss' (no terminó en vínculo): la confirmación del mismo turno mostrado no
--     vuelve a contar; cualquier otra búsqueda suma 1 y guarda lo que mostró.
--   'hit' (terminó en vínculo): no suma y limpia lo mostrado.
CREATE FUNCTION rival_md_link_count(p_actor uuid, p_phase text, p_commit boolean, p_ids uuid[])
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_day  date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
  v_same boolean;
  a      rival_link_attempts;
BEGIN
  IF p_phase = 'check' THEN
    INSERT INTO rival_link_attempts (player_id, day) VALUES (p_actor, v_day)
      ON CONFLICT (player_id, day) DO NOTHING;
    SELECT * INTO a FROM rival_link_attempts
      WHERE player_id = p_actor AND day = v_day FOR UPDATE;
    IF a.count >= 5 AND NOT (p_commit AND cardinality(a.found_bookings) > 0) THEN
      RAISE EXCEPTION 'rival_link_limit';
    END IF;
    RETURN true;
  END IF;

  -- La fila ya quedó lockeada por 'check' en esta misma transacción.
  SELECT * INTO a FROM rival_link_attempts WHERE player_id = p_actor AND day = v_day;
  v_same := p_commit AND cardinality(COALESCE(p_ids, '{}')) > 0
            AND p_ids <@ a.found_bookings;
  IF p_phase = 'gate' THEN
    IF a.count >= 5 AND NOT v_same THEN
      UPDATE rival_link_attempts SET found_bookings = '{}'
        WHERE player_id = p_actor AND day = v_day;
      RETURN false;
    END IF;
  ELSIF p_phase = 'miss' THEN
    IF NOT v_same THEN
      UPDATE rival_link_attempts
        SET count = count + 1, found_bookings = COALESCE(p_ids, '{}')
        WHERE player_id = p_actor AND day = v_day;
    END IF;
  ELSE
    UPDATE rival_link_attempts SET found_bookings = '{}'
      WHERE player_id = p_actor AND day = v_day;
  END IF;
  RETURN true;
END;
$$;

-- ─── Búsqueda (núcleo común de armar y de La cancha) ────────────────────────
-- Devuelve los turnos que coinciden y de dónde salen ('fijo' o 'grid'/'own').
-- Primero la cadena del Fijo (sin nombre, no cuenta intentos): la fecha
-- INMEDIATAMENTE anterior del Fijo vinculada (por nombre o por la cadena) a un
-- turno con abonado; el turno de ese abonado a la hora nueva tiene que ser uno
-- solo. Si esa fecha quedó desvinculada, no encadena: se vuelve a vincular por
-- nombre. Después, si `p_by_name`, el nombre (el de la cuenta si `p_name` es
-- NULL) con su tope de intentos. Llama `rival_md_link_count(..., 'check')`
-- antes del nombre; el conteo final lo hace quien llama según cómo termina.
CREATE FUNCTION rival_md_grid_search(
  p_actor    uuid,
  p_tenant   uuid,
  p_starts   timestamptz,
  p_format   integer,
  p_fijo     uuid,
  p_exclude  uuid,
  p_name     text,
  p_court_id uuid,
  p_by_name  boolean,
  p_commit   boolean
)
RETURNS TABLE (
  booking_id  uuid,
  court_id    uuid,
  court_name  text,
  format      integer,
  link_source text
)
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_prev    record;
  v_abonado uuid;
  v_words   text[];
  v_n       integer;
BEGIN
  -- Nombre escrito sin permiso para buscar por nombre: se rechaza antes de todo.
  IF p_name IS NOT NULL AND NOT p_by_name THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;

  -- 1. Cadena del turno fijo. La fecha anterior que cuenta es la última no cancelada: una fecha
  --    cancelada no deja de origen un vínculo que nadie corrigió (lo cancelaron en vez de
  --    desvincularlo), y una semana suspendida no corta la cadena.
  IF p_fijo IS NOT NULL THEN
    SELECT m.booking_id, m.booking_link_source INTO v_prev
      FROM rival_matchdays m
      WHERE m.fijo_id = p_fijo AND m.starts_at < p_starts AND m.status <> 'canceled'
        AND (p_exclude IS NULL OR m.id <> p_exclude)
      ORDER BY m.starts_at DESC, m.id DESC
      LIMIT 1;
    IF FOUND AND v_prev.booking_id IS NOT NULL AND v_prev.booking_link_source IN ('grid', 'fijo') THEN
      SELECT b.abonado_id INTO v_abonado FROM bookings b WHERE b.id = v_prev.booking_id;
      IF v_abonado IS NOT NULL THEN
        SELECT count(*) INTO v_n
          FROM rival_md_grid_candidates(p_tenant, p_starts, p_format, p_actor, p_exclude) g
          WHERE g.abonado_id = v_abonado AND NOT g.own;
        IF v_n = 1 THEN
          RETURN QUERY
            SELECT g.booking_id, g.court_id, g.court_name, g.format, 'fijo'::text
            FROM rival_md_grid_candidates(p_tenant, p_starts, p_format, p_actor, p_exclude) g
            WHERE g.abonado_id = v_abonado AND NOT g.own
              AND (p_court_id IS NULL OR g.court_id = p_court_id);
          IF FOUND THEN
            RETURN;
          END IF;
        END IF;
      END IF;
    END IF;
  END IF;

  -- 2. Por nombre.
  IF NOT p_by_name THEN
    RETURN;
  END IF;
  IF p_name IS NOT NULL AND (
       char_length(p_name) > 40
       OR cardinality(regexp_split_to_array(btrim(p_name), '\s+')) > 3
     ) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_link_count(p_actor, 'check', p_commit, NULL);

  IF p_name IS NULL THEN
    SELECT rival_md_name_words(p.first_name || ' ' || COALESCE(p.last_name, '')) INTO v_words
      FROM players p WHERE p.id = p_actor;
  ELSE
    v_words := rival_md_name_words(p_name);
  END IF;

  RETURN QUERY
    SELECT g.booking_id, g.court_id, g.court_name, g.format,
           CASE WHEN g.own THEN 'own' ELSE 'grid' END
    FROM rival_md_grid_candidates(p_tenant, p_starts, p_format, p_actor, p_exclude) g
    WHERE rival_md_name_matches(COALESCE(v_words, '{}'::text[]), g.booked_as)
      AND (p_court_id IS NULL OR g.court_id = p_court_id);
END;
$$;

-- ─── Buscar antes de armar (tarjeta "Encontramos tu turno") ─────────────────
-- Todavía no hay partido: busca por complejo, instante y, si es una fecha de un
-- Fijo existente, por la cadena del Fijo. No escribe ningún vínculo. Formato
-- libre: lo da la cancha encontrada. `p_in_list` = quien llama está en la lista
-- de emails (la base no la conoce); buscar por nombre queda para la lista y los
-- admins del Fijo. Salidas: `choose` (una fila por cancha: cancha y formato,
-- nunca el nombre anotado) o `not_found` (incluye "ya tiene partido").
-- `by_name` dice si la pantalla puede ofrecer el campo de nombre.
CREATE FUNCTION rival_md_find_grid(
  p_tenant_id uuid,
  p_starts_at timestamptz,
  p_fijo_id   uuid,
  p_name      text,
  p_in_list   boolean
)
RETURNS TABLE (
  outcome     text,
  court_id    uuid,
  court_name  text,
  format      integer,
  link_source text,
  by_name     boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor   uuid := rival_actor();
  v_by_name boolean;
  v_rows    integer := 0;
  v_chain   boolean := false;
  v_ids     uuid[] := '{}';
  r         record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  IF NOT EXISTS (SELECT 1 FROM tenants t WHERE t.id = p_tenant_id) THEN
    RAISE EXCEPTION 'rival_tenant_unavailable';
  END IF;
  IF rival_is_banned(v_actor, p_tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  IF p_starts_at IS NULL OR p_starts_at > now() + interval '60 days' THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF p_starts_at <= now() THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  IF p_fijo_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM rival_fijos f
    JOIN rival_fijo_members fm ON fm.fijo_id = f.id
    WHERE f.id = p_fijo_id AND f.tenant_id = p_tenant_id AND f.archived_at IS NULL
      AND fm.player_id = v_actor AND fm.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'rival_fijo_forbidden';
  END IF;

  v_by_name := COALESCE(p_in_list, false) OR (p_fijo_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM rival_fijo_members fm
    WHERE fm.fijo_id = p_fijo_id AND fm.player_id = v_actor
      AND fm.role = 'admin' AND fm.left_at IS NULL
  ));

  -- Sin tablas temporales: el rol de la app tiene TEMP y podría dejar una con el
  -- mismo nombre en su pg_temp (con un trigger que correría como el dueño).
  FOR r IN
    SELECT * FROM rival_md_grid_search(v_actor, p_tenant_id, p_starts_at, NULL, p_fijo_id, NULL,
                                       p_name, NULL, v_by_name, false)
  LOOP
    v_rows := v_rows + 1;
    v_ids := v_ids || r.booking_id;
    v_chain := v_chain OR r.link_source = 'fijo';
    outcome := 'choose';
    court_id := r.court_id;
    court_name := r.court_name;
    format := r.format;
    link_source := r.link_source;
    by_name := v_by_name;
    RETURN NEXT;
  END LOOP;

  -- El intento cuenta solo si corrió la búsqueda por nombre (la cadena no cuenta).
  IF v_by_name AND NOT v_chain THEN
    PERFORM rival_md_link_count(v_actor, 'miss', false, v_ids);
  END IF;

  IF v_rows = 0 THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::text, NULL::integer, NULL::text, v_by_name;
  END IF;
END;
$$;

-- ─── Vincular desde La cancha o al armar ────────────────────────────────────
-- Quien gestiona (creador o admin del Fijo), con el partido abierto, sin turno
-- vigente y hasta 7 días después de su hora. `p_name` NULL = nombre y apellido
-- de la cuenta; `p_court_id` solo elige entre los que ya coinciden (no saltea
-- el nombre). `p_commit = false` busca sin escribir (hoja "Vincular turno").
-- Salidas: `linked` (con cancha y formato), `choose` (una fila por cancha) o
-- `not_found` (incluye "ya tiene partido" y la carrera con el panel o con otro
-- vínculo). Nunca devuelve el nombre anotado.
CREATE FUNCTION rival_md_link_grid(
  p_code     text,
  p_court_id uuid,
  p_name     text,
  p_commit   boolean,
  p_in_list  boolean
)
RETURNS TABLE (
  outcome     text,
  court_id    uuid,
  court_name  text,
  format      integer,
  link_source text,
  by_name     boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor   uuid := rival_actor();
  m         rival_matchdays;
  s         record;
  v_by_name boolean;
  r         record;
  v_found   record;
  v_rows    integer := 0;
  v_named   boolean;
  v_ids     uuid[] := '{}';
  v_courts  uuid[] := '{}';
  v_names   text[] := '{}';
  v_formats integer[] := '{}';
  v_sources text[] := '{}';
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  m := rival_md_lock(p_code);
  IF NOT (
    m.creator_player_id = v_actor
    OR EXISTS (SELECT 1 FROM rival_fijo_members fm
               WHERE fm.fijo_id = m.fijo_id AND fm.player_id = v_actor
                 AND fm.role = 'admin' AND fm.left_at IS NULL)
  ) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF s.booking_state = 'verified' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF now() >= s.starts_at + interval '7 days' THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  IF rival_is_banned(v_actor, m.tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;

  v_by_name := COALESCE(p_in_list, false) OR (m.fijo_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM rival_fijo_members fm
    WHERE fm.fijo_id = m.fijo_id AND fm.player_id = v_actor
      AND fm.role = 'admin' AND fm.left_at IS NULL
  ));

  -- En arreglos y no en una tabla temporal: el rol de la app tiene TEMP y podría
  -- dejar una con el mismo nombre en su pg_temp (con un trigger que correría
  -- como el dueño).
  FOR r IN
    SELECT * FROM rival_md_grid_search(v_actor, m.tenant_id, s.starts_at, m.format, m.fijo_id,
                                       m.id, p_name, p_court_id, v_by_name, p_commit)
  LOOP
    v_rows := v_rows + 1;
    v_found := r;
    v_ids := v_ids || r.booking_id;
    v_courts := v_courts || r.court_id;
    v_names := v_names || r.court_name;
    v_formats := v_formats || r.format;
    v_sources := v_sources || r.link_source;
  END LOOP;
  -- ¿Corrió la búsqueda por nombre? (la cadena del Fijo no cuenta intentos)
  v_named := v_by_name AND NOT ('fijo' = ANY (v_sources));
  -- En el tope, confirmar solo pasa para un turno que ya se mostró. Lo demás gasta la
  -- confirmación y sale como "no lo encontramos" (igual si no coincidió nada que si coincidió
  -- otro turno: no dice cuál de los dos fue).
  IF v_named AND p_commit AND NOT rival_md_link_count(v_actor, 'gate', true, v_ids) THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::text, NULL::integer, NULL::text, v_by_name;
    RETURN;
  END IF;

  IF p_commit AND v_rows = 1 THEN
    BEGIN
      -- Convivencia con v1 (en la práctica solo importa para turnos propios).
      IF EXISTS (
        SELECT 1 FROM rival_matches rm WHERE rm.booking_id = v_found.booking_id AND rm.status = 'open'
      ) THEN
        RAISE unique_violation;
      END IF;
      UPDATE rival_matchdays
        SET booking_id = v_found.booking_id,
            booking_linked = true,
            booking_link_source = v_found.link_source
        WHERE id = m.id;
    EXCEPTION
      -- Otro partido vinculó el mismo turno (uq_rival_matchdays_open_booking) o el
      -- panel lo borró mientras tanto: para afuera es "no lo encontramos".
      WHEN unique_violation OR foreign_key_violation THEN
        IF v_named THEN
          PERFORM rival_md_link_count(v_actor, 'miss', p_commit, v_ids);
        END IF;
        RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::text, NULL::integer, NULL::text, v_by_name;
        RETURN;
    END;
    IF v_named THEN
      PERFORM rival_md_link_count(v_actor, 'hit', p_commit, v_ids);
    END IF;
    RETURN QUERY SELECT 'linked'::text, v_found.court_id, v_found.court_name, v_found.format,
                        v_found.link_source, v_by_name;
    RETURN;
  END IF;

  IF v_named THEN
    PERFORM rival_md_link_count(v_actor, 'miss', p_commit, v_ids);
  END IF;
  IF v_rows = 0 THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::text, NULL::integer, NULL::text, v_by_name;
    RETURN;
  END IF;
  RETURN QUERY
    SELECT 'choose'::text, u.c, u.n, u.f, u.s, v_by_name
    FROM unnest(v_courts, v_names, v_formats, v_sources) AS u(c, n, f, s);
END;
$$;

-- ─── Desvincular ("No es nuestro turno") ────────────────────────────────────
-- Quien gestiona, con el partido abierto y hasta 7 días después de la hora
-- vigente. El partido vuelve a "Sin turno vinculado" y la lista queda igual.
-- (Entrega 3: sumar "mientras no haya resultado cargado".)
CREATE FUNCTION rival_md_unlink(p_code text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  m       rival_matchdays;
  s       record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  m := rival_md_lock(p_code);
  IF NOT (
    m.creator_player_id = v_actor
    OR EXISTS (SELECT 1 FROM rival_fijo_members fm
               WHERE fm.fijo_id = m.fijo_id AND fm.player_id = v_actor
                 AND fm.role = 'admin' AND fm.left_at IS NULL)
  ) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  IF NOT m.booking_linked THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF now() >= s.starts_at + interval '7 days' THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  UPDATE rival_matchdays
    SET booking_id = NULL, booking_linked = false, booking_link_source = NULL
    WHERE id = m.id;
END;
$$;

-- ─── Lectura para La cancha ─────────────────────────────────────────────────
-- De dónde salió el turno y qué puede hacer quien mira: vincular (sin turno
-- vigente, hasta 7 días después), desvincular (con turno vinculado) y si se le
-- ofrece el campo de nombre. Fuera de quien gestiona, todo en false y sin origen.
CREATE FUNCTION rival_md_link_info(p_code text, p_in_list boolean)
RETURNS TABLE (link_source text, can_link boolean, can_unlink boolean, by_name boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor  uuid := rival_actor();
  m        rival_matchdays;
  s        record;
  v_manage boolean;
  v_admin  boolean;
  v_window boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE invite_code = p_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  v_admin := m.fijo_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM rival_fijo_members fm
    WHERE fm.fijo_id = m.fijo_id AND fm.player_id = v_actor
      AND fm.role = 'admin' AND fm.left_at IS NULL
  );
  v_manage := m.creator_player_id = v_actor OR v_admin;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  v_window := m.status = 'open' AND now() < s.starts_at + interval '7 days';
  RETURN QUERY SELECT
    CASE WHEN v_manage AND m.booking_linked THEN COALESCE(m.booking_link_source, 'own') END,
    v_manage AND v_window AND s.booking_state <> 'verified',
    v_manage AND v_window AND m.booking_linked,
    v_manage AND (COALESCE(p_in_list, false) OR v_admin);
END;
$$;

-- ─── Baja de cuenta: un partido que ya empezó no se cancela ─────────────────
-- Misma firma y mismo SET search_path que la 130 (solo el worker). Cambios:
--   (a) cancela solo los partidos del creador cuya hora VIGENTE es futura: uno
--       ya jugado se queda (con su resultado, entrega 3);
--   (b) en un partido que ya empezó borra el lugar de la persona pero no sube a
--       nadie del banco (`rival_md_settle` no corre sobre un acta cerrada);
--   (c) borra su conteo de búsquedas por nombre.
-- Orden de candados igual que antes: todos los partidos a tocar en orden de id.
CREATE OR REPLACE FUNCTION rival_md_release_player(p_player uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_md   uuid;
  v_fijo uuid;
BEGIN
  PERFORM 1 FROM rival_matchdays m
    WHERE m.id IN (
      SELECT id FROM rival_matchdays WHERE creator_player_id = p_player AND status = 'open'
      UNION
      SELECT x.matchday_id FROM rival_matchday_entries x
      WHERE x.player_id = p_player OR x.added_by_player_id = p_player
    )
    ORDER BY m.id
    FOR UPDATE;

  UPDATE rival_matchdays m
    SET status = 'canceled', canceled_at = now(), canceled_by = NULL
    WHERE m.creator_player_id = p_player AND m.status = 'open'
      AND (SELECT s.starts_at FROM rival_md_booking_state(m.id) s) > now();

  FOR v_md IN
    SELECT DISTINCT x.matchday_id
    FROM rival_matchday_entries x
    WHERE x.player_id = p_player OR x.added_by_player_id = p_player
    ORDER BY 1
  LOOP
    DELETE FROM rival_matchday_entries x
      WHERE x.matchday_id = v_md
        AND (x.player_id = p_player
          OR (x.origin = 'guest' AND x.added_by_player_id = p_player AND x.player_id IS NULL));
    UPDATE rival_matchday_entries SET added_by_player_id = NULL
      WHERE matchday_id = v_md AND added_by_player_id = p_player;
    IF (SELECT s.starts_at FROM rival_md_booking_state(v_md) s) > now() THEN
      PERFORM rival_md_settle(v_md);
    END IF;
    PERFORM rival_md_recount(v_md);
  END LOOP;

  FOR v_fijo IN
    SELECT fm.fijo_id FROM rival_fijo_members fm
    WHERE fm.player_id = p_player AND fm.left_at IS NULL AND fm.role = 'admin'
  LOOP
    UPDATE rival_fijo_members SET role = 'admin'
      WHERE (fijo_id, player_id) = (
        SELECT fm.fijo_id, fm.player_id FROM rival_fijo_members fm
        WHERE fm.fijo_id = v_fijo AND fm.player_id <> p_player AND fm.left_at IS NULL
        ORDER BY fm.joined_at, fm.player_id
        LIMIT 1
      );
  END LOOP;
  UPDATE rival_fijo_members SET left_at = now(), role = 'member'
    WHERE player_id = p_player AND left_at IS NULL;

  DELETE FROM rival_player_cards WHERE player_id = p_player;
  DELETE FROM rival_link_attempts WHERE player_id = p_player;
END;
$$;

-- ─── Grants de funciones ────────────────────────────────────────────────────
-- Mismo patrón que la 130: REVOKE de PUBLIC/anon/authenticated/app para todas;
-- la app recibe solo las de primer nivel; los helpers no tienen EXECUTE para
-- nadie. `rival_md_release_player` conserva su grant al worker (CREATE OR
-- REPLACE no toca los permisos), pero se repite por las dudas.
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_md_name_words(text)',
    'rival_md_name_matches(text[], text)',
    'rival_md_grid_candidates(uuid, timestamptz, integer, uuid, uuid)',
    'rival_md_link_count(uuid, text, boolean, uuid[])',
    'rival_md_grid_search(uuid, uuid, timestamptz, integer, uuid, uuid, text, uuid, boolean, boolean)',
    'rival_md_find_grid(uuid, timestamptz, uuid, text, boolean)',
    'rival_md_link_grid(text, uuid, text, boolean, boolean)',
    'rival_md_unlink(text)',
    'rival_md_link_info(text, boolean)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_md_find_grid(uuid, timestamptz, uuid, text, boolean)',
    'rival_md_link_grid(text, uuid, text, boolean, boolean)',
    'rival_md_unlink(text)',
    'rival_md_link_info(text, boolean)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;

  EXECUTE 'REVOKE EXECUTE ON FUNCTION rival_md_release_player(uuid) FROM PUBLIC';
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION rival_md_release_player(uuid) FROM %I', r);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION rival_md_release_player(uuid) TO turnogol_worker';
  END IF;
END $$;
