-- RIVAL: pegar la lista de WhatsApp al armar el partido (sigue a la 147).
-- Suma una columna y una función, y redefine cinco funciones. No toca datos.
--
-- Los de la lista son invitados sin cuenta, como los de siempre (nombre de pila,
-- reclaman su lugar, el nombre se borra a los 30 días), con tres diferencias:
--   1. los suma solo quien maneja el partido, juegue o no, y hasta llenar la
--      cancha: no cuentan para el tope de 3 por persona;
--   2. si quien los sumó se baja o lo sacan del grupo, se quedan: son del
--      partido, no de esa persona;
--   3. deshacer un reclamo equivocado siempre los devuelve a la lista.
-- Borrar la cuenta de quien los sumó no cambia: salen con ella
-- (rival_md_release_player, 145).

ALTER TABLE rival_matchday_entries ADD COLUMN from_list boolean NOT NULL DEFAULT false;
ALTER TABLE rival_matchday_entries ADD CONSTRAINT rival_md_entries_list_check
  CHECK (NOT from_list OR origin = 'guest');

-- ─── Sumar la lista ─────────────────────────────────────────────────────────
-- p_names y p_roles van de a pares. Entran todos de titulares o no entra nadie.
-- Quien la suma declara que son mayores de 18 y están avisados (lo muestra la
-- pantalla). El mensaje pegado nunca llega a la base: solo los nombres.
CREATE FUNCTION rival_md_add_list(p_code text, p_names text[], p_roles text[])
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_count integer := cardinality(p_names);
  v_gk    integer;
  m       rival_matchdays;
  s       record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  -- El tope es la cancha más grande: F11 con 4 de más.
  IF v_count IS NULL OR v_count NOT BETWEEN 1 AND 26
     OR cardinality(p_roles) IS DISTINCT FROM v_count
     OR array_ndims(p_names) <> 1 OR array_ndims(p_roles) <> 1
     OR EXISTS (SELECT 1 FROM unnest(p_names) n WHERE n IS NULL OR btrim(n) = '')
     OR EXISTS (SELECT 1 FROM unnest(p_roles) r
                WHERE r IS NULL OR r NOT IN ('field', 'goalkeeper')) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  m := rival_md_lock(p_code);
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF s.booking_state = 'lost' THEN
    RAISE EXCEPTION 'rival_booking_lost';
  END IF;
  IF s.starts_at <= now() THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  IF rival_is_banned(v_actor, m.tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  -- En un partido de club da false: ahí no hay invitados.
  IF NOT rival_md_can_manage(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF m.starters_count + v_count > m.max_starters THEN
    RAISE EXCEPTION 'rival_list_full';
  END IF;
  SELECT count(*) INTO v_gk FROM unnest(p_roles) r WHERE r = 'goalkeeper';
  IF m.goalkeepers_count + v_gk > 2 THEN
    RAISE EXCEPTION 'rival_gk_full';
  END IF;

  INSERT INTO rival_matchday_entries (
    matchday_id, origin, added_by_player_id, guest_name, guest_relation, role, status,
    queue_seq, from_list
  )
  SELECT m.id, 'guest', v_actor, btrim(l.name), 'guest', l.role, 'starter',
         m.entry_seq + l.pos::int, true
  FROM unnest(p_names, p_roles) WITH ORDINALITY AS l(name, role, pos)
  ORDER BY l.pos;
  UPDATE rival_matchdays SET entry_seq = entry_seq + v_count WHERE id = m.id;

  PERFORM rival_md_recount(m.id);
  RETURN v_count;
END;
$$;

-- ─── Me bajo (redefine la 130): los de la lista se quedan ───────────────────
CREATE OR REPLACE FUNCTION rival_md_leave(p_code text)
RETURNS TABLE (entry_id uuid, player_id uuid)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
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
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF s.starts_at <= now() THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;

  DELETE FROM rival_matchday_entries x
    WHERE x.matchday_id = m.id
      AND (x.player_id = v_actor
        OR (x.origin = 'guest' AND x.added_by_player_id = v_actor AND x.player_id IS NULL
          AND NOT x.from_list));
  UPDATE rival_matchday_entries x SET added_by_player_id = NULL
    WHERE x.matchday_id = m.id AND x.added_by_player_id = v_actor;

  RETURN QUERY SELECT * FROM rival_md_settle(m.id);
  PERFORM rival_md_recount(m.id);
END;
$$;

-- ─── +1 (redefine la 130): el tope de 3 no cuenta a los de la lista ─────────
CREATE OR REPLACE FUNCTION rival_md_add_guest(p_code text, p_name text, p_relation text, p_role text)
RETURNS TABLE (entry_id uuid, status text)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  m       rival_matchdays;
  s       record;
  v_id    uuid;
  v_st    text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_role NOT IN ('field', 'goalkeeper')
     OR p_relation NOT IN ('friend', 'family', 'teammate', 'guest') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  m := rival_md_lock(p_code);
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF s.booking_state = 'lost' THEN
    RAISE EXCEPTION 'rival_booking_lost';
  END IF;
  IF s.starts_at <= now() THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  IF rival_is_banned(v_actor, m.tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM rival_matchday_entries x WHERE x.matchday_id = m.id AND x.player_id = v_actor
  ) THEN
    RAISE EXCEPTION 'rival_guest_host_required';
  END IF;
  IF (SELECT count(*) FROM rival_matchday_entries x
      WHERE x.matchday_id = m.id AND x.added_by_player_id = v_actor AND NOT x.from_list) >= 3 THEN
    RAISE EXCEPTION 'rival_guest_limit';
  END IF;

  IF m.starters_count < m.max_starters THEN
    IF p_role = 'goalkeeper' AND m.goalkeepers_count >= 2 THEN
      RAISE EXCEPTION 'rival_gk_full';
    END IF;
    v_st := 'starter';
  ELSE
    v_st := 'bench';
  END IF;

  UPDATE rival_matchdays SET entry_seq = entry_seq + 1 WHERE id = m.id
    RETURNING entry_seq INTO m.entry_seq;
  INSERT INTO rival_matchday_entries (
    matchday_id, origin, added_by_player_id, guest_name, guest_relation, role, status, queue_seq
  ) VALUES (
    m.id, 'guest', v_actor, btrim(p_name), p_relation, p_role, v_st, m.entry_seq
  )
  RETURNING id INTO v_id;

  PERFORM rival_md_recount(m.id);
  RETURN QUERY SELECT v_id, v_st;
END;
$$;

-- ─── Sacar del Fijo (redefine la 140): los de la lista se quedan ────────────
CREATE OR REPLACE FUNCTION rival_fijo_remove(p_fijo uuid, p_member uuid)
RETURNS TABLE (matchday_id uuid, entry_id uuid, player_id uuid)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_target uuid;
  m        record;
BEGIN
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF rival_fijo_lock_member(p_fijo) <> 'admin' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  SELECT fm.player_id INTO v_target FROM rival_fijo_members fm
    WHERE fm.fijo_id = p_fijo AND fm.member_id = p_member AND fm.left_at IS NULL;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  -- Para irse uno está "Salir del grupo".
  IF v_target = rival_actor() THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;

  PERFORM 1 FROM rival_matchdays md
    WHERE md.fijo_id = p_fijo AND md.status = 'open'
    ORDER BY md.id
    FOR UPDATE;

  UPDATE rival_fijo_members SET left_at = now(), role = 'member'
    WHERE fijo_id = p_fijo AND player_id = v_target;
  UPDATE rival_fijos SET creator_left_at = now()
    WHERE id = p_fijo AND created_by_player_id = v_target AND creator_left_at IS NULL;

  FOR m IN
    SELECT md.id FROM rival_matchdays md
    WHERE md.fijo_id = p_fijo AND md.status = 'open'
      AND (SELECT s.starts_at FROM rival_md_booking_state(md.id) s) > now()
      AND EXISTS (SELECT 1 FROM rival_matchday_entries e
                  WHERE e.matchday_id = md.id
                    AND (e.player_id = v_target OR e.added_by_player_id = v_target))
    ORDER BY md.id
  LOOP
    DELETE FROM rival_matchday_entries e
      WHERE e.matchday_id = m.id
        AND (e.player_id = v_target
          OR (e.origin = 'guest' AND e.added_by_player_id = v_target AND e.player_id IS NULL
            AND NOT e.from_list));
    UPDATE rival_matchday_entries e SET added_by_player_id = NULL
      WHERE e.matchday_id = m.id AND e.added_by_player_id = v_target;
    RETURN QUERY SELECT m.id, q.entry_id, q.player_id FROM rival_md_settle(m.id) q;
    PERFORM rival_md_recount(m.id);
  END LOOP;
END;
$$;

-- ─── Volver a invitado (redefine la 140): el de la lista siempre vuelve ─────
CREATE OR REPLACE FUNCTION rival_md_revert_claim(p_code text, p_entry uuid)
RETURNS TABLE (entry_id uuid, player_id uuid)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  m       rival_matchdays;
  s       record;
  g       record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  m := rival_md_lock(p_code);
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF s.starts_at <= now() THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;

  SELECT x.id, x.origin, x.player_id, x.added_by_player_id, x.from_list INTO g
    FROM rival_matchday_entries x WHERE x.id = p_entry AND x.matchday_id = m.id;
  IF NOT FOUND OR g.origin <> 'guest' OR g.player_id IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  IF g.added_by_player_id IS DISTINCT FROM v_actor
     AND NOT rival_md_can_manage(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;

  IF NOT g.from_list AND (g.added_by_player_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM rival_matchday_entries x
    WHERE x.matchday_id = m.id AND x.player_id = g.added_by_player_id
  )) THEN
    DELETE FROM rival_matchday_entries WHERE id = g.id;
    RETURN QUERY SELECT * FROM rival_md_settle(m.id);
  ELSE
    UPDATE rival_matchday_entries SET player_id = NULL, claimed_at = NULL WHERE id = g.id;
  END IF;
  PERFORM rival_md_recount(m.id);
END;
$$;

-- ─── Plantel (redefine la 140) ──────────────────────────────────────────────
-- is_my_guest son mis +1: los que cuentan para el tope y se bajan conmigo.
CREATE OR REPLACE FUNCTION rival_md_roster(p_code text)
RETURNS TABLE (
  entry_id       uuid,
  origin         text,
  role           text,
  status         text,
  queue_seq      integer,
  bench_position integer,
  display_name   text,
  avatar_url     text,
  guest_relation text,
  host_name      text,
  is_me          boolean,
  is_my_guest    boolean,
  claimed        boolean,
  can_remove     boolean,
  can_revert     boolean,
  can_claim      boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor  uuid := rival_actor();
  m        rival_matchdays;
  v_manage boolean;
  v_in     boolean;
  v_open   boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE invite_code = p_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  -- Un partido de club tiene su propia lista (`rival_club_match_roster`).
  IF m.kind = 'club' THEN
    RAISE EXCEPTION 'rival_club_only';
  END IF;
  v_manage := rival_md_can_manage(m.id, v_actor);
  v_in := EXISTS (
    SELECT 1 FROM rival_matchday_entries x WHERE x.matchday_id = m.id AND x.player_id = v_actor
  );
  SELECT m.status = 'open' AND s.booking_state <> 'lost' AND s.starts_at > now()
    INTO v_open FROM rival_md_booking_state(m.id) s;

  RETURN QUERY
  SELECT x.id, x.origin, x.role, x.status, x.queue_seq,
         CASE WHEN x.status = 'bench'
              THEN (row_number() OVER (PARTITION BY x.status ORDER BY x.queue_seq))::int
         END,
         COALESCE(
           CASE WHEN x.player_id IS NOT NULL THEN pc.nickname ELSE x.guest_name END,
           'Invitado'
         ),
         CASE WHEN x.player_id IS NOT NULL THEN p.avatar_url END,
         x.guest_relation,
         hc.nickname,
         x.player_id IS NOT DISTINCT FROM v_actor AND x.player_id IS NOT NULL,
         x.added_by_player_id IS NOT DISTINCT FROM v_actor AND x.added_by_player_id IS NOT NULL
           AND NOT x.from_list,
         x.origin = 'guest' AND x.player_id IS NOT NULL,
         m.status = 'open' AND x.origin = 'guest' AND x.player_id IS NULL
           AND (x.added_by_player_id = v_actor OR v_manage),
         m.status = 'open' AND x.origin = 'guest' AND x.player_id IS NOT NULL
           AND (x.added_by_player_id = v_actor OR v_manage),
         COALESCE(v_open, false) AND NOT v_in AND x.origin = 'guest' AND x.player_id IS NULL
  FROM rival_matchday_entries x
  LEFT JOIN rival_player_cards pc ON pc.player_id = x.player_id
  LEFT JOIN players p ON p.id = x.player_id
  LEFT JOIN rival_player_cards hc ON hc.player_id = x.added_by_player_id
  WHERE x.matchday_id = m.id
  ORDER BY x.status DESC, x.queue_seq;
END;
$$;

-- ─── Grants ─────────────────────────────────────────────────────────────────
-- CREATE OR REPLACE conserva los permisos de las redefinidas.
DO $$
DECLARE
  r text;
BEGIN
  REVOKE EXECUTE ON FUNCTION rival_md_add_list(text, text[], text[]) FROM PUBLIC;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION rival_md_add_list(text, text[], text[]) FROM %I', r);
    END IF;
  END LOOP;
  GRANT EXECUTE ON FUNCTION rival_md_add_list(text, text[], text[]) TO turnogol_app;
END $$;
