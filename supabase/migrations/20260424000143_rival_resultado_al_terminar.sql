-- 143: RIVAL Fase 1 — el resultado se carga recién al TERMINAR el turno, y Hoy
-- avisa "Turno cancelado" en un partido de club (decisiones del dueño del
-- 2026-12-20, docs/producto/rival.md).
--
-- Aditiva, sin tablas. Hasta la 142 el post-partido de una fecha
-- (`rival_md_save_result`) y el resultado oficial de club
-- (`rival_club_result_lock`, que usan proponer y confirmar) abrían a la hora del
-- partido. Desde acá abren con `rival_md_result_from`: la hora de fin de la
-- reserva vigente (`bookings.ends_at`, solo lectura) o, sin turno vinculado, la
-- hora del partido más 60 minutos. Los 7 días para cargar siguen contando desde
-- la hora del partido.
--
-- Redefinidas con CREATE OR REPLACE, misma firma y permisos (se repite
-- `SET search_path`): rival_md_save_result (135), rival_club_result_lock,
-- rival_home (140), rival_club_match_view (141) y rival_fijo_history (136). `rival_club_home` (140) suma la
-- columna `booking_state` (cambia el tipo de retorno: DROP + CREATE y se
-- vuelven a dar sus permisos). Nuevas: el helper `rival_md_result_from` (sin
-- EXECUTE para nadie) y la lectura `rival_md_result_opens_at` (la app, para no
-- mostrar el botón antes de tiempo).
--
-- Nunca se escribe ni se lockea `bookings` ni `players`.
--
-- Rollback manual: volver a correr las definiciones de la 135, 136, 140 y 141; DROP
-- de rival_md_result_opens_at y rival_md_result_from.

-- ─── Desde cuándo se carga el resultado ─────────────────────────────────────
-- Con la reserva vigente, su hora de fin (un evento de varias horas del staff
-- termina más tarde); sin turno vinculado (o perdido), la hora más 60 minutos.
CREATE FUNCTION rival_md_result_from(p_matchday uuid)
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN s.booking_state = 'verified'
              THEN COALESCE(b.ends_at, s.starts_at + interval '60 minutes')
              ELSE s.starts_at + interval '60 minutes' END
  FROM rival_matchdays m
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  LEFT JOIN bookings b ON b.id = m.booking_id AND b.status IN ('confirmed', 'completed')
  WHERE m.id = p_matchday
$$;

-- Para la pantalla: desde cuándo se puede cargar. Solo con sesión; un código
-- que no existe da NULL.
CREATE FUNCTION rival_md_result_opens_at(p_code text)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT rival_md_result_from(m.id)
  FROM rival_matchdays m
  WHERE rival_actor() IS NOT NULL AND m.invite_code = p_code
$$;

-- ─── Post-partido de una fecha (redefine la 135) ────────────────────────────
CREATE OR REPLACE FUNCTION rival_md_save_result(
  p_code         text,
  p_white_score  integer,
  p_bib_score    integer,
  p_split        boolean,
  p_white        uuid[],
  p_bib          uuid[],
  p_removed      uuid[],
  p_goal_entries uuid[],
  p_goal_counts  integer[],
  p_own_white    integer,
  p_own_bib      integer,
  p_figura       uuid
)
RETURNS TABLE (outcome text, entry_id uuid)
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
  r         rival_matchday_results;
  v_played  uuid[];
  v_all     uuid[];
  v_now     uuid[];
  v_goals_w integer;
  v_goals_b integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_white_score IS NULL OR p_white_score NOT BETWEEN 0 AND 99
     OR p_bib_score IS NULL OR p_bib_score NOT BETWEEN 0 AND 99
     OR p_split IS NULL
     OR p_white IS NULL OR p_bib IS NULL OR p_removed IS NULL
     OR p_goal_entries IS NULL OR p_goal_counts IS NULL
     OR p_own_white IS NULL OR p_own_white NOT BETWEEN 0 AND 99
     OR p_own_bib IS NULL OR p_own_bib NOT BETWEEN 0 AND 99
     OR array_position(p_white, NULL) IS NOT NULL
     OR array_position(p_bib, NULL) IS NOT NULL
     OR array_position(p_removed, NULL) IS NOT NULL
     OR array_position(p_goal_entries, NULL) IS NOT NULL
     OR array_position(p_goal_counts, NULL) IS NOT NULL
     OR cardinality(p_goal_entries) <> cardinality(p_goal_counts)
     OR EXISTS (SELECT 1 FROM unnest(p_goal_counts) c WHERE c NOT BETWEEN 1 AND 99)
     OR (SELECT count(DISTINCT g) FROM unnest(p_goal_entries) g) <> cardinality(p_goal_entries)
  THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  -- Sin equipos no hay lados: ni goles ni en contra.
  IF NOT p_split AND (cardinality(p_bib) > 0 OR cardinality(p_goal_entries) > 0
                      OR p_own_white > 0 OR p_own_bib > 0) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;

  PERFORM rival_md_guard_removal(v_actor);
  -- Igual que "Voy": carta aceptada y cuenta activa, y sin baneo en el complejo.
  PERFORM rival_md_require_card(v_actor);
  m := rival_md_lock(p_code);
  IF NOT rival_md_can_manage(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF rival_is_banned(v_actor, m.tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF s.booking_state = 'lost' THEN
    RAISE EXCEPTION 'rival_booking_lost';
  END IF;
  -- 143: se carga recién al terminar el turno (antes, desde que arrancaba).
  IF now() < rival_md_result_from(m.id) THEN
    RAISE EXCEPTION 'rival_result_early';
  END IF;
  IF now() >= s.starts_at + interval '7 days' THEN
    RAISE EXCEPTION 'rival_result_closed';
  END IF;
  SELECT * INTO r FROM rival_matchday_results WHERE matchday_id = m.id FOR UPDATE;
  IF FOUND AND now() >= r.first_saved_at + interval '24 hours' THEN
    RAISE EXCEPTION 'rival_result_closed';
  END IF;

  v_played := p_white || p_bib;
  v_all := v_played || p_removed;
  -- Repetidos (en un equipo, en los dos o también entre los quitados): entrada
  -- mal armada, no "cambió la lista".
  IF (SELECT count(DISTINCT u) FROM unnest(v_all) u) <> cardinality(v_all) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;

  SELECT COALESCE(array_agg(x.id ORDER BY x.queue_seq), '{}') INTO v_now
    FROM rival_matchday_entries x
    WHERE x.matchday_id = m.id AND x.status = 'starter';

  IF NOT (v_all @> v_now AND v_now @> v_all) THEN
    RETURN QUERY SELECT 'stale'::text, u FROM unnest(v_now) u;
    RETURN;
  END IF;

  -- Goleadores y Figura: solo entre los que jugaron.
  IF NOT (v_played @> p_goal_entries) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF p_figura IS NOT NULL AND NOT (p_figura = ANY (v_played)) THEN
    RAISE EXCEPTION 'rival_figura_invalid';
  END IF;

  SELECT COALESCE(sum(c) FILTER (WHERE g = ANY (p_white)), 0),
         COALESCE(sum(c) FILTER (WHERE g = ANY (p_bib)), 0)
    INTO v_goals_w, v_goals_b
    FROM unnest(p_goal_entries, p_goal_counts) AS t(g, c);
  IF v_goals_w + p_own_white > p_white_score OR v_goals_b + p_own_bib > p_bib_score THEN
    RAISE EXCEPTION 'rival_goals_over';
  END IF;

  DELETE FROM rival_matchday_entries x
    WHERE x.matchday_id = m.id AND x.id = ANY (p_removed);

  UPDATE rival_matchday_entries x SET
      team = CASE
        WHEN NOT p_split THEN NULL
        WHEN x.id = ANY (p_white) THEN 'white'
        WHEN x.id = ANY (p_bib) THEN 'bib'
      END,
      goals = COALESCE((
        SELECT c FROM unnest(p_goal_entries, p_goal_counts) AS t(g, c) WHERE g = x.id
      ), 0)
    WHERE x.matchday_id = m.id AND x.status = 'starter';

  INSERT INTO rival_matchday_results AS res (
    matchday_id, white_score, bib_score, split, own_goals_white, own_goals_bib,
    figura_entry_id, saved_by
  ) VALUES (
    m.id, p_white_score, p_bib_score, p_split, p_own_white, p_own_bib, p_figura, v_actor
  )
  ON CONFLICT (matchday_id) DO UPDATE SET
    white_score     = EXCLUDED.white_score,
    bib_score       = EXCLUDED.bib_score,
    split           = EXCLUDED.split,
    own_goals_white = EXCLUDED.own_goals_white,
    own_goals_bib   = EXCLUDED.own_goals_bib,
    figura_entry_id = EXCLUDED.figura_entry_id,
    saved_by        = EXCLUDED.saved_by,
    updated_at      = now();

  PERFORM rival_md_recount(m.id);
  RETURN QUERY SELECT 'saved'::text, NULL::uuid;
END;
$$;

-- ─── Resultado oficial de club (redefine la 140) ────────────────────────────
CREATE OR REPLACE FUNCTION rival_club_result_lock(p_code text)
RETURNS TABLE (matchday_id uuid, club_id uuid)
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  m       rival_matchdays;
  x       rival_club_matches;
  s       record;
  v_side  text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  PERFORM 1 FROM rival_clubs c
    WHERE c.id IN (
      SELECT unnest(ARRAY[y.home_club_id, y.away_club_id]) FROM rival_club_matches y
      JOIN rival_matchdays md ON md.id = y.matchday_id WHERE md.invite_code = p_code)
    ORDER BY c.id
    FOR NO KEY UPDATE;
  m := rival_md_lock(p_code);
  SELECT * INTO x FROM rival_club_matches y WHERE y.matchday_id = m.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  v_side := rival_club_match_role(m.id, v_actor);
  IF v_side IS NULL THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF rival_is_banned(v_actor, m.tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF s.booking_state = 'lost' THEN
    RAISE EXCEPTION 'rival_booking_lost';
  END IF;
  IF s.booking_state <> 'verified' THEN
    RAISE EXCEPTION 'rival_club_result_unlinked';
  END IF;
  -- 143: se carga y se confirma recién al terminar el turno.
  IF now() < rival_md_result_from(m.id) THEN
    RAISE EXCEPTION 'rival_result_early';
  END IF;
  IF now() >= s.starts_at + interval '7 days' THEN
    RAISE EXCEPTION 'rival_result_closed';
  END IF;
  IF x.away_club_id IS NULL
     OR EXISTS (SELECT 1 FROM rival_clubs c
                WHERE c.id IN (x.home_club_id, x.away_club_id) AND c.archived_at IS NOT NULL)
     OR rival_club_match_signed(m.id, x.home_club_id) < rival_club_match_min(m.format)
     OR rival_club_match_signed(m.id, x.away_club_id) < rival_club_match_min(m.format) THEN
    RAISE EXCEPTION 'rival_club_result_players';
  END IF;
  RETURN QUERY SELECT m.id, CASE v_side WHEN 'home' THEN x.home_club_id ELSE x.away_club_id END;
END;
$$;

-- ─── La cancha del partido de club (redefine la 141) ────────────────────────
CREATE OR REPLACE FUNCTION rival_club_match_view(p_code text)
RETURNS TABLE (
  home_name       text,
  home_initials   text,
  home_shield     text,
  home_pattern    text,
  home_color_a    text,
  home_color_b    text,
  home_signed     integer,
  away_name       text,
  away_initials   text,
  away_shield     text,
  away_pattern    text,
  away_color_a    text,
  away_color_b    text,
  away_signed     integer,
  cap             integer,
  min_players     integer,
  my_side         text,
  my_role         text,
  my_entry_id     uuid,
  rival_token     text,
  result_status   text,
  home_score      integer,
  away_score      integer,
  result_round    integer,
  proposed_side   text,
  figura_entry_id uuid,
  result_until    timestamptz,
  can_propose     boolean,
  can_confirm     boolean,
  official        boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  m       rival_matchdays;
  x       rival_club_matches;
  r       rival_club_results;
  s       record;
  v_side  text;
  v_run   text;
  v_role  text;
  v_open  boolean;
  v_see   boolean;
BEGIN
  IF v_actor IS NULL THEN
    RETURN;
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE invite_code = p_code AND kind = 'club';
  SELECT * INTO x FROM rival_club_matches WHERE matchday_id = m.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  SELECT * INTO r FROM rival_club_results WHERE matchday_id = m.id;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  SELECT CASE WHEN cm.club_id = x.home_club_id THEN 'home' ELSE 'away' END, cm.role
    INTO v_side, v_role
    FROM rival_club_members cm
    WHERE cm.player_id = v_actor AND cm.left_at IS NULL
      AND cm.club_id IN (x.home_club_id, x.away_club_id);
  v_run := rival_club_match_role(m.id, v_actor);
  -- Se puede cargar o confirmar: los dos clubes, turno vigente, ya terminó (143),
  -- menos de 7 días desde la hora, mínimo de cuentas y ningún club sin gente.
  v_open := m.status = 'open' AND x.away_club_id IS NOT NULL AND s.booking_state = 'verified'
    AND now() >= rival_md_result_from(m.id) AND now() < s.starts_at + interval '7 days'
    AND rival_club_match_signed(m.id, x.home_club_id) >= rival_club_match_min(m.format)
    AND rival_club_match_signed(m.id, x.away_club_id) >= rival_club_match_min(m.format)
    AND NOT EXISTS (SELECT 1 FROM rival_clubs c
                    WHERE c.id IN (x.home_club_id, x.away_club_id) AND c.archived_at IS NOT NULL);
  -- Marcador y Figura: de todos recién con el resultado oficial. Pendiente, solo
  -- los capitanes y subcapitanes de los dos clubes (para confirmar o corregir).
  -- Sin acuerdo, nadie: no queda ningún dato de la propuesta a la vista.
  v_see := rival_club_result_visible(m.id, v_actor);

  RETURN QUERY
  SELECT h.name, h.initials, h.shield, h.pattern, h.color_a, h.color_b,
         rival_club_match_signed(m.id, x.home_club_id),
         a.name, a.initials, a.shield, a.pattern, a.color_a, a.color_b,
         CASE WHEN x.away_club_id IS NULL THEN 0
              ELSE rival_club_match_signed(m.id, x.away_club_id) END,
         m.max_starters / 2,
         rival_club_match_min(m.format),
         v_side, v_role,
         (SELECT e.id FROM rival_matchday_entries e
            WHERE e.matchday_id = m.id AND e.player_id = v_actor),
         CASE WHEN v_run = 'home' AND x.away_club_id IS NULL THEN x.rival_token END,
         r.status,
         CASE WHEN v_see THEN r.home_score::int END,
         CASE WHEN v_see THEN r.away_score::int END,
         r.round::int,
         CASE WHEN r.matchday_id IS NULL THEN NULL
              WHEN r.proposed_by_club = x.home_club_id THEN 'home' ELSE 'away' END,
         CASE WHEN v_see THEN r.figura_entry_id END,
         s.starts_at + interval '7 days',
         COALESCE(v_open AND v_run IS NOT NULL
           AND (r.matchday_id IS NULL OR r.status = 'no_agreement'
             OR (r.status = 'pending'
               AND r.proposed_by_club <> CASE v_run WHEN 'home' THEN x.home_club_id
                                                    ELSE x.away_club_id END)), false),
         COALESCE(v_open AND v_run IS NOT NULL AND r.status = 'pending'
           AND r.proposed_by_club <> CASE v_run WHEN 'home' THEN x.home_club_id
                                                ELSE x.away_club_id END, false),
         COALESCE(r.status = 'confirmed' AND s.booking_state = 'verified', false)
  FROM rival_clubs h
  LEFT JOIN rival_clubs a ON a.id = x.away_club_id
  WHERE h.id = x.home_club_id;
END;
$$;

-- ─── Hoy: lo de club, con el estado del turno (redefine la 140) ─────────────
DROP FUNCTION rival_club_home();

CREATE FUNCTION rival_club_home()
RETURNS TABLE (
  kind          text,
  code          text,
  starts_at     timestamptz,
  tenant_name   text,
  home_name     text,
  home_initials text,
  home_shield   text,
  home_pattern  text,
  home_color_a  text,
  home_color_b  text,
  away_name     text,
  away_initials text,
  away_shield   text,
  away_pattern  text,
  away_color_a  text,
  away_color_b  text,
  booking_state text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  v_club  uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT club_id INTO v_club FROM rival_club_members WHERE player_id = v_actor AND left_at IS NULL;

  RETURN QUERY
  WITH found AS (
    SELECT m.id, m.invite_code, s.starts_at, t.name AS tenant_name, x.home_club_id, x.away_club_id,
           s.booking_state,
           CASE
             WHEN s.starts_at > now() THEN 'match'
             -- 143: en juego no hay nada para cargar todavía.
             WHEN now() < rival_md_result_from(m.id) THEN NULL
             WHEN x.away_club_id IS NULL OR s.booking_state <> 'verified'
                  OR now() >= s.starts_at + interval '7 days'
                  OR rival_club_match_role(m.id, v_actor) IS NULL
                  OR rival_club_match_signed(m.id, x.home_club_id) < rival_club_match_min(m.format)
                  OR rival_club_match_signed(m.id, x.away_club_id) < rival_club_match_min(m.format)
               THEN NULL
             WHEN r.matchday_id IS NULL THEN 'load'
             WHEN r.status = 'pending' AND r.proposed_by_club <> v_club THEN 'confirm'
           END AS kind
    FROM rival_club_matches x
    JOIN rival_matchdays m ON m.id = x.matchday_id AND m.status = 'open'
    JOIN tenants t ON t.id = m.tenant_id
    CROSS JOIN LATERAL rival_md_booking_state(m.id) s
    LEFT JOIN rival_club_results r ON r.matchday_id = m.id
    -- Mi club de hoy, o un partido en el que sigo anotado.
    WHERE (v_club IN (x.home_club_id, x.away_club_id)
        OR EXISTS (SELECT 1 FROM rival_matchday_entries e
                   WHERE e.matchday_id = m.id AND e.player_id = v_actor))
      AND m.starts_at > now() - interval '90 days'
  )
  SELECT f.kind, f.invite_code, f.starts_at, f.tenant_name,
         h.name, h.initials, h.shield, h.pattern, h.color_a, h.color_b,
         a.name, a.initials, a.shield, a.pattern, a.color_a, a.color_b, f.booking_state
  FROM found f
  JOIN rival_clubs h ON h.id = f.home_club_id
  LEFT JOIN rival_clubs a ON a.id = f.away_club_id
  WHERE f.kind IS NOT NULL
  ORDER BY f.starts_at, f.id
  LIMIT 12;
END;
$$;

-- ─── Hoy (redefine la 140) ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION rival_home()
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
  -- Los partidos de club van aparte (`rival_club_home`): tienen otra tarjeta.
  WHERE m.status = 'open' AND s.starts_at > now() AND m.kind <> 'club'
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
    -- 143: el aviso de cargar el resultado sale recién al terminar el turno.
    AND s.booking_state <> 'lost' AND rival_md_result_from(m.id) <= now()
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

-- ─── Historial de un Fijo (redefine la 136) ─────────────────────────────────
CREATE OR REPLACE FUNCTION rival_fijo_history(p_fijo uuid, p_before timestamptz, p_limit integer)
RETURNS TABLE (
  invite_code   text,
  starts_at     timestamptz,
  booking_state text,
  white_score   integer,
  bib_score     integer,
  split         boolean,
  figura        text,
  can_load      boolean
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
  PERFORM rival_fijo_require_member(p_fijo);
  RETURN QUERY
  SELECT m.invite_code, s.starts_at, s.booking_state,
         r.white_score::int, r.bib_score::int, r.split,
         (SELECT p.nickname FROM rival_matchday_entries e
            JOIN rival_fijo_people(p_fijo) p ON p.player_id = e.player_id
            WHERE e.id = r.figura_entry_id),
         r.matchday_id IS NULL AND s.booking_state <> 'lost'
           AND now() < s.starts_at + interval '7 days'
           AND rival_md_result_from(m.id) <= now()
           AND rival_md_can_manage(m.id, v_actor)
  FROM rival_matchdays m
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  LEFT JOIN rival_matchday_results r ON r.matchday_id = m.id
  WHERE m.fijo_id = p_fijo AND m.status = 'open'
    AND s.starts_at <= now() AND s.starts_at > now() - interval '12 months'
    AND (p_before IS NULL OR s.starts_at < p_before)
    AND (s.booking_state <> 'lost' OR r.matchday_id IS NOT NULL)
  ORDER BY s.starts_at DESC, m.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 60);
END;
$$;

-- ─── Grants de funciones ────────────────────────────────────────────────────
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_md_result_from(uuid)',
    'rival_md_result_opens_at(text)',
    'rival_club_home()'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_md_result_opens_at(text)',
    'rival_club_home()'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;
END $$;
