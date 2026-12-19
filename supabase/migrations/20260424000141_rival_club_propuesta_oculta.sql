-- 141: RIVAL, partido de club. La propuesta del resultado se ve recién cuando es oficial.
--
-- Decisión del dueño (2026-12-19, docs/producto/rival.md): el marcador, los goles
-- y la Figura de un resultado entre clubes los ve quien tenga el link y una
-- cuenta recién cuando el resultado es oficial. Mientras está pendiente, solo
-- los capitanes y subcapitanes de los dos clubes (para "¿Salió así?" y para
-- corregir). Con "Sin acuerdo", nadie.
--
-- Solo funciones: un helper nuevo (`rival_club_result_visible`, sin EXECUTE
-- para nadie) y las dos lecturas que devuelven la propuesta
-- (`rival_club_match_view`, `rival_club_match_roster`), redefinidas con la
-- misma firma y los mismos permisos (CREATE OR REPLACE los conserva). Sin
-- tablas ni columnas: no hay nada que deshacer en los datos.
--
-- Rollback: volver a crear las dos lecturas como en la 140 y
-- DROP FUNCTION rival_club_result_visible(uuid, uuid).

-- ─── Lecturas del partido de club ───────────────────────────────────────────
-- Quién ve el marcador, los goles y la Figura de un partido de club: todos con
-- el resultado oficial (confirmado y turno vigente); con uno pendiente, solo los
-- capitanes y subcapitanes de los dos clubes. Sin acuerdo o sin resultado,
-- nadie. Sin EXECUTE para nadie.
CREATE FUNCTION rival_club_result_visible(p_matchday uuid, p_actor uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE((
    SELECT CASE r.status
             WHEN 'confirmed' THEN
               (SELECT s.booking_state = 'verified' FROM rival_md_booking_state(p_matchday) s)
             WHEN 'pending' THEN rival_club_match_role(p_matchday, p_actor) IS NOT NULL
             ELSE false
           END
    FROM rival_club_results r
    WHERE r.matchday_id = p_matchday
  ), false)
$$;

-- Con sesión (cualquier cuenta con el link): los dos clubes, cuántos van, qué
-- puedo hacer y el resultado (la propuesta, según
-- `rival_club_result_visible`). Sin sesión, ninguna fila.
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
  -- Se puede cargar o confirmar: los dos clubes, turno vigente, ya empezó, menos
  -- de 7 días, mínimo de cuentas y ningún club sin gente.
  v_open := m.status = 'open' AND x.away_club_id IS NOT NULL AND s.booking_state = 'verified'
    AND now() >= s.starts_at AND now() < s.starts_at + interval '7 days'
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

-- Los anotados, con sesión: apodo, número, arco y goles. El rol en el club solo
-- lo ve quien juega en ese mismo club. Los goles, con la misma regla que el
-- marcador (`rival_club_result_visible`); si no, 0. Nunca player_id ni foto.
CREATE OR REPLACE FUNCTION rival_club_match_roster(p_code text)
RETURNS TABLE (
  entry_id  uuid,
  side      text,
  nickname  text,
  number    integer,
  play_role text,
  club_role text,
  goals     integer,
  is_me     boolean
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
  x       rival_club_matches;
  v_mine  uuid;
  v_see   boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT id INTO v_md FROM rival_matchdays WHERE invite_code = p_code AND kind = 'club';
  SELECT * INTO x FROM rival_club_matches WHERE matchday_id = v_md;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  SELECT club_id INTO v_mine FROM rival_club_members
    WHERE player_id = v_actor AND left_at IS NULL;
  v_see := rival_club_result_visible(v_md, v_actor);
  RETURN QUERY
  SELECT e.id,
         CASE WHEN e.club_id = x.home_club_id THEN 'home' ELSE 'away' END,
         COALESCE(pc.nickname, 'Jugador'),
         cm.number::int,
         e.role,
         CASE WHEN e.club_id = v_mine THEN cm.role END,
         CASE WHEN v_see THEN e.goals::int ELSE 0 END,
         e.player_id = v_actor
  FROM rival_matchday_entries e
  LEFT JOIN rival_player_cards pc ON pc.player_id = e.player_id
  -- El número vigente; si ya se fue (partido jugado), el último que tuvo.
  LEFT JOIN LATERAL (
    SELECT y.number, y.role FROM rival_club_members y
    WHERE y.club_id = e.club_id AND y.player_id = e.player_id
    ORDER BY y.left_at DESC NULLS FIRST
    LIMIT 1
  ) cm ON true
  WHERE e.matchday_id = v_md
  ORDER BY (e.club_id = x.home_club_id) DESC, e.queue_seq;
END;
$$;

DO $$
DECLARE
  r text;
BEGIN
  REVOKE EXECUTE ON FUNCTION rival_club_result_visible(uuid, uuid) FROM PUBLIC;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION rival_club_result_visible(uuid, uuid) FROM %I', r);
    END IF;
  END LOOP;
END $$;
