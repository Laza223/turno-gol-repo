-- 151: RIVAL Fase 1 — Hoy deja de esconder partidos propios (docs/producto/rival.md).
--
-- Aditiva, sin tablas. Hasta la 149 un partido se iba de Hoy a su hora en punto, y uno
-- cancelado por quien lo armó desaparecía sin aviso. Desde acá:
--   * el partido en juego sigue saliendo, con `kind = 'playing'`, hasta que se puede
--     cargar el resultado (`rival_md_result_from`); los de club también;
--   * el partido cancelado por otro sale con `kind = 'canceled'`, para quien estaba
--     anotado y hasta la hora en que se jugaba.
--
-- Y dos lecturas nuevas, solo de lo propio y sin personas:
--   * rival_search_applied(): los avisos abiertos a los que me postulé y siguen esperando.
--   * rival_md_played(): mis últimos partidos jugados, para volver a encontrar a alguien a
--     quien denunciar o bloquear.
--
-- Redefinidas con CREATE OR REPLACE, misma firma y permisos (se repite
-- `SET search_path`): rival_home y rival_club_home (143). El código anterior ignora un
-- `kind` que no conoce, así que la ventana del deploy no rompe nada.
--
-- Nunca se escribe ni se lockea nada: son dos lecturas.
--
-- Rollback manual: volver a correr las definiciones de la 143 y DROP FUNCTION
-- rival_search_applied(), rival_md_played().

-- ─── Lo de club para Hoy (redefine la 143) ──────────────────────────────────
CREATE OR REPLACE FUNCTION rival_club_home()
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
             -- 151: en juego sigue en Hoy (sin el turno, ya no hay partido).
             WHEN now() < rival_md_result_from(m.id)
               THEN CASE WHEN s.booking_state <> 'lost' THEN 'playing' END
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

-- ─── Hoy (redefine la 143) ──────────────────────────────────────────────────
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
  -- 151: el que se está jugando sale como 'playing', hasta que se puede cargar el resultado.
  SELECT CASE WHEN s.starts_at > now() THEN 'match' ELSE 'playing' END,
         m.invite_code, NULL::uuid, m.fijo_id, f.name,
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
  WHERE m.status = 'open' AND m.kind <> 'club'
    -- El piso por `m.starts_at` deja fuera los partidos viejos sin calcularles el turno.
    AND m.starts_at > now() - interval '90 days'
    AND (s.starts_at > now()
      OR (s.booking_state <> 'lost' AND now() < rival_md_result_from(m.id)))
  ORDER BY s.starts_at, m.id
  LIMIT 8;

  -- 151: el partido en el que estaba anotado y que canceló otro, hasta su hora. No va si el
  -- mismo grupo o la misma persona ya tiene otro armado para ese horario.
  RETURN QUERY
  SELECT 'canceled'::text, m.invite_code, NULL::uuid, m.fijo_id, f.name,
         COALESCE(f.name_is_custom, false), f.weekday, f.local_time, t.name, NULL::text,
         m.format, s.starts_at, m.max_starters, m.starters_count, m.goalkeepers_count,
         me.status, NULL::text, s.booking_state, false, NULL::int, NULL::int, NULL::int
  FROM rival_matchday_entries me
  JOIN rival_matchdays m ON m.id = me.matchday_id
  JOIN tenants t ON t.id = m.tenant_id
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  LEFT JOIN rival_fijos f ON f.id = m.fijo_id
  WHERE me.player_id = v_actor AND m.status = 'canceled' AND m.kind <> 'club'
    AND m.canceled_by IS DISTINCT FROM v_actor
    AND m.starts_at > now() - interval '90 days' AND s.starts_at > now()
    AND NOT EXISTS (
      SELECT 1 FROM rival_matchdays o
      WHERE o.status = 'open' AND o.tenant_id = m.tenant_id AND o.starts_at = m.starts_at
        AND (o.fijo_id = m.fijo_id OR o.creator_player_id = m.creator_player_id))
  ORDER BY s.starts_at, m.id
  LIMIT 3;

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

-- ─── Mis postulaciones que esperan respuesta ────────────────────────────────
-- La misma forma que `rival_search_board`. Un aviso cerrado, o de alguien con quien hay un
-- bloqueo, no sale: quien se postuló lee "Ese lugar ya no está".
CREATE FUNCTION rival_search_applied()
RETURNS TABLE (
  id              uuid,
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
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  RETURN QUERY
  SELECT q.id, tn.name::text, b.starts_at, m.format, q.rival, st.need_players,
         st.need_goalkeeper, c.name
  FROM rival_search_applications a
  JOIN rival_searches q ON q.id = a.search_id
  JOIN players pub ON pub.id = q.published_by AND pub.status = 'active'
  JOIN rival_matchdays m ON m.id = q.matchday_id
  -- Un aviso abierto exige el turno vigente: lo ya jugado se descarta acá, antes de calcular.
  JOIN bookings b ON b.id = m.booking_id AND b.starts_at > now()
  JOIN tenants tn ON tn.id = m.tenant_id
  CROSS JOIN LATERAL rival_search_state(q.id) st
  LEFT JOIN rival_club_matches x ON x.matchday_id = m.id
  LEFT JOIN rival_clubs c ON c.id = x.home_club_id AND q.rival
  WHERE a.player_id = v_actor AND a.status = 'pending'
    AND st.is_open AND NOT rival_blocked_pair(v_actor, q.published_by)
  ORDER BY b.starts_at, q.id
  LIMIT 5;
END;
$$;

-- ─── Mis últimos partidos jugados ───────────────────────────────────────────
CREATE FUNCTION rival_md_played()
RETURNS TABLE (code text, starts_at timestamptz, tenant_name text)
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
  RETURN QUERY
  SELECT m.invite_code::text, s.starts_at, tn.name::text
  FROM rival_matchday_entries e
  JOIN rival_matchdays m ON m.id = e.matchday_id AND m.status = 'open'
    -- El piso por `m.starts_at` deja fuera los partidos viejos sin calcularles el turno.
    AND m.starts_at > now() - interval '90 days'
  JOIN tenants tn ON tn.id = m.tenant_id
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  WHERE e.player_id = v_actor AND s.booking_state <> 'lost' AND s.starts_at <= now()
  ORDER BY s.starts_at DESC, m.id
  LIMIT 6;
END;
$$;

-- ─── Permisos: las dos nuevas, solo para la app ─────────────────────────────
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY['rival_search_applied()', 'rival_md_played()'] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;
END $$;
