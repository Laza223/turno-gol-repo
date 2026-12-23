-- 144: RIVAL Fase 1, Sprint 4, entrega 1 — Tu Carta: partidos, ganados, Figura y
-- semanas seguidas de los últimos 12 meses. docs/producto/rival.md.
--
-- Aditiva sobre la 130 a la 143, sin tablas ni columnas nuevas. Nada se guarda: los
-- números se calculan al leer, con los partidos que ya existen.
--
-- Mismo régimen que la 130 a la 143: la app llega solo por funciones SECURITY
-- DEFINER con `SET search_path`. Nunca se escribe ni se lockea `bookings` ni
-- `players`, y no hay triggers sobre `bookings`.
--
-- La Carta la lee solo su dueño: `rival_card_me` no recibe el jugador, lo saca de la
-- sesión. Las que sí lo reciben (`rival_card_counted`, `rival_card_totals`) no
-- tienen EXECUTE para la app; la segunda la usa el worker para la descarga de datos.
--
-- Cambian: el CHECK `rival_player_cards_profile_check` (133) admite el puesto solo,
-- sin división (se puede elegir en "Editar tu Carta" sin contestar el cuestionario);
-- `rival_card_skip_profile` (133) ya no pisa un puesto elegido, misma firma; y
-- `rival_search_applicants` (142) suma `played` (cambia el tipo de retorno: DROP +
-- CREATE y se vuelven a dar sus permisos).
--
-- Rollback manual: volver a correr `rival_card_skip_profile` de la 133 y
-- `rival_search_applicants` de la 142 (con sus permisos); DROP FUNCTION
-- rival_card_edit(text, text), rival_card_me(), rival_card_totals(uuid),
-- rival_card_counted(uuid). El CHECK viejo vuelve solo si antes se pone en NULL el
-- puesto de las cartas sin división. `position_chosen` puede quedar.

-- ─── El puesto sin el cuestionario ──────────────────────────────────────────
-- Antes: puesto, división y origen, los tres o ninguno. Ahora el puesto puede ir
-- solo; con origen, siguen yendo los tres. Admite todas las filas que ya había.
ALTER TABLE rival_player_cards DROP CONSTRAINT rival_player_cards_profile_check;
ALTER TABLE rival_player_cards ADD CONSTRAINT rival_player_cards_profile_check CHECK (
  (position IS NULL OR position IN ('goalkeeper', 'defender', 'midfielder', 'forward'))
  AND (division IS NULL
       OR division IN ('amateur', 'primera_d', 'primera_c', 'b_metro', 'nacional', 'primera'))
  AND (profile_source IS NULL OR profile_source IN ('questionnaire', 'skipped'))
  AND ((profile_source IS NULL) = (profile_set_at IS NULL))
  AND ((profile_source IS NULL) = (division IS NULL))
  AND (profile_source IS NULL OR position IS NOT NULL)
);

-- "Saltar" guarda un puesto de relleno (mediocampista o arquero) que solo sirve para
-- armar equipos. La Carta muestra el puesto únicamente si la persona lo eligió: en el
-- cuestionario (`profile_source`) o editando su Carta (esta columna).
ALTER TABLE rival_player_cards ADD COLUMN position_chosen boolean NOT NULL DEFAULT false;

-- "Saltar" (redefine la 133). Único cambio: respeta el puesto que ya eligió.
CREATE OR REPLACE FUNCTION rival_card_skip_profile(p_role text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_role IS NULL OR p_role NOT IN ('field', 'goalkeeper') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  UPDATE rival_player_cards SET
    position       = COALESCE(position,
                       CASE WHEN p_role = 'goalkeeper' THEN 'goalkeeper' ELSE 'midfielder' END),
    division       = 'primera_c',
    profile_source = 'skipped',
    profile_set_at = now(),
    updated_at     = now()
  WHERE player_id = v_actor
    AND profile_source IS NULL;
END;
$$;

-- ─── Qué partidos cuentan (sin EXECUTE para nadie) ──────────────────────────
-- Una fila por partido que jugó de titular con su cuenta: no cancelado, con el turno
-- vigente, ya empezado y de los últimos 12 meses.
--   counts  = suma. Suelto o de Fijo, la regla de `rival_fijo_counted` (136): con
--             resultado, o pasadas 48 h desde la hora. De club, solo con el
--             resultado oficial (confirmado por los dos clubes).
--   waiting = todavía no suma y está dentro de las 48 h: no corta las semanas.
--   week    = el lunes de su semana, por `bookings.date` (día operativo: el turno de
--             la 1 de la mañana del lunes es del domingo).
CREATE FUNCTION rival_card_counted(p_player uuid)
RETURNS TABLE (
  matchday_id uuid,
  week        date,
  counts      boolean,
  waiting     boolean,
  won         boolean,
  figura      boolean
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT g.id, date_trunc('week', g.day::timestamp)::date, g.counts,
         NOT g.counts AND now() < g.starts_at + interval '48 hours',
         g.counts AND g.won, g.counts AND g.figura
  FROM (
    SELECT m.id, b.date AS day, s.starts_at,
           CASE WHEN m.kind = 'club' THEN cr.matchday_id IS NOT NULL
                ELSE r.matchday_id IS NOT NULL OR now() >= s.starts_at + interval '48 hours'
           END AS counts,
           CASE WHEN m.kind = 'club' THEN COALESCE(
                  (e.club_id = x.home_club_id AND cr.home_score > cr.away_score)
                  OR (e.club_id = x.away_club_id AND cr.away_score > cr.home_score), false)
                ELSE r.split IS TRUE AND COALESCE(
                  (e.team = 'white' AND r.white_score > r.bib_score)
                  OR (e.team = 'bib' AND r.bib_score > r.white_score), false)
           END AS won,
           COALESCE(e.id = COALESCE(cr.figura_entry_id, r.figura_entry_id), false) AS figura
    FROM rival_matchday_entries e
    JOIN rival_matchdays m ON m.id = e.matchday_id AND m.status = 'open'
    CROSS JOIN LATERAL rival_md_booking_state(m.id) s
    JOIN bookings b ON b.id = m.booking_id
    LEFT JOIN rival_matchday_results r ON r.matchday_id = m.id
    LEFT JOIN rival_club_matches x ON x.matchday_id = m.id
    LEFT JOIN rival_club_results cr ON cr.matchday_id = m.id AND cr.status = 'confirmed'
    WHERE e.player_id = p_player AND e.status = 'starter' AND s.booking_state = 'verified'
      AND s.starts_at <= now() AND s.starts_at > now() - interval '12 months'
  ) g
$$;

-- Los cuatro números. Las semanas van de hoy hacia atrás hasta la primera vacía; la
-- semana en curso y una con un partido en espera ni suman ni cortan. Hoy es la fecha
-- argentina: si ya es lunes, la del turno de anoche es la semana anterior, que suma.
-- Sin EXECUTE para la app: recibe el jugador. El worker la usa para la descarga.
CREATE FUNCTION rival_card_totals(p_player uuid)
RETURNS TABLE (played integer, wins integer, figuras integer, weeks integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH games AS MATERIALIZED (
    SELECT * FROM rival_card_counted(p_player)
  ), today AS (
    SELECT date_trunc('week', now() AT TIME ZONE 'America/Argentina/Buenos_Aires') AS week
  ), broken AS (
    SELECT max(w.week)::date AS week
    FROM today t
    CROSS JOIN LATERAL generate_series(t.week - interval '54 weeks', t.week - interval '1 week',
                                       interval '1 week') AS w(week)
    WHERE NOT EXISTS (SELECT 1 FROM games g WHERE (g.counts OR g.waiting) AND g.week = w.week::date)
  )
  SELECT (count(*) FILTER (WHERE g.counts))::int,
         (count(*) FILTER (WHERE g.won))::int,
         (count(*) FILTER (WHERE g.figura))::int,
         (count(DISTINCT g.week) FILTER (WHERE g.counts AND g.week > (SELECT b.week FROM broken b)))::int
  FROM games g
$$;

-- ─── Tu Carta ───────────────────────────────────────────────────────────────
-- Solo la de quien pregunta: el jugador sale de la sesión. Sin sesión o sin carta,
-- ninguna fila. El club, solo si es oficial. La división no sale nunca de acá.
CREATE FUNCTION rival_card_me()
RETURNS TABLE (
  nickname           text,
  terms_version      text,
  field_position     text,
  avatar_url         text,
  questionnaire_done boolean,
  played             integer,
  wins               integer,
  figuras            integer,
  weeks              integer,
  club_name          text,
  club_initials      text,
  club_shield        text,
  club_pattern       text,
  club_color_a       text,
  club_color_b       text,
  club_number        integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT pc.nickname, pc.terms_version,
         CASE WHEN pc.position_chosen OR pc.profile_source = 'questionnaire' THEN pc.position END,
         p.avatar_url::text,
         pc.profile_source IS NOT DISTINCT FROM 'questionnaire',
         t.played, t.wins, t.figuras, t.weeks,
         c.name, c.initials, c.shield, c.pattern, c.color_a, c.color_b, c.number
  FROM rival_player_cards pc
  JOIN players p ON p.id = pc.player_id
  CROSS JOIN LATERAL rival_card_totals(pc.player_id) t
  LEFT JOIN LATERAL (
    SELECT k.name, k.initials, k.shield, k.pattern, k.color_a, k.color_b, cm.number::int AS number
    FROM rival_club_members cm
    JOIN rival_clubs k ON k.id = cm.club_id
    WHERE cm.player_id = pc.player_id AND cm.left_at IS NULL
      AND rival_club_state(k.id) = 'official'
  ) c ON true
  WHERE pc.player_id = rival_actor()
$$;

-- "Editar tu Carta": apodo y puesto. No toca la aceptación de las reglas ni la
-- división. Puesto NULL = no lo cambia. El filtro de palabras lo aplica la app.
CREATE FUNCTION rival_card_edit(p_nickname text, p_position text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_nickname IS NULL
     OR (p_position IS NOT NULL
         AND p_position NOT IN ('goalkeeper', 'defender', 'midfielder', 'forward')) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  UPDATE rival_player_cards SET
    nickname        = btrim(p_nickname),
    position        = COALESCE(p_position, position),
    position_chosen = position_chosen OR p_position IS NOT NULL,
    updated_at      = now()
  WHERE player_id = v_actor;
END;
$$;

-- ─── Postulados (redefine la 142) ───────────────────────────────────────────
-- Suma `played`: cuántos partidos jugó, la misma cuenta de Tu Carta. NULL (no se
-- dice nada) si no jugó ninguno, si se postula con su club o si todavía no aceptó la
-- versión de las reglas que lo cuenta (la versión termina en fecha).
DROP FUNCTION rival_search_applicants(uuid);

CREATE FUNCTION rival_search_applicants(p_search uuid)
RETURNS TABLE (
  application_id uuid,
  nickname       text,
  avatar_url     text,
  role           text,
  club_name      text,
  club_initials  text,
  club_shield    text,
  club_pattern   text,
  club_color_a   text,
  club_color_b   text,
  played         integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  v_md    uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT q.matchday_id INTO v_md FROM rival_searches q WHERE q.id = p_search;
  IF v_md IS NULL OR NOT rival_md_can_run(v_md, v_actor) THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  RETURN QUERY
  SELECT a.id, pc.nickname, CASE WHEN a.club_id IS NULL THEN p.avatar_url::text END, a.role,
         c.name, c.initials, c.shield, c.pattern, c.color_a, c.color_b,
         CASE WHEN a.club_id IS NULL
                AND substring(pc.terms_version FROM '\d{4}-\d{2}-\d{2}$') >= '2026-12-22'
              THEN (SELECT NULLIF(t.played, 0) FROM rival_card_totals(a.player_id) t) END
  FROM rival_search_applications a
  JOIN players p ON p.id = a.player_id AND p.status = 'active'
  JOIN rival_player_cards pc ON pc.player_id = a.player_id
  LEFT JOIN rival_clubs c ON c.id = a.club_id
  WHERE a.search_id = p_search AND a.status = 'pending'
  ORDER BY a.created_at, a.id;
END;
$$;

-- ─── Grants de funciones ────────────────────────────────────────────────────
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_card_counted(uuid)',
    'rival_card_totals(uuid)',
    'rival_card_me()',
    'rival_card_edit(text, text)',
    'rival_search_applicants(uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_card_me()',
    'rival_card_edit(text, text)',
    'rival_search_applicants(uuid)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION rival_card_totals(uuid) TO turnogol_worker';
  END IF;
END $$;
