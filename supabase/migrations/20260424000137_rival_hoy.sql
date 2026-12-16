-- 137: RIVAL Fase 1, Sprint 3, entrega 3 — Hoy y Canchas: el aviso cuando el
-- complejo mueve o cancela el turno, la pantalla Hoy y "Pedí tu cancha".
-- Decisión del dueño del 2026-12-15: docs/producto/rival.md.
--
-- Aditiva sobre la 130 a la 136: dos columnas y un trigger en `rival_matchdays`,
-- una tabla nueva (`rival_venue_requests`), cinco funciones nuevas y tres
-- redefinidas con la misma firma (`rival_md_booking_state`, `rival_md_create` y
-- `rival_md_release_player`).
--
-- Mismo régimen que la 130: las tablas sin permisos para `turnogol_app`; todo
-- pasa por funciones SECURITY DEFINER con `SET search_path`. Nunca se escribe ni
-- se lockea `bookings` ni `players`, y no hay triggers sobre `bookings`.
--
-- Rollback manual (nada lo usa fuera de RIVAL Fase 1):
--   DROP FUNCTION rival_md_change(text), rival_md_ack_change(text, timestamptz, uuid),
--     rival_home(), rival_venue_request(text, text, text, text);
--   -- volver a crear rival_md_release_player y rival_md_create con el cuerpo de
--   -- la 136, y rival_md_booking_state con el de la 130; después:
--   DROP TRIGGER trg_rival_matchdays_seen ON rival_matchdays;
--   DROP FUNCTION rival_md_mark_seen();
--   ALTER TABLE rival_matchdays DROP COLUMN seen_court_id, DROP COLUMN seen_starts_at;
--   DROP TABLE rival_venue_requests;

-- ─── Lo que el grupo vio del turno ──────────────────────────────────────────
-- Sin FK a `courts`: borrar una cancha no tiene que frenarse por esto.
ALTER TABLE rival_matchdays
  ADD COLUMN seen_starts_at timestamptz,
  ADD COLUMN seen_court_id  uuid;

COMMENT ON COLUMN rival_matchdays.seen_starts_at IS
  'Hora del turno que el grupo vio por última vez. Si la reserva dice otra cosa, el complejo la movió.';
COMMENT ON COLUMN rival_matchdays.seen_court_id IS
  'Cancha del turno que el grupo vio por última vez (sin FK a propósito).';

-- Los partidos ya vinculados arrancan con su turno de hoy.
UPDATE rival_matchdays m
  SET seen_starts_at = b.starts_at, seen_court_id = b.court_id
  FROM bookings b
  WHERE b.id = m.booking_id;

-- Al vincular un turno se guarda su hora y su cancha. Va en la tabla de RIVAL,
-- no en `bookings`. El `SET NULL` que dispara el panel al borrar un turno no lo
-- ejecuta: lo excluye la condición.
CREATE FUNCTION rival_md_mark_seen()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  SELECT b.starts_at, b.court_id INTO NEW.seen_starts_at, NEW.seen_court_id
    FROM bookings b
    WHERE b.id = NEW.booking_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rival_matchdays_seen
  BEFORE INSERT OR UPDATE OF booking_id ON rival_matchdays
  FOR EACH ROW
  WHEN (NEW.booking_id IS NOT NULL)
  EXECUTE FUNCTION rival_md_mark_seen();

-- ─── La hora de un turno perdido (redefine la 130) ──────────────────────────
-- Único cambio: si el complejo movió el turno y después lo canceló, vale la hora
-- que tenía al cancelarse (o la última vista, si la reserva ya no existe) y no la
-- original. Con la original el partido "ya había pasado" y el aviso se perdía.
CREATE OR REPLACE FUNCTION rival_md_booking_state(p_matchday uuid)
RETURNS TABLE (booking_state text, starts_at timestamptz, court_name text)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT
    CASE
      WHEN NOT m.booking_linked THEN 'unlinked'
      WHEN b.id IS NOT NULL AND b.status IN ('confirmed', 'completed') THEN 'verified'
      ELSE 'lost'
    END,
    CASE WHEN m.booking_linked THEN COALESCE(b.starts_at, m.seen_starts_at, m.starts_at)
         ELSE m.starts_at END,
    CASE WHEN b.id IS NOT NULL AND b.status IN ('confirmed', 'completed')
         THEN c.name ELSE NULL END
  FROM rival_matchdays m
  LEFT JOIN bookings b ON b.id = m.booking_id
  LEFT JOIN courts c ON c.id = b.court_id
  WHERE m.id = p_matchday
$$;

-- ─── Cambio de turno ────────────────────────────────────────────────────────
-- Una fila solo si hay algo para avisar y el partido no empezó:
--   moved    = la reserva sigue viva y tiene otra hora u otra cancha;
--   canceled = tuvo turno y ya no.
-- Solo con sesión. Sin personas.
CREATE FUNCTION rival_md_change(p_code text)
RETURNS TABLE (
  kind               text,
  seen_starts_at     timestamptz,
  seen_court_name    text,
  starts_at          timestamptz,
  court_id           uuid,
  court_name         text,
  format             integer,
  format_changed     boolean,
  canceled_by_player boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT 'moved'::text, m.seen_starts_at, sc.name, b.starts_at, b.court_id, c.name,
         c.format::int,
         b.court_id IS DISTINCT FROM m.seen_court_id AND c.format <> m.format,
         false
  FROM rival_matchdays m
  JOIN bookings b ON b.id = m.booking_id AND b.status IN ('confirmed', 'completed')
  JOIN courts c ON c.id = b.court_id
  LEFT JOIN courts sc ON sc.id = m.seen_court_id
  WHERE rival_actor() IS NOT NULL AND m.invite_code = p_code AND m.status = 'open'
    AND m.booking_linked AND b.starts_at > now() AND m.seen_starts_at IS NOT NULL
    AND (b.starts_at IS DISTINCT FROM m.seen_starts_at
      OR b.court_id IS DISTINCT FROM m.seen_court_id)
  UNION ALL
  SELECT 'canceled'::text, m.seen_starts_at, sc.name,
         s.starts_at, NULL::uuid, NULL::text, NULL::int, false,
         COALESCE(b.canceled_by::text = 'player', false)
  FROM rival_matchdays m
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  LEFT JOIN bookings b ON b.id = m.booking_id
  LEFT JOIN courts sc ON sc.id = m.seen_court_id
  WHERE rival_actor() IS NOT NULL AND m.invite_code = p_code AND m.status = 'open'
    AND s.booking_state = 'lost' AND s.starts_at > now()
$$;

-- "Ya avisé": quien gestiona da por visto el cambio para todos, y solo lo que
-- tenía en pantalla. Si el complejo lo volvió a mover, no hace nada (`false`).
CREATE FUNCTION rival_md_ack_change(p_code text, p_starts_at timestamptz, p_court_id uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  m       rival_matchdays;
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
  IF NOT rival_md_can_manage(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  -- El JavaScript trabaja en milisegundos.
  UPDATE rival_matchdays md
    SET seen_starts_at = b.starts_at, seen_court_id = b.court_id
    FROM bookings b
    WHERE md.id = m.id AND md.status = 'open' AND b.id = md.booking_id
      AND b.status IN ('confirmed', 'completed')
      AND date_trunc('milliseconds', b.starts_at) = date_trunc('milliseconds', p_starts_at)
      AND b.court_id = p_court_id;
  RETURN FOUND;
END;
$$;

-- ─── Hoy ────────────────────────────────────────────────────────────────────
-- Todo lo de la pantalla en una sola lectura, por `kind`:
--   match   = mis partidos próximos y los de mis Fijos, del más cercano al más lejano;
--   result  = el último que puedo cargar (7 días);
--   booking = mi próxima reserva online sin partido;
--   fijo    = cada Fijo mío con mi puesto en la tabla; `starts_at` viene solo si
--             no hay fecha armada en los próximos 7 días.
CREATE FUNCTION rival_home()
RETURNS TABLE (
  kind              text,
  code              text,
  booking_id        uuid,
  fijo_id           uuid,
  fijo_name         text,
  name_is_custom    boolean,
  weekday           smallint,
  local_time        time,
  tenant_name       text,
  court_name        text,
  format            integer,
  starts_at         timestamptz,
  max_starters      integer,
  starters_count    integer,
  goalkeepers_count integer,
  my_status         text,
  my_team           text,
  booking_state     text,
  moved             boolean,
  table_rank        integer,
  table_points      integer,
  table_dates       integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  v_tz    constant text := 'America/Argentina/Buenos_Aires';
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;

  RETURN QUERY
  WITH mine AS (
    SELECT m.id FROM rival_matchdays m WHERE m.creator_player_id = v_actor
    UNION
    SELECT e.matchday_id FROM rival_matchday_entries e WHERE e.player_id = v_actor
    UNION
    SELECT m.id FROM rival_fijo_members fm
      JOIN rival_fijos f ON f.id = fm.fijo_id AND f.archived_at IS NULL
      JOIN rival_matchdays m ON m.fijo_id = f.id
      WHERE fm.player_id = v_actor AND fm.left_at IS NULL
  )
  SELECT 'match'::text, m.invite_code, NULL::uuid, m.fijo_id, f.name,
         COALESCE(f.name_is_custom, false), f.weekday, f.local_time, t.name, s.court_name,
         m.format, s.starts_at, m.max_starters, m.starters_count, m.goalkeepers_count,
         me.status, me.team, s.booking_state,
         COALESCE(
           s.booking_state = 'verified' AND m.seen_starts_at IS NOT NULL
             AND (b.starts_at IS DISTINCT FROM m.seen_starts_at
               OR b.court_id IS DISTINCT FROM m.seen_court_id),
           false),
         NULL::int, NULL::int, NULL::int
  FROM mine
  JOIN rival_matchdays m ON m.id = mine.id
  JOIN tenants t ON t.id = m.tenant_id
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  LEFT JOIN bookings b ON b.id = m.booking_id
  LEFT JOIN rival_fijos f ON f.id = m.fijo_id
  LEFT JOIN rival_matchday_entries me ON me.matchday_id = m.id AND me.player_id = v_actor
  WHERE m.status = 'open' AND s.starts_at > now()
  ORDER BY s.starts_at, m.id
  LIMIT 8;

  RETURN QUERY
  SELECT 'result'::text, m.invite_code, NULL::uuid, m.fijo_id, f.name,
         COALESCE(f.name_is_custom, false), f.weekday, f.local_time, t.name, s.court_name,
         m.format, s.starts_at, NULL::int, NULL::int, NULL::int, NULL::text, NULL::text,
         s.booking_state, false, NULL::int, NULL::int, NULL::int
  FROM rival_matchdays m
  JOIN tenants t ON t.id = m.tenant_id
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  LEFT JOIN rival_fijos f ON f.id = m.fijo_id
  -- El piso por `m.starts_at` deja fuera los partidos viejos sin calcularles el turno.
  WHERE m.status = 'open' AND m.starts_at > now() - interval '90 days'
    AND s.booking_state <> 'lost' AND s.starts_at <= now()
    AND s.starts_at > now() - interval '7 days'
    AND (m.creator_player_id = v_actor
      OR m.fijo_id IN (SELECT fm.fijo_id FROM rival_fijo_members fm
                       WHERE fm.player_id = v_actor AND fm.role = 'admin' AND fm.left_at IS NULL))
    AND rival_md_can_manage(m.id, v_actor)
    AND NOT EXISTS (SELECT 1 FROM rival_matchday_results r WHERE r.matchday_id = m.id)
  ORDER BY s.starts_at DESC, m.id
  LIMIT 1;

  RETURN QUERY
  SELECT 'booking'::text, NULL::text, b.id, NULL::uuid, NULL::text, false, NULL::smallint,
         NULL::time, t.name, c.name, c.format::int, b.starts_at, NULL::int, NULL::int, NULL::int,
         NULL::text, NULL::text, 'verified'::text, false, NULL::int, NULL::int, NULL::int
  FROM bookings b
  JOIN courts c ON c.id = b.court_id
  JOIN tenants t ON t.id = b.tenant_id
  WHERE b.player_id = v_actor AND b.status = 'confirmed' AND b.type = 'spontaneous'
    AND b.created_by_staff IS NULL
    AND b.starts_at > now()
    -- La misma ventana con la que se arma un partido (`rival-window.ts`).
    AND (b.starts_at AT TIME ZONE v_tz)::date <= (now() AT TIME ZONE v_tz)::date + 7
    AND NOT EXISTS (SELECT 1 FROM rival_matchdays m
                    WHERE m.booking_id = b.id AND m.status = 'open')
    AND NOT EXISTS (SELECT 1 FROM rival_matches rm
                    WHERE rm.booking_id = b.id AND rm.status = 'open')
  ORDER BY b.starts_at, b.id
  LIMIT 1;

  RETURN QUERY
  SELECT 'fijo'::text, NULL::text, NULL::uuid, f.id, f.name, f.name_is_custom, f.weekday,
         f.local_time, t.name, NULL::text, NULL::int,
         CASE WHEN NOT EXISTS (
                SELECT 1 FROM rival_matchdays m
                CROSS JOIN LATERAL rival_md_booking_state(m.id) s
                WHERE m.fijo_id = f.id AND s.starts_at > now()
                  AND s.starts_at <= now() + interval '7 days')
              THEN nx.starts_at END,
         NULL::int, NULL::int, NULL::int, NULL::text, NULL::text, NULL::text, false,
         tb.pos::int, tb.points,
         (SELECT count(*)::int FROM rival_fijo_counted(f.id))
  FROM rival_fijo_members fm
  JOIN rival_fijos f ON f.id = fm.fijo_id AND f.archived_at IS NULL
  JOIN tenants t ON t.id = f.tenant_id
  CROSS JOIN LATERAL (
    SELECT (d.day::date + f.local_time) AT TIME ZONE v_tz AS starts_at
    FROM generate_series(
           (now() AT TIME ZONE v_tz)::date,
           (now() AT TIME ZONE v_tz)::date + 7,
           interval '1 day') AS d(day)
    WHERE extract(isodow FROM d.day) = f.weekday
      AND (d.day::date + f.local_time) AT TIME ZONE v_tz > now()
    ORDER BY 1
    LIMIT 1
  ) nx
  LEFT JOIN LATERAL (
    SELECT x.pos, x.points
    FROM rival_fijo_table(f.id) WITH ORDINALITY
      AS x(nickname, points, played, wins, streak, goals, is_me, pos)
    WHERE x.is_me
  ) tb ON true
  WHERE fm.player_id = v_actor AND fm.left_at IS NULL
  ORDER BY nx.starts_at, f.id;
END;
$$;

-- ─── Pedí tu cancha ─────────────────────────────────────────────────────────
-- Un pedido dice qué complejo falta, sin contacto de ninguna persona. La cuenta
-- queda para el tope diario y el export; la baja la anula. Se borra a los 12 meses.
CREATE TABLE rival_venue_requests (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id  uuid        REFERENCES players(id),
  venue_name text        NOT NULL,
  city       text        NOT NULL,
  instagram  text,
  frequency  text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rival_venue_requests_name_check CHECK (
    char_length(venue_name) BETWEEN 2 AND 60 AND venue_name = btrim(venue_name)
    AND venue_name !~ '[[:cntrl:]]'),
  CONSTRAINT rival_venue_requests_city_check CHECK (
    char_length(city) BETWEEN 2 AND 60 AND city = btrim(city) AND city !~ '[[:cntrl:]]'),
  CONSTRAINT rival_venue_requests_instagram_check CHECK (
    instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  CONSTRAINT rival_venue_requests_frequency_check CHECK (frequency IN ('weekly', 'sometimes'))
);
CREATE INDEX idx_rival_venue_requests_player
  ON rival_venue_requests (player_id, created_at) WHERE player_id IS NOT NULL;
COMMENT ON TABLE rival_venue_requests IS
  'Pedidos de "Pedí tu cancha": complejo y localidad, sin contacto de personas. 12 meses.';

ALTER TABLE rival_venue_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE rival_venue_requests FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  r text;
BEGIN
  REVOKE ALL ON rival_venue_requests FROM PUBLIC;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app', 'turnogol_worker'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON rival_venue_requests FROM %I', r);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    GRANT SELECT, DELETE ON rival_venue_requests TO turnogol_worker;
  END IF;
END $$;

-- El id del pedido guardado, o NULL si ya usó los 3 del día (día argentino).
CREATE FUNCTION rival_venue_request(
  p_venue     text,
  p_city      text,
  p_instagram text,
  p_frequency text
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor     uuid := rival_actor();
  v_venue     text := btrim(COALESCE(p_venue, ''));
  v_city      text := btrim(COALESCE(p_city, ''));
  v_instagram text := NULLIF(ltrim(btrim(COALESCE(p_instagram, '')), '@'), '');
  v_tz        constant text := 'America/Argentina/Buenos_Aires';
  v_id        uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  IF char_length(v_venue) NOT BETWEEN 2 AND 60 OR v_venue ~ '[[:cntrl:]]'
     OR char_length(v_city) NOT BETWEEN 2 AND 60 OR v_city ~ '[[:cntrl:]]'
     OR (v_instagram IS NOT NULL AND v_instagram !~ '^[A-Za-z0-9._]{1,30}$')
     OR p_frequency IS NULL OR p_frequency NOT IN ('weekly', 'sometimes') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  -- Dos envíos a la vez no pasan el tope.
  PERFORM pg_advisory_xact_lock(hashtextextended('rival_venue:' || v_actor::text, 0));
  IF (SELECT count(*) FROM rival_venue_requests q
        WHERE q.player_id = v_actor
          AND (q.created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date) >= 3 THEN
    RETURN NULL;
  END IF;
  INSERT INTO rival_venue_requests (player_id, venue_name, city, instagram, frequency)
  VALUES (v_actor, v_venue, v_city, v_instagram, p_frequency)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- ─── Armar partido (redefine la 136) ────────────────────────────────────────
-- Único cambio: "Armar en otro horario" en un Fijo no devuelve el partido cuyo
-- turno canceló el complejo.
CREATE OR REPLACE FUNCTION rival_md_create(
  p_tenant_id    uuid,
  p_kind         text,
  p_fijo_id      uuid,
  p_booking_id   uuid,
  p_starts_at    timestamptz,
  p_format       integer,
  p_max_starters integer,
  p_creator_role text
)
RETURNS TABLE (matchday_id uuid, invite_code text, created boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor    uuid := rival_actor();
  v_starts   timestamptz := p_starts_at;
  v_format   integer := p_format;
  v_fijo     uuid := p_fijo_id;
  v_booking  record;
  v_local    timestamp;
  v_weekday  smallint;
  v_tenant   text;
  v_id       uuid;
  v_code     text;
  v_active   integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_kind NOT IN ('casual', 'fijo') OR p_creator_role NOT IN ('field', 'goalkeeper', 'none') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF p_kind = 'casual' AND p_fijo_id IS NOT NULL THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;

  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  -- Que el complejo exista; si es visible al público lo valida la capa TS
  -- (publicTenantVisibilityConds), igual que v1.
  SELECT t.name INTO v_tenant FROM tenants t WHERE t.id = p_tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_tenant_unavailable';
  END IF;
  IF rival_is_banned(v_actor, p_tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;

  IF p_booking_id IS NOT NULL THEN
    SELECT b.player_id, b.tenant_id, b.status::text AS status, b.starts_at, c.format
      INTO v_booking
      FROM bookings b JOIN courts c ON c.id = b.court_id
      WHERE b.id = p_booking_id;
    IF NOT FOUND
       OR v_booking.player_id IS DISTINCT FROM v_actor
       OR v_booking.tenant_id IS DISTINCT FROM p_tenant_id
       OR v_booking.status <> 'confirmed' THEN
      RAISE EXCEPTION 'rival_booking_mismatch';
    END IF;
    v_starts := v_booking.starts_at;
    v_format := v_booking.format;
    -- Convivencia con v1: una reserva, un solo partido.
    IF EXISTS (
      SELECT 1 FROM rival_matches rm WHERE rm.booking_id = p_booking_id AND rm.status = 'open'
    ) THEN
      RAISE EXCEPTION 'rival_booking_has_match';
    END IF;
  END IF;

  IF v_starts IS NULL OR v_format IS NULL OR v_format NOT BETWEEN 4 AND 11 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF v_starts <= now() THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  IF v_starts > now() + interval '60 days' THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF p_max_starters IS NULL OR p_max_starters NOT BETWEEN v_format * 2 AND v_format * 2 + 4 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;

  -- Serializa las altas del mismo creador (tope de activos y reuso).
  PERFORM pg_advisory_xact_lock(hashtextextended('rival_md_org:' || v_actor::text, 0));

  IF p_kind = 'fijo' THEN
    IF v_fijo IS NOT NULL THEN
      PERFORM 1 FROM rival_fijos f
        WHERE f.id = v_fijo AND f.tenant_id = p_tenant_id AND f.archived_at IS NULL
        FOR NO KEY UPDATE;
      IF NOT FOUND OR NOT EXISTS (
        SELECT 1 FROM rival_fijo_members fm
        WHERE fm.fijo_id = v_fijo AND fm.player_id = v_actor AND fm.left_at IS NULL
      ) THEN
        RAISE EXCEPTION 'rival_fijo_forbidden';
      END IF;
    ELSE
      v_local := date_trunc('minute', v_starts AT TIME ZONE 'America/Argentina/Buenos_Aires');
      v_weekday := extract(isodow FROM v_local)::smallint;
      SELECT f.id INTO v_fijo FROM rival_fijos f
        WHERE f.created_by_player_id = v_actor AND f.tenant_id = p_tenant_id
          AND f.weekday = v_weekday AND f.local_time = v_local::time
          AND f.archived_at IS NULL AND f.creator_left_at IS NULL
        FOR NO KEY UPDATE;
      IF v_fijo IS NULL THEN
        INSERT INTO rival_fijos (tenant_id, created_by_player_id, name, weekday, local_time)
        VALUES (
          p_tenant_id, v_actor,
          rival_fijo_auto_name(v_weekday, v_local::time, v_tenant),
          v_weekday, v_local::time
        )
        ON CONFLICT (created_by_player_id, tenant_id, weekday, local_time)
          WHERE archived_at IS NULL AND creator_left_at IS NULL
        DO NOTHING
        RETURNING id INTO v_fijo;
        IF v_fijo IS NULL THEN
          RAISE EXCEPTION 'rival_conflict';
        END IF;
        INSERT INTO rival_fijo_members (fijo_id, player_id, role)
        VALUES (v_fijo, v_actor, 'admin');
      END IF;
    END IF;
  END IF;

  -- La fecha del Fijo que se quedó sin turno no frena a la nueva: se cierra acá,
  -- y solo si quien arma la puede gestionar.
  IF v_fijo IS NOT NULL THEN
    -- Primero el candado: si otro le está vinculando un turno, se lo vuelve a mirar después.
    PERFORM 1 FROM rival_matchdays m
      WHERE m.status = 'open' AND m.fijo_id = v_fijo AND m.starts_at = v_starts
      FOR UPDATE;
    UPDATE rival_matchdays m
      SET status = 'canceled', canceled_at = now(), canceled_by = v_actor
      WHERE m.status = 'open' AND m.fijo_id = v_fijo AND m.starts_at = v_starts
        AND rival_md_can_manage(m.id, v_actor)
        AND (SELECT s.booking_state FROM rival_md_booking_state(m.id) s) = 'lost';
  END IF;

  -- ¿Ya hay partido abierto para esta reserva o esta fecha del Fijo?
  SELECT m.id, m.invite_code INTO v_id, v_code
    FROM rival_matchdays m
    WHERE m.status = 'open'
      AND ((p_booking_id IS NOT NULL AND m.booking_id = p_booking_id)
        OR (v_fijo IS NOT NULL AND m.fijo_id = v_fijo AND m.starts_at = v_starts));
  IF FOUND THEN
    RETURN QUERY SELECT v_id, v_code, false;
    RETURN;
  END IF;

  SELECT count(*) INTO v_active
    FROM rival_matchdays m
    WHERE m.creator_player_id = v_actor AND m.status = 'open' AND m.starts_at > now();
  IF v_active >= 3 THEN
    RAISE EXCEPTION 'rival_limit_active';
  END IF;

  INSERT INTO rival_matchdays (
    invite_code, tenant_id, creator_player_id, kind, fijo_id, booking_id, booking_linked,
    starts_at, format, max_starters
  ) VALUES (
    rival_md_generate_code(), p_tenant_id, v_actor, p_kind, v_fijo, p_booking_id,
    p_booking_id IS NOT NULL, v_starts, v_format, p_max_starters
  )
  ON CONFLICT DO NOTHING
  RETURNING id, rival_matchdays.invite_code INTO v_id, v_code;

  IF v_id IS NULL THEN
    -- Otro miembro del Fijo armó la misma fecha en paralelo: se devuelve ese.
    SELECT m.id, m.invite_code INTO v_id, v_code
      FROM rival_matchdays m
      WHERE m.status = 'open'
        AND ((p_booking_id IS NOT NULL AND m.booking_id = p_booking_id)
          OR (v_fijo IS NOT NULL AND m.fijo_id = v_fijo AND m.starts_at = v_starts));
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'rival_conflict';
    END IF;
    RETURN QUERY SELECT v_id, v_code, false;
    RETURN;
  END IF;

  IF p_creator_role <> 'none' THEN
    UPDATE rival_matchdays SET entry_seq = 1 WHERE id = v_id;
    INSERT INTO rival_matchday_entries (matchday_id, origin, player_id, role, status, queue_seq)
    VALUES (v_id, 'self', v_actor, p_creator_role, 'starter', 1);
    PERFORM rival_md_recount(v_id);
  END IF;

  RETURN QUERY SELECT v_id, v_code, true;
END;
$$;

-- ─── Baja de cuenta (redefine la 136) ───────────────────────────────────────
-- Único cambio: anula la cuenta en sus pedidos de cancha.
CREATE OR REPLACE FUNCTION rival_md_release_player(p_player uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_md    uuid;
  v_fijo  uuid;
  v_fijos uuid[];
BEGIN
  SELECT COALESCE(array_agg(l.id), '{}') INTO v_fijos FROM (
    SELECT f.id FROM rival_fijos f
    WHERE f.created_by_player_id = p_player
      OR f.id IN (SELECT fm.fijo_id FROM rival_fijo_members fm WHERE fm.player_id = p_player)
    ORDER BY f.id
    FOR NO KEY UPDATE
  ) l;

  PERFORM 1 FROM rival_matchdays m
    WHERE m.id IN (
      SELECT id FROM rival_matchdays WHERE creator_player_id = p_player AND status = 'open'
      UNION
      SELECT x.matchday_id FROM rival_matchday_entries x
      WHERE x.player_id = p_player OR x.added_by_player_id = p_player
      UNION
      SELECT r.matchday_id FROM rival_matchday_results r WHERE r.saved_by = p_player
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

  UPDATE rival_matchday_results SET saved_by = NULL WHERE saved_by = p_player;

  FOR v_fijo IN
    SELECT fm.fijo_id FROM rival_fijo_members fm
    WHERE fm.player_id = p_player AND fm.left_at IS NULL AND fm.role = 'admin'
    ORDER BY fm.fijo_id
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

  UPDATE rival_fijos SET creator_left_at = now()
    WHERE created_by_player_id = p_player AND creator_left_at IS NULL;
  UPDATE rival_fijos f SET archived_at = now()
    WHERE f.id = ANY (v_fijos) AND f.archived_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM rival_fijo_members fm
                      WHERE fm.fijo_id = f.id AND fm.left_at IS NULL);

  DELETE FROM rival_player_cards WHERE player_id = p_player;
  DELETE FROM rival_link_attempts WHERE player_id = p_player;
  UPDATE rival_venue_requests SET player_id = NULL WHERE player_id = p_player;
END;
$$;

-- ─── Grants de funciones ────────────────────────────────────────────────────
-- Mismo patrón que la 136. La redefinida conserva los permisos que ya tenía.
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_md_mark_seen()',
    'rival_md_change(text)',
    'rival_md_ack_change(text, timestamptz, uuid)',
    'rival_home()',
    'rival_venue_request(text, text, text, text)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_md_change(text)',
    'rival_md_ack_change(text, timestamptz, uuid)',
    'rival_home()',
    'rival_venue_request(text, text, text, text)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;
END $$;
