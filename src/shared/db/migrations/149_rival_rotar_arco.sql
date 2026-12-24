-- RIVAL: partidos que se juegan rotando el arco (sigue a la 148).
-- Suma una columna, tres funciones y dos triggers en tablas de RIVAL. No
-- redefine ninguna función ni toca datos.
--
-- Si rotan el arco no hay arqueros: todos van de jugador y nadie busca arquero.
-- NULL = nadie lo eligió (los partidos de antes y los de club): se comporta
-- como siempre, con hasta dos arqueros.

ALTER TABLE rival_matchdays ADD COLUMN rotating_goal boolean;
ALTER TABLE rival_matchdays ADD CONSTRAINT rival_matchdays_rotating_check
  CHECK (rotating_goal IS NOT TRUE OR goalkeepers_count = 0);

-- ─── Nadie de arquero ───────────────────────────────────────────────────────
-- Quien llegue pidiendo el arco (un link viejo, una pantalla abierta de antes)
-- entra igual, de jugador. Corre antes que trg_rival_md_entries_team (orden
-- alfabético), que reparte según el puesto.
CREATE FUNCTION rival_md_rotating_role()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM rival_matchdays m
             WHERE m.id = NEW.matchday_id AND m.rotating_goal IS TRUE) THEN
    NEW.role := 'field';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rival_md_entries_goal
  BEFORE INSERT OR UPDATE OF role ON rival_matchday_entries
  FOR EACH ROW
  WHEN (NEW.role = 'goalkeeper')
  EXECUTE FUNCTION rival_md_rotating_role();

CREATE FUNCTION rival_search_rotating_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM rival_matchdays m
             WHERE m.id = NEW.matchday_id AND m.rotating_goal IS TRUE) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rival_searches_goal
  BEFORE INSERT OR UPDATE OF goalkeeper ON rival_searches
  FOR EACH ROW
  WHEN (NEW.goalkeeper)
  EXECUTE FUNCTION rival_search_rotating_guard();

-- ─── Elegirlo ───────────────────────────────────────────────────────────────
-- Lo llama Armar en la misma transacción que crea el partido. Solo quien lo
-- maneja (en uno de club da false) y antes de que haya un arquero anotado.
CREATE FUNCTION rival_md_set_rotating(p_code text, p_rotating boolean)
RETURNS void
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
  IF p_rotating IS NULL THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  m := rival_md_lock(p_code);
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  IF NOT rival_md_can_manage(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_rotating AND (m.goalkeepers_count > 0 OR EXISTS (
       SELECT 1 FROM rival_matchday_entries e
       WHERE e.matchday_id = m.id AND e.role = 'goalkeeper')) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  UPDATE rival_matchdays SET rotating_goal = p_rotating WHERE id = m.id;
END;
$$;

-- ─── Leerlo ─────────────────────────────────────────────────────────────────
-- De los partidos que ya tengo por su link, cuáles rotan. Sin personas: lo ve
-- cualquiera con el link, como el cupo.
CREATE FUNCTION rival_md_rotating(p_codes text[])
RETURNS SETOF text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT m.invite_code FROM rival_matchdays m
  WHERE cardinality(p_codes) <= 100 AND m.invite_code = ANY (p_codes)
    AND m.rotating_goal IS TRUE
$$;

-- Mis Fijos que vienen rotando: lo que se eligió en la última fecha armada. Si
-- nadie lo eligió nunca, rotan salvo que en esa fecha haya habido un arquero
-- (es lo más común en un Fijo, decisión 2026-12-24).
CREATE FUNCTION rival_fijos_rotating()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT fm.fijo_id
  FROM rival_fijo_members fm
  LEFT JOIN LATERAL (
    SELECT COALESCE(m.rotating_goal, m.goalkeepers_count = 0) AS rotates
    FROM rival_matchdays m
    WHERE m.fijo_id = fm.fijo_id AND m.status = 'open'
    ORDER BY m.starts_at DESC
    LIMIT 1
  ) l ON true
  WHERE fm.player_id = rival_actor() AND fm.left_at IS NULL AND COALESCE(l.rotates, true)
$$;

-- ─── Grants ─────────────────────────────────────────────────────────────────
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_md_rotating_role()', 'rival_search_rotating_guard()',
    'rival_md_set_rotating(text, boolean)', 'rival_md_rotating(text[])', 'rival_fijos_rotating()'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;
  GRANT EXECUTE ON FUNCTION rival_md_set_rotating(text, boolean) TO turnogol_app;
  GRANT EXECUTE ON FUNCTION rival_md_rotating(text[]) TO turnogol_app;
  GRANT EXECUTE ON FUNCTION rival_fijos_rotating() TO turnogol_app;
END $$;
