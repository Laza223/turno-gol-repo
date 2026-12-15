-- 133: RIVAL Fase 1, Sprint 2, entrega 2 — el cuestionario de división y Armar
-- equipos. Decisión: docs/decisions/2026-12-12-rival-fase1-sprint2.md (puntos 6,
-- 7 y 9, "Reglas donde el blueprint calla → Equipos" y "Plan técnico → Entrega 2").
--
-- 100 % aditiva sobre la 130 y la 131: columnas nuevas con su CHECK, funciones
-- nuevas y un trigger nuevo sobre `rival_matchday_entries`. No redefine ninguna
-- función existente. Inerte hasta que el código la llame con
-- `RIVAL_V2_ALLOWLIST` cargada: sin `teams_saved_at` el trigger no hace nada.
--
-- Mismo régimen que la 130: las tablas siguen deny-all para la app y todo pasa
-- por funciones SECURITY DEFINER con `SET search_path`, sesión de jugador, el
-- candado compartido de baja de cuenta y después la fila del partido FOR
-- UPDATE. Nunca se lockea ni se escribe una fila de `bookings` ni de `players`.
--
-- Lo que NUNCA sale de la base hacia afuera de quien gestiona: el peso oculto
-- (1..6) y el puesto declarado. `rival_md_team_inputs` los devuelve solo a quien
-- gestiona el partido y el servidor los usa para el motor
-- (`src/modules/rival/team-balance.ts`); al navegador viajan listas de ids.
-- Las respuestas del cuestionario no se guardan: solo el puesto y la división.
--
-- Datos personales: puesto y división viven en la carta (`rival_player_cards`),
-- así que la baja de cuenta (`rival_md_release_player`, que borra la carta) y el
-- export ARCO los alcanzan sin tocar nada más que el export. El equipo de cada
-- lugar cae con la fila (CASCADE desde `rival_matchdays`) en el wipe por
-- complejo y en la purga a 12 meses.
--
-- Rollback manual (nada lo usa fuera de RIVAL Fase 1):
--   DROP TRIGGER trg_rival_md_entries_team ON rival_matchday_entries;
--   DROP FUNCTION rival_md_entry_team(), rival_md_teams(text),
--     rival_md_save_teams(text, uuid[], uuid[], boolean), rival_md_team_inputs(text),
--     rival_card_profile_pending(), rival_card_skip_profile(text),
--     rival_card_set_profile(text, integer, integer, integer), rival_md_can_manage(uuid, uuid);
--   ALTER TABLE rival_matchdays DROP COLUMN teams_manual, DROP COLUMN teams_saved_at;
--   ALTER TABLE rival_matchday_entries DROP CONSTRAINT rival_md_entries_team_check,
--     DROP COLUMN team;
--   ALTER TABLE rival_player_cards DROP CONSTRAINT rival_player_cards_profile_check,
--     DROP COLUMN profile_set_at, DROP COLUMN profile_source, DROP COLUMN division,
--     DROP COLUMN position;

-- ─── Columnas nuevas ────────────────────────────────────────────────────────

-- La carta suma el puesto declarado y la división (Blueprint 2B-2). Las tres
-- respuestas no se guardan. profile_source: questionnaire = lo completó;
-- skipped = tocó "Saltar" (o cerró la hoja). Todo NULL = todavía no se le
-- preguntó. Las divisiones de `nacional` y `primera` existen para Tu Carta
-- (Sprint 4): el cuestionario llega como mucho a `b_metro`.
ALTER TABLE rival_player_cards
  ADD COLUMN position       text,
  ADD COLUMN division       text,
  ADD COLUMN profile_source text,
  ADD COLUMN profile_set_at timestamptz;
ALTER TABLE rival_player_cards ADD CONSTRAINT rival_player_cards_profile_check CHECK (
  (position IS NULL OR position IN ('goalkeeper', 'defender', 'midfielder', 'forward'))
  AND (division IS NULL
       OR division IN ('amateur', 'primera_d', 'primera_c', 'b_metro', 'nacional', 'primera'))
  AND (profile_source IS NULL OR profile_source IN ('questionnaire', 'skipped'))
  AND ((profile_source IS NULL) = (profile_set_at IS NULL))
  AND ((profile_source IS NULL) = (position IS NULL))
  AND ((profile_source IS NULL) = (division IS NULL))
);

-- El equipo de cada lugar: white = sin pechera, bib = con pechera. Solo los
-- titulares tienen equipo; NULL = todavía no se armaron equipos o está en el banco.
ALTER TABLE rival_matchday_entries ADD COLUMN team text;
ALTER TABLE rival_matchday_entries ADD CONSTRAINT rival_md_entries_team_check
  CHECK (team IS NULL OR (team IN ('white', 'bib') AND status = 'starter'));

-- Cuándo se guardaron los equipos por última vez (NULL = nunca) y si fue a mano
-- ("Editado a mano") o tal como los dejó el motor ("Equipos parejos").
ALTER TABLE rival_matchdays
  ADD COLUMN teams_saved_at timestamptz,
  ADD COLUMN teams_manual   boolean NOT NULL DEFAULT false;

-- ─── Helper: ¿gestiona el partido? ──────────────────────────────────────────
-- El creador o un admin activo del Fijo: la misma regla que repiten las
-- funciones de la 130 y la 131, en una sola. Sin EXECUTE para nadie.
CREATE FUNCTION rival_md_can_manage(p_matchday uuid, p_actor uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT p_actor IS NOT NULL AND EXISTS (
    SELECT 1 FROM rival_matchdays m
    WHERE m.id = p_matchday
      AND (m.creator_player_id = p_actor
        OR EXISTS (SELECT 1 FROM rival_fijo_members fm
                   WHERE fm.fijo_id = m.fijo_id AND fm.player_id = p_actor
                     AND fm.role = 'admin' AND fm.left_at IS NULL))
  )
$$;

-- ─── Cuestionario ───────────────────────────────────────────────────────────
-- p_position: goalkeeper | defender | midfielder | forward. p_q1..p_q3: 1..3
-- (frecuencia, historia, ritmo). La división sale de la suma:
--   3 → amateur; 4–5 → primera_d; 6–7 → primera_c; 8–9 → b_metro (techo).
-- Devuelve void: ni la suma ni la división salen de acá. Si la cuenta ya
-- completó el cuestionario no cambia nada (se pregunta una sola vez; editarlo
-- es de Tu Carta, Sprint 4). Sobre un "Saltar" sí escribe: completar le gana a
-- saltear (dos pestañas abiertas, por ejemplo).
CREATE FUNCTION rival_card_set_profile(p_position text, p_q1 integer, p_q2 integer, p_q3 integer)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_sum   integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_position IS NULL OR p_position NOT IN ('goalkeeper', 'defender', 'midfielder', 'forward')
     OR p_q1 IS NULL OR p_q1 NOT BETWEEN 1 AND 3
     OR p_q2 IS NULL OR p_q2 NOT BETWEEN 1 AND 3
     OR p_q3 IS NULL OR p_q3 NOT BETWEEN 1 AND 3 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  v_sum := p_q1 + p_q2 + p_q3;
  UPDATE rival_player_cards SET
    position       = p_position,
    division       = CASE
                       WHEN v_sum <= 3 THEN 'amateur'
                       WHEN v_sum <= 5 THEN 'primera_d'
                       WHEN v_sum <= 7 THEN 'primera_c'
                       ELSE 'b_metro'
                     END,
    profile_source = 'questionnaire',
    profile_set_at = now(),
    updated_at     = now()
  WHERE player_id = v_actor
    AND profile_source IS DISTINCT FROM 'questionnaire';
END;
$$;

-- "Saltar" (o cerrar la hoja): puesto según cómo se anotó (arquero si tocó
-- "Arquero", si no mediocampista) y la división del medio, `primera_c` (peso 3,
-- el mismo de quien no contestó y de un invitado). Solo si todavía no se le
-- preguntó: no pisa un cuestionario completo ni un "Saltar" anterior.
CREATE FUNCTION rival_card_skip_profile(p_role text)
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
    position       = CASE WHEN p_role = 'goalkeeper' THEN 'goalkeeper' ELSE 'midfielder' END,
    division       = 'primera_c',
    profile_source = 'skipped',
    profile_set_at = now(),
    updated_at     = now()
  WHERE player_id = v_actor
    AND profile_source IS NULL;
END;
$$;

-- ¿Hay que abrirle el cuestionario? true = tiene carta y nunca se le preguntó.
-- Sin sesión o sin carta, false.
CREATE FUNCTION rival_card_profile_pending()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE((
    SELECT c.profile_source IS NULL
    FROM rival_player_cards c
    WHERE c.player_id = rival_actor()
  ), false)
$$;

-- ─── Armar equipos: lo que necesita el motor ───────────────────────────────
-- Solo quien gestiona. Una fila por titular: su rol en el partido (arquero o
-- jugador), el peso oculto y el puesto declarado. Peso: el de la división de
-- la carta (amateur 1 … primera 6); sin carta con perfil, o invitado sin
-- reclamar, 3. La lee el servidor para el motor y NUNCA viaja al navegador.
CREATE FUNCTION rival_md_team_inputs(p_code text)
RETURNS TABLE (entry_id uuid, role text, weight integer, field_position text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  m       rival_matchdays;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE invite_code = p_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  IF NOT rival_md_can_manage(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  RETURN QUERY
  SELECT x.id, x.role,
         CASE c.division
           WHEN 'amateur'   THEN 1
           WHEN 'primera_d' THEN 2
           WHEN 'primera_c' THEN 3
           WHEN 'b_metro'   THEN 4
           WHEN 'nacional'  THEN 5
           WHEN 'primera'   THEN 6
           ELSE 3
         END,
         c.position
  FROM rival_matchday_entries x
  LEFT JOIN rival_player_cards c ON c.player_id = x.player_id
  WHERE x.matchday_id = m.id AND x.status = 'starter'
  ORDER BY x.queue_seq;
END;
$$;

-- ─── Guardar equipos ────────────────────────────────────────────────────────
-- Quien gestiona, con el partido abierto, el turno vigente y antes de la hora,
-- con 4 titulares o más. Si los titulares que mandó el editor no son los de
-- ahora, NO tira excepción (dejaría la transacción abortada y no se podrían
-- leer los nuevos): devuelve `stale` con los titulares actuales, sin escribir.
-- Validaciones: sin repetidos ni nulos, diferencia de tamaños ≤ 1 y, con dos
-- arqueros titulares, uno en cada equipo. Los arrays se pasan como
-- `ARRAY[...]::uuid[]` desde TS (ver `canteen-sale.service.ts`).
CREATE FUNCTION rival_md_save_teams(p_code text, p_white uuid[], p_bib uuid[], p_manual boolean)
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
  v_all     uuid[];
  v_now     uuid[];
  v_gk_w    integer;
  v_gk_b    integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_white IS NULL OR p_bib IS NULL OR p_manual IS NULL
     OR array_position(p_white, NULL) IS NOT NULL
     OR array_position(p_bib, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  m := rival_md_lock(p_code);
  IF NOT rival_md_can_manage(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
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

  v_all := p_white || p_bib;
  -- Repetidos (dentro de un equipo o en los dos): entrada mal armada, no "cambió la lista".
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

  IF cardinality(v_now) < 4 THEN
    RAISE EXCEPTION 'rival_teams_too_few';
  END IF;
  IF abs(cardinality(p_white) - cardinality(p_bib)) > 1 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  SELECT count(*) FILTER (WHERE x.id = ANY (p_white)),
         count(*) FILTER (WHERE x.id = ANY (p_bib))
    INTO v_gk_w, v_gk_b
    FROM rival_matchday_entries x
    WHERE x.matchday_id = m.id AND x.status = 'starter' AND x.role = 'goalkeeper';
  IF v_gk_w + v_gk_b = 2 AND v_gk_w <> 1 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;

  UPDATE rival_matchday_entries x SET team = CASE
      WHEN x.id = ANY (p_white) THEN 'white'
      WHEN x.id = ANY (p_bib) THEN 'bib'
    END
    WHERE x.matchday_id = m.id;
  UPDATE rival_matchdays SET teams_saved_at = now(), teams_manual = p_manual WHERE id = m.id;

  RETURN QUERY SELECT 'saved'::text, NULL::uuid;
END;
$$;

-- ─── Lectura: el equipo de cada lugar ───────────────────────────────────────
-- Con sesión, como `rival_md_roster` (cualquier cuenta con el link). Solo los
-- lugares con equipo; sin equipos guardados, ninguna fila. `manual` y
-- `saved_at` se repiten en cada fila (el editor arranca de ahí).
CREATE FUNCTION rival_md_teams(p_code text)
RETURNS TABLE (entry_id uuid, team text, manual boolean, saved_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  m       rival_matchdays;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE invite_code = p_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  IF m.teams_saved_at IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT x.id, x.team, m.teams_manual, m.teams_saved_at
  FROM rival_matchday_entries x
  WHERE x.matchday_id = m.id AND x.status = 'starter' AND x.team IS NOT NULL
  ORDER BY x.queue_seq;
END;
$$;

-- ─── Trigger: quien entra de titular con equipos ya guardados ──────────────
-- Va al equipo con menos titulares (empate: sin pechera). Así el que sube del
-- banco hereda el lugar del que se bajó, y un "Voy" o un invitado llenan el
-- hueco. Excepción: un arquero que entra con el arco de ese equipo ya ocupado
-- va al otro si la diferencia de tamaños queda en 1 o menos.
-- Cubre `rival_md_join`, `rival_md_add_guest` y el ascenso de `rival_md_settle`
-- (también el de la baja de cuenta, que corre como el worker) sin redefinir
-- ninguna función. El reclamo de invitado no lo dispara: no cambia `status`.
-- Quien escribe ya tiene lockeada la fila del partido. No llama a ninguna
-- función `rival_md_*` de primer nivel.
CREATE FUNCTION rival_md_entry_team()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_saved  timestamptz;
  v_white  integer;
  v_bib    integer;
  v_gk_w   integer;
  v_gk_b   integer;
  v_team   text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'starter' THEN
    RETURN NEW;
  END IF;
  SELECT m.teams_saved_at INTO v_saved FROM rival_matchdays m WHERE m.id = NEW.matchday_id;
  IF v_saved IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT count(*) FILTER (WHERE x.team = 'white'),
         count(*) FILTER (WHERE x.team = 'bib'),
         count(*) FILTER (WHERE x.team = 'white' AND x.role = 'goalkeeper'),
         count(*) FILTER (WHERE x.team = 'bib' AND x.role = 'goalkeeper')
    INTO v_white, v_bib, v_gk_w, v_gk_b
    FROM rival_matchday_entries x
    WHERE x.matchday_id = NEW.matchday_id AND x.status = 'starter' AND x.id <> NEW.id;

  v_team := CASE WHEN v_bib < v_white THEN 'bib' ELSE 'white' END;
  IF NEW.role = 'goalkeeper' THEN
    IF v_team = 'white' AND v_gk_w > 0 AND v_gk_b = 0 AND abs((v_bib + 1) - v_white) <= 1 THEN
      v_team := 'bib';
    ELSIF v_team = 'bib' AND v_gk_b > 0 AND v_gk_w = 0 AND abs((v_white + 1) - v_bib) <= 1 THEN
      v_team := 'white';
    END IF;
  END IF;
  NEW.team := v_team;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rival_md_entries_team
  BEFORE INSERT OR UPDATE OF status ON rival_matchday_entries
  FOR EACH ROW
  WHEN (NEW.status = 'starter' AND NEW.team IS NULL)
  EXECUTE FUNCTION rival_md_entry_team();

COMMENT ON COLUMN rival_player_cards.division IS
  'División declarada (cuestionario) o primera_c (Saltar). Peso oculto: nunca sale de rival_md_team_inputs, que solo ve quien gestiona.';
COMMENT ON COLUMN rival_matchday_entries.team IS
  'Equipo del titular: white = sin pechera, bib = con pechera. Lo escriben rival_md_save_teams y el trigger trg_rival_md_entries_team.';

-- ─── Grants de funciones ────────────────────────────────────────────────────
-- Mismo patrón que la 130 y la 131: REVOKE de PUBLIC/anon/authenticated/app
-- para todas; la app recibe solo las de primer nivel; el helper y la función
-- del trigger no tienen EXECUTE para nadie.
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_md_can_manage(uuid, uuid)',
    'rival_card_set_profile(text, integer, integer, integer)',
    'rival_card_skip_profile(text)',
    'rival_card_profile_pending()',
    'rival_md_team_inputs(text)',
    'rival_md_save_teams(text, uuid[], uuid[], boolean)',
    'rival_md_teams(text)',
    'rival_md_entry_team()'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_card_set_profile(text, integer, integer, integer)',
    'rival_card_skip_profile(text)',
    'rival_card_profile_pending()',
    'rival_md_team_inputs(text)',
    'rival_md_save_teams(text, uuid[], uuid[], boolean)',
    'rival_md_teams(text)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;
END $$;
