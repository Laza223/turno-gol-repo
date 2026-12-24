-- 146: RIVAL Fase 1 — lo que falta antes de abrirlo a todos. docs/producto/rival.md.
--
-- 1. Encontrar un turno por nombre pide dos palabras (nombre y apellido).
-- 2. El super admin puede soltar un turno mal tomado, y quien lo tomó no lo recupera.
-- 3. Suspender en RIVAL: tabla propia y su chequeo.
-- 4. Los avisos "Se busca" se leen sin sesión y por complejo, y tienen alerta por mail.
--
-- Aditiva sobre la 130 a la 145: tablas nuevas `rival_link_vetoes` y `rival_suspensions`;
-- columna `rival_alert_sends.search_id` (y `match_id` deja de ser obligatoria: va una de las
-- dos); una medida más en `rival_person_reports.actions`. Redefine con la misma firma y los
-- mismos permisos, partiendo de su última versión: `rival_md_name_matches` y
-- `rival_md_grid_candidates` (131), `rival_search_state` (142), `rival_board`, `_board_match` y
-- `_board_tenants` (119) y `rival_mod_measure` (145).
--
-- Mismo régimen que la 130 a la 145: RLS + FORCE sin policies, cero permisos para
-- `turnogol_app`; funciones SECURITY DEFINER con `SET search_path`. Nunca se escribe ni se
-- lockea `bookings` ni `players`, y no hay triggers sobre `bookings`. Sin texto libre.
--
-- Orden de candados: el de la 145 (partido → búsqueda → veto).
--
-- Rollback manual: volver a crear las siete funciones redefinidas con su versión anterior; DROP
-- de las funciones nuevas; DROP TABLE rival_link_vetoes, rival_suspensions. La columna y los
-- CHECK más amplios pueden quedar.

-- ─── Nombre y apellido ──────────────────────────────────────────────────────

-- Como en la 131 (cada palabra buscada es igual a una anotada, o una es el comienzo de la otra
-- con 4+ letras), y además tienen que coincidir DOS palabras anotadas distintas: con "Juan" se
-- llegaba al turno de cualquier Juan. "Juan Juancito" contra "Juan Pérez" cuenta una sola.
-- Un turno anotado con una sola palabra no se encuentra por nombre, a propósito.
CREATE OR REPLACE FUNCTION rival_md_name_matches(p_search text[], p_booked text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  WITH pairs AS (
    SELECT s.w AS wanted, b.w AS booked
    FROM (SELECT DISTINCT w FROM unnest(p_search) AS u(w)) s
    JOIN (SELECT DISTINCT w FROM unnest(rival_md_name_words(p_booked)) AS u(w)) b
      ON b.w = s.w
         OR (char_length(s.w) >= 4 AND char_length(b.w) >= 4
             AND (left(b.w, char_length(s.w)) = s.w OR left(s.w, char_length(b.w)) = b.w))
  )
  SELECT count(DISTINCT wanted) >= 2
     AND count(DISTINCT booked) >= 2
     AND count(DISTINCT wanted) = (SELECT count(DISTINCT w) FROM unnest(p_search) AS u(w))
  FROM pairs
$$;

-- ─── Tablas ─────────────────────────────────────────────────────────────────

-- A quién se le sacó qué turno. Sin FK a `bookings` a propósito: una FK toma un candado sobre
-- la reserva. La limpieza la borra a los 90 días (un turno se vincula hasta 60 días antes).
CREATE TABLE rival_link_vetoes (
  booking_id uuid        NOT NULL,
  player_id  uuid        NOT NULL REFERENCES players(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (booking_id, player_id)
);
CREATE INDEX idx_rival_link_vetoes_player ON rival_link_vetoes (player_id);

-- `ends_at` NULL = hasta que se levante. Una sola sin levantar por persona: suspender de nuevo
-- levanta la anterior.
CREATE TABLE rival_suspensions (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id  uuid        NOT NULL REFERENCES players(id),
  reason     text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  ends_at    timestamptz,
  lifted_at  timestamptz,
  CONSTRAINT rival_suspensions_reason_check CHECK (reason IN (
    'aggression', 'no_show', 'offensive', 'whatsapp_spam', 'underage', 'foreign_booking')),
  CONSTRAINT rival_suspensions_ends_check CHECK (ends_at IS NULL OR ends_at > created_at)
);
CREATE UNIQUE INDEX uq_rival_suspensions_current ON rival_suspensions (player_id)
  WHERE lifted_at IS NULL;
CREATE INDEX idx_rival_suspensions_player ON rival_suspensions (player_id);

COMMENT ON TABLE rival_link_vetoes IS
  'Turnos que el super admin soltó y quién los tenía tomados en RIVAL: esa cuenta no los vuelve a vincular por nombre. Deny-all para la app.';
COMMENT ON TABLE rival_suspensions IS
  'Suspensiones de RIVAL, con motivo cerrado. Las pone y las levanta el super admin. No tocan reservas. La app solo lee la propia, por función.';

DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rival_link_vetoes', 'rival_suspensions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app', 'turnogol_worker'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
    -- El worker muestra, exporta y purga. Escribir pasa por las funciones `rival_mod_*`.
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
      EXECUTE format('GRANT SELECT, DELETE ON %I TO turnogol_worker', t);
    END IF;
  END LOOP;
END $$;

-- La alerta por mail también sale por un aviso nuevo. Sigue siendo una por día y por jugador
-- (`uq_rival_alert_sends_player_day`), venga de donde venga.
ALTER TABLE rival_alert_sends
  ADD COLUMN search_id uuid REFERENCES rival_searches(id) ON DELETE CASCADE,
  ALTER COLUMN match_id DROP NOT NULL,
  ADD CONSTRAINT rival_alert_sends_source_check CHECK (num_nonnulls(match_id, search_id) = 1),
  ADD CONSTRAINT uq_rival_alert_sends_search_player UNIQUE (search_id, player_id);

ALTER TABLE rival_person_reports DROP CONSTRAINT rival_person_reports_actions_check;
ALTER TABLE rival_person_reports ADD CONSTRAINT rival_person_reports_actions_check CHECK (
  actions <@ ARRAY['nickname_removed', 'photo_removed', 'name_removed', 'suspended']::text[]
  AND (status <> 'dismissed' OR cardinality(actions) = 0)
  AND (status <> 'actioned' OR cardinality(actions) > 0)
  AND (cardinality(actions) = 0) = (acted_at IS NULL)
);

-- ─── Turnos candidatos (redefine la 131) ────────────────────────────────────

CREATE OR REPLACE FUNCTION rival_md_grid_candidates(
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
    -- Un turno que TurnoGol le sacó no lo puede volver a tomar (salvo que sea suyo).
    AND (b.player_id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM rival_link_vetoes v
      WHERE v.booking_id = b.id AND v.player_id = p_actor
    ))
  ORDER BY c.name, b.id
$$;

-- ─── Suspensión ─────────────────────────────────────────────────────────────

CREATE FUNCTION rival_is_suspended(p_player uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM rival_suspensions s
    WHERE s.player_id = p_player AND s.lifted_at IS NULL
      AND (s.ends_at IS NULL OR s.ends_at > now())
  )
$$;

-- La propia, si está vigente. Cada acción de RIVAL la mira antes de escribir.
CREATE FUNCTION rival_suspension_me()
RETURNS TABLE (reason text, ends_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  RETURN QUERY SELECT s.reason, s.ends_at FROM rival_suspensions s
    WHERE s.player_id = v_actor AND s.lifted_at IS NULL
      AND (s.ends_at IS NULL OR s.ends_at > now());
END;
$$;

-- 7 o 30 días, o NULL = hasta que se levante. Reemplaza la que estuviera sin levantar. Falso si
-- la cuenta ya no está activa. Lo que tenía sin contestar se cae: si no, otra persona lo podía
-- aceptar estando suspendido. Lo ya aceptado sigue.
CREATE FUNCTION rival_mod_suspend(p_player uuid, p_days integer, p_reason text)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_days IS NOT NULL AND p_days NOT IN (7, 30) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  -- El candado de la baja, compartido: una suspensión no queda colgada de una cuenta borrada.
  PERFORM rival_md_guard_removal(p_player);
  PERFORM pg_advisory_xact_lock(hashtextextended('rival-suspend:' || p_player::text, 0));
  IF NOT EXISTS (SELECT 1 FROM players p WHERE p.id = p_player AND p.status = 'active') THEN
    RETURN false;
  END IF;
  UPDATE rival_suspensions SET lifted_at = now()
    WHERE player_id = p_player AND lifted_at IS NULL;
  INSERT INTO rival_suspensions (player_id, reason, ends_at)
    VALUES (p_player, p_reason, now() + make_interval(days => p_days));

  -- Pedidos de v1: primero los partidos, en orden, como en la baja de cuenta.
  PERFORM 1 FROM rival_matches
    WHERE id IN (SELECT match_id FROM rival_participants
                 WHERE player_id = p_player AND status = 'requested')
    ORDER BY id FOR UPDATE;
  UPDATE rival_participants SET status = 'left'
    WHERE player_id = p_player AND status = 'requested';
  -- Postulaciones a avisos: como `rival_search_withdraw`.
  DELETE FROM rival_search_applications
    WHERE player_id = p_player AND status = 'pending' AND accepted_at IS NULL;
  UPDATE rival_search_applications SET status = 'accepted', decided_at = accepted_at
    WHERE player_id = p_player AND status = 'pending';
  RETURN true;
END;
$$;

CREATE FUNCTION rival_mod_lift(p_suspension uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE rival_suspensions SET lifted_at = now()
    WHERE id = p_suspension AND lifted_at IS NULL;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION rival_mod_measure(p_kind text, p_target uuid, p_action text,
                                  p_reports uuid[], p_close boolean)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_before text[];
BEGIN
  IF p_action = 'nickname_removed' AND p_kind = 'player' THEN
    UPDATE rival_player_cards SET nickname = 'Jugador', nickname_removed_at = now(),
                                  updated_at = now()
      WHERE player_id = p_target;
  ELSIF p_action = 'name_removed' AND p_kind = 'guest' THEN
    -- Sin nombre se muestra "Invitado", como a los 30 días. Aunque ya haya reclamado su
    -- lugar: si el reclamo se deshace, el nombre no puede volver.
    UPDATE rival_matchday_entries SET guest_name = NULL WHERE id = p_target;
  ELSIF p_action = 'name_removed' AND p_kind IN ('fijo', 'club') THEN
    PERFORM rival_name_reset(p_kind, p_target);
  ELSIF NOT (p_action IN ('photo_removed', 'suspended') AND p_kind = 'player') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;

  -- Al cerrar, todas quedan con todo lo que se hizo.
  SELECT COALESCE(array_agg(DISTINCT u.a), '{}') INTO v_before
    FROM rival_person_reports r, unnest(r.actions) AS u(a)
    WHERE p_close AND r.status = 'open' AND r.target_kind = p_kind AND r.id = ANY (p_reports)
      AND COALESCE(r.target_player_id, r.target_entry_id, r.target_fijo_id, r.target_club_id)
          = p_target;
  UPDATE rival_person_reports SET
    actions     = ARRAY(SELECT DISTINCT a FROM unnest(actions || v_before || p_action) AS a),
    acted_at    = now(),
    status      = CASE WHEN p_close THEN 'actioned' ELSE status END,
    resolved_at = CASE WHEN p_close THEN now() END
  WHERE status = 'open' AND target_kind = p_kind AND id = ANY (p_reports)
    AND COALESCE(target_player_id, target_entry_id, target_fijo_id, target_club_id) = p_target;
END;
$$;

-- ─── Soltar un turno mal tomado ─────────────────────────────────────────────

-- La reserva y la grilla no cambian: solo se corta el vínculo del partido, se cierra su aviso y
-- quienes lo manejan no pueden volver a tomar ESE turno por nombre. El partido y sus "Voy"
-- quedan. Falso si ya no está ese turno, o si hay un resultado de club (no se toca).
CREATE FUNCTION rival_mod_unlink(p_matchday uuid, p_booking uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  m rival_matchdays;
BEGIN
  SELECT * INTO m FROM rival_matchdays WHERE id = p_matchday FOR UPDATE;
  IF NOT FOUND OR m.booking_id IS DISTINCT FROM p_booking OR p_booking IS NULL
     OR m.status <> 'open'
     OR EXISTS (SELECT 1 FROM rival_club_results r WHERE r.matchday_id = m.id) THEN
    RETURN false;
  END IF;
  INSERT INTO rival_link_vetoes (booking_id, player_id)
    SELECT p_booking, c.player_id
    FROM (
      SELECT m.creator_player_id AS player_id
      UNION
      SELECT fm.player_id FROM rival_fijo_members fm
        WHERE fm.fijo_id = m.fijo_id AND fm.left_at IS NULL
      UNION
      SELECT cm.player_id FROM rival_club_matches x
        JOIN rival_club_members cm ON cm.club_id = x.home_club_id AND cm.left_at IS NULL
        WHERE x.matchday_id = m.id
    ) c
    JOIN players p ON p.id = c.player_id AND p.status = 'active'
    WHERE c.player_id = m.creator_player_id OR rival_md_can_run(m.id, c.player_id)
    ON CONFLICT DO NOTHING;
  UPDATE rival_matchdays
    SET booking_id = NULL, booking_linked = false, booking_link_source = NULL
    WHERE id = m.id;
  UPDATE rival_searches SET closed_at = now() WHERE matchday_id = m.id AND closed_at IS NULL;
  RETURN true;
END;
$$;

-- ─── Avisos para todos ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION rival_search_state(p_search uuid)
RETURNS TABLE (need_players integer, need_goalkeeper boolean, is_open boolean)
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  q       rival_searches;
  m       rival_matchdays;
  s       record;
  v_free  integer;
  v_field integer;
  v_gk    boolean := false;
  v_need  integer := 0;
BEGIN
  SELECT * INTO q FROM rival_searches WHERE id = p_search;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE id = q.matchday_id;
  SELECT * INTO s FROM rival_md_booking_state(m.id);

  IF NOT q.rival THEN
    v_free := m.max_starters - m.starters_count;
    SELECT count(*) FILTER (WHERE a.role = 'field'),
           q.goalkeeper AND m.goalkeepers_count < 2
             AND count(*) FILTER (WHERE a.role = 'goalkeeper') = 0
      INTO v_field, v_gk
      FROM rival_search_applications a
      JOIN rival_matchday_entries e ON e.matchday_id = m.id AND e.player_id = a.player_id
      WHERE a.search_id = q.id AND a.status = 'accepted';
    v_gk := v_gk AND v_free > 0;
    v_need := GREATEST(
      LEAST(q.players_wanted - v_field, v_free - CASE WHEN v_gk THEN 1 ELSE 0 END), 0);
  END IF;

  RETURN QUERY SELECT v_need, v_gk,
    q.closed_at IS NULL AND q.hidden_at IS NULL AND m.status = 'open'
    -- Quien publicó dejó de manejar el partido: su aviso (y su WhatsApp) se apaga.
    AND rival_md_can_run(m.id, q.published_by)
    -- O TurnoGol lo suspendió: vuelve solo si la suspensión termina antes del partido.
    AND NOT rival_is_suspended(q.published_by)
    AND s.booking_state = 'verified' AND s.starts_at > now()
    AND CASE
      WHEN q.rival THEN EXISTS (
        SELECT 1 FROM rival_club_matches x
        WHERE x.matchday_id = m.id AND x.away_club_id IS NULL
          AND rival_club_state(x.home_club_id) = 'official')
      ELSE v_need > 0 OR v_gk
    END;
END;
$$;

-- Los avisos abiertos, con o sin sesión, y por complejo si se pide. Sin personas. Con sesión
-- saca los propios y los de quien tiene un bloqueo, y dice el club, como `rival_search_board`;
-- sin sesión el club no se dice, como en `rival_search_public`.
CREATE FUNCTION rival_search_feed(p_tenant uuid DEFAULT NULL, p_limit integer DEFAULT 50)
RETURNS TABLE (
  id              uuid,
  tenant_id       uuid,
  tenant_name     text,
  starts_at       timestamptz,
  format          integer,
  rival           boolean,
  need_players    integer,
  need_goalkeeper boolean,
  club_name       text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
BEGIN
  RETURN QUERY
  SELECT q.id, tn.id, tn.name::text, b.starts_at, m.format, q.rival, st.need_players,
         st.need_goalkeeper, CASE WHEN v_actor IS NOT NULL THEN c.name END
  FROM rival_searches q
  JOIN rival_matchdays m ON m.id = q.matchday_id
  -- Un aviso abierto exige el turno vigente: lo ya jugado se descarta acá, antes de calcular.
  JOIN bookings b ON b.id = m.booking_id AND b.starts_at > now()
  JOIN tenants tn ON tn.id = m.tenant_id
  JOIN players pub ON pub.id = q.published_by AND pub.status = 'active'
  CROSS JOIN LATERAL rival_search_state(q.id) st
  LEFT JOIN rival_club_matches x ON x.matchday_id = m.id
  LEFT JOIN rival_clubs c ON c.id = x.home_club_id AND q.rival
  WHERE q.closed_at IS NULL AND q.hidden_at IS NULL AND m.status = 'open'
    AND st.is_open
    AND (p_tenant IS NULL OR m.tenant_id = p_tenant)
    AND (v_actor IS NULL OR (
      q.published_by <> v_actor AND NOT rival_blocked_pair(v_actor, q.published_by)))
    -- Los mismos complejos que `rival_board` y `rival_search_board`.
    AND tn.status::text IN ('active', 'trialing', 'canceled', 'trial_expired', 'free')
    AND tn.marketplace_visible
    AND COALESCE((tn.settings ->> 'onboarding_completed')::boolean, false)
  ORDER BY b.starts_at, q.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
END;
$$;

-- Lo que necesita la alerta por mail (solo el worker), si el aviso sigue abierto y a la vista.
-- Uno que busca rival no manda alerta, como en v1.
CREATE FUNCTION rival_search_alert(p_search uuid)
RETURNS TABLE (
  tenant_id       uuid,
  tenant_name     text,
  matchday_id     uuid,
  published_by    uuid,
  starts_at       timestamptz,
  need_goalkeeper boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT tn.id, tn.name::text, m.id, q.published_by, b.starts_at, st.need_goalkeeper
  FROM rival_searches q
  JOIN rival_matchdays m ON m.id = q.matchday_id
  JOIN bookings b ON b.id = m.booking_id
  JOIN tenants tn ON tn.id = m.tenant_id
  JOIN players pub ON pub.id = q.published_by AND pub.status = 'active'
  CROSS JOIN LATERAL rival_search_state(q.id) st
  WHERE q.id = p_search AND NOT q.rival AND st.is_open
    AND tn.status::text IN ('active', 'trialing', 'canceled', 'trial_expired', 'free')
    AND tn.marketplace_visible
    AND COALESCE((tn.settings ->> 'onboarding_completed')::boolean, false)
$$;

-- ─── Tablón de v1: sin los partidos de un suspendido (redefine la 119) ──────

CREATE OR REPLACE FUNCTION rival_board(
  p_tenant_id       uuid DEFAULT NULL,
  p_after_starts_at timestamptz DEFAULT NULL,
  p_after_id        uuid DEFAULT NULL,
  p_limit           integer DEFAULT 30
)
RETURNS TABLE (
  id               uuid,
  tenant_id        uuid,
  tenant_name      text,
  tenant_slug      text,
  starts_at        timestamptz,
  format           integer,
  capacity         integer,
  level            text,
  seeking          text,
  seeking_position text,
  confirmed_count  integer,
  has_stamp        boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT m.id, m.tenant_id, t.name, t.slug, m.starts_at, m.format, m.capacity, m.level,
         m.seeking, m.seeking_position, m.confirmed_count + m.offline_count,
         EXISTS (
           SELECT 1 FROM bookings b
           WHERE b.id = m.booking_id AND b.status = 'confirmed' AND b.starts_at = m.starts_at
         )
  FROM rival_matches m
  JOIN tenants t ON t.id = m.tenant_id
  WHERE m.on_board
    -- Mismo criterio que publicTenantVisibilityConds() (search.service.ts): un
    -- complejo que el jugador no podría encontrar (suspendido, bloqueado, sin
    -- onboarding, fuera del marketplace) no muestra partidos en el tablón. Las
    -- DOS listas tienen que moverse juntas. rival_public_match NO filtra por esto
    -- a propósito: quien ya tiene el link del grupo sigue pudiendo abrirlo.
    AND t.status::text IN ('active', 'trialing', 'canceled', 'trial_expired', 'free')
    AND t.marketplace_visible
    AND COALESCE((t.settings ->> 'onboarding_completed')::boolean, false)
    AND m.seeking IS NOT NULL
    AND m.status = 'open'
    AND m.hidden_at IS NULL
    AND NOT rival_is_suspended(m.organizer_player_id)
    AND m.starts_at > now()
    AND (m.seeking = 'rival' OR m.confirmed_count + m.offline_count < m.capacity)
    AND (p_tenant_id IS NULL OR m.tenant_id = p_tenant_id)
    AND (p_after_starts_at IS NULL OR (m.starts_at, m.id) > (p_after_starts_at, p_after_id))
  ORDER BY m.starts_at, m.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100)
$$;

CREATE OR REPLACE FUNCTION rival_board_match(p_id uuid)
RETURNS TABLE (
  id               uuid,
  tenant_id        uuid,
  tenant_name      text,
  tenant_slug      text,
  starts_at        timestamptz,
  format           integer,
  capacity         integer,
  level            text,
  seeking          text,
  seeking_position text,
  confirmed_count  integer,
  has_stamp        boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT m.id, m.tenant_id, t.name, t.slug, m.starts_at, m.format, m.capacity, m.level,
         m.seeking, m.seeking_position, m.confirmed_count + m.offline_count,
         EXISTS (
           SELECT 1 FROM bookings b
           WHERE b.id = m.booking_id AND b.status = 'confirmed' AND b.starts_at = m.starts_at
         )
  FROM rival_matches m
  JOIN tenants t ON t.id = m.tenant_id
  WHERE m.id = p_id
    -- Estos filtros son los de rival_board: si cambian allá, cambian acá.
    AND m.on_board
    AND t.status::text IN ('active', 'trialing', 'canceled', 'trial_expired', 'free')
    AND t.marketplace_visible
    AND COALESCE((t.settings ->> 'onboarding_completed')::boolean, false)
    AND m.seeking IS NOT NULL
    AND m.status = 'open'
    AND m.hidden_at IS NULL
    AND NOT rival_is_suspended(m.organizer_player_id)
    AND m.starts_at > now()
    AND (m.seeking = 'rival' OR m.confirmed_count + m.offline_count < m.capacity)
$$;

CREATE OR REPLACE FUNCTION rival_board_tenants()
RETURNS TABLE (id uuid, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT t.id, t.name
  FROM tenants t
  WHERE t.status::text IN ('active', 'trialing', 'canceled', 'trial_expired', 'free')
    AND t.marketplace_visible
    AND COALESCE((t.settings ->> 'onboarding_completed')::boolean, false)
    AND EXISTS (
      SELECT 1 FROM rival_matches m
      WHERE m.tenant_id = t.id
        AND m.on_board
        AND m.seeking IS NOT NULL
        AND m.status = 'open'
        AND m.hidden_at IS NULL
        AND NOT rival_is_suspended(m.organizer_player_id)
        AND m.starts_at > now()
        AND (m.seeking = 'rival' OR m.confirmed_count + m.offline_count < m.capacity)
    )
  ORDER BY t.name, t.id
$$;

-- ─── Grants de funciones ────────────────────────────────────────────────────
-- Las redefinidas conservan los permisos que tenían. Las nuevas: la app solo las de primer
-- nivel; `rival_mod_*` y la alerta solo el worker; `rival_is_suspended`, nadie.
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_is_suspended(uuid)',
    'rival_suspension_me()',
    'rival_search_feed(uuid, integer)',
    'rival_search_alert(uuid)',
    'rival_mod_suspend(uuid, integer, text)',
    'rival_mod_lift(uuid)',
    'rival_mod_unlink(uuid, uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  EXECUTE 'GRANT EXECUTE ON FUNCTION rival_suspension_me() TO turnogol_app';
  EXECUTE 'GRANT EXECUTE ON FUNCTION rival_search_feed(uuid, integer) TO turnogol_app';

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    FOREACH f IN ARRAY ARRAY[
      'rival_search_alert(uuid)',
      'rival_mod_suspend(uuid, integer, text)',
      'rival_mod_lift(uuid)',
      'rival_mod_unlink(uuid, uuid)'
    ] LOOP
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_worker', f);
    END LOOP;
  END IF;
END $$;
