-- 135: RIVAL Fase 1, Sprint 2, entrega 3 — guardar el resultado pide lo mismo que
-- "Voy" (decisión del dueño del 2026-12-14, punto 9 de "Ajustes al programar
-- (entrega 3)" en docs/decisions/2026-12-12-rival-fase1-sprint2.md): carta
-- aceptada y cuenta activa (`rival_md_require_card`) y sin baneo puesto por el
-- complejo (`rival_is_banned`), con los mismos errores que `rival_md_join`.
--
-- Solo redefine `rival_md_save_result` (134) con CREATE OR REPLACE: misma firma,
-- mismo SECURITY DEFINER y el mismo `SET search_path` (se repite: CREATE OR
-- REPLACE borra proconfig). Los permisos de la función no cambian.
--
-- Rollback manual: volver a correr el CREATE OR REPLACE de la 134.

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
  IF now() < s.starts_at THEN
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
