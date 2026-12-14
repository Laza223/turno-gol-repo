-- 134: RIVAL Fase 1, Sprint 2, entrega 3 — Post-partido (marcador, goles y
-- Figura). Decisión: docs/decisions/2026-12-12-rival-fase1-sprint2.md (punto 8,
-- "Reglas donde el blueprint calla → Post-partido" y "Plan técnico → Entrega 3"),
-- con las reglas de docs/decisions/2026-12-12-revision-legal-rival.md, que mandan:
--   - el marcador, los goles y la Figura los ve quien tiene el link Y una cuenta
--     (texto publicado de las reglas): `rival_md_result` sin sesión no devuelve nada;
--   - el gol en contra es un conteo por lado, sin persona: nunca hay un nombre
--     que mostrar;
--   - la baja de cuenta borra el lugar (y con él sus goles) y la Figura cae a NULL
--     (FK ON DELETE SET NULL); el marcador queda.
--
-- 100 % aditiva sobre la 130, la 131 y la 133: una tabla nueva, una columna nueva
-- con su CHECK, dos funciones nuevas y `rival_md_release_player` redefinida con
-- la misma firma (suma soltar `saved_by`). Inerte hasta que el código la llame
-- con `RIVAL_V2_ALLOWLIST` cargada.
--
-- Mismo régimen que la 130: deny-all para la app; todo pasa por funciones
-- SECURITY DEFINER con `SET search_path`, sesión de jugador, el candado
-- compartido de baja de cuenta y después la fila del partido FOR UPDATE. Nunca
-- se lockea ni se escribe una fila de `bookings` ni de `players`. Nunca se llama
-- a `rival_md_settle`: nadie sube del banco a un acta cerrada.
--
-- Datos personales: los goles viven en el lugar (`rival_matchday_entries.goals`)
-- y el resultado cuelga del partido (CASCADE): el wipe por complejo y la purga a
-- 12 meses los alcanzan solos. `saved_by` se suelta en la baja de cuenta.
--
-- Rollback manual (nada lo usa fuera de RIVAL Fase 1):
--   DROP FUNCTION rival_md_result(text),
--     rival_md_save_result(text, integer, integer, boolean, uuid[], uuid[], uuid[],
--       uuid[], integer[], integer, integer, uuid);
--   DROP TABLE rival_matchday_results;
--   ALTER TABLE rival_matchday_entries DROP CONSTRAINT rival_md_entries_goals_check,
--     DROP COLUMN goals;
--   -- y volver a crear rival_md_release_player con el cuerpo de la 131.

-- ─── Goles de cada lugar ────────────────────────────────────────────────────
-- Solo un titular puede tener goles (el acta son los titulares). Un lugar que se
-- borra (baja de cuenta, "Ajustar quiénes vinieron") se lleva sus goles.
ALTER TABLE rival_matchday_entries ADD COLUMN goals smallint NOT NULL DEFAULT 0;
ALTER TABLE rival_matchday_entries ADD CONSTRAINT rival_md_entries_goals_check
  CHECK (goals BETWEEN 0 AND 99 AND (goals = 0 OR status = 'starter'));

-- ─── El resultado ───────────────────────────────────────────────────────────
-- Uno por partido. white = sin pechera, bib = con pechera. split = false es
-- "Guardar solo el marcador": partido jugado sin equipos, sin goles ni en contra
-- (la Figura sí). own_goals_* = goles en contra que suman al marcador de ese lado.
CREATE TABLE rival_matchday_results (
  matchday_id      uuid        PRIMARY KEY REFERENCES rival_matchdays(id) ON DELETE CASCADE,
  white_score      smallint    NOT NULL,
  bib_score        smallint    NOT NULL,
  split            boolean     NOT NULL,
  own_goals_white  smallint    NOT NULL DEFAULT 0,
  own_goals_bib    smallint    NOT NULL DEFAULT 0,
  figura_entry_id  uuid        REFERENCES rival_matchday_entries(id) ON DELETE SET NULL,
  saved_by         uuid        REFERENCES players(id),
  first_saved_at   timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rival_md_results_score_check
    CHECK (white_score BETWEEN 0 AND 99 AND bib_score BETWEEN 0 AND 99),
  CONSTRAINT rival_md_results_own_check CHECK (
    own_goals_white BETWEEN 0 AND 99 AND own_goals_bib BETWEEN 0 AND 99
    AND own_goals_white <= white_score AND own_goals_bib <= bib_score
    AND (split OR (own_goals_white = 0 AND own_goals_bib = 0))
  )
);
CREATE INDEX idx_rival_md_results_figura
  ON rival_matchday_results (figura_entry_id) WHERE figura_entry_id IS NOT NULL;
CREATE INDEX idx_rival_md_results_saved_by
  ON rival_matchday_results (saved_by) WHERE saved_by IS NOT NULL;

COMMENT ON TABLE rival_matchday_results IS
  'Post-partido de RIVAL Fase 1: marcador, en contra por lado y Figura. Sin policies ni permisos para la app: se lee y escribe solo por rival_md_result y rival_md_save_result.';
COMMENT ON COLUMN rival_matchday_entries.goals IS
  'Goles del titular en el post-partido. Los escribe solo rival_md_save_result.';

DO $$
DECLARE
  r text;
BEGIN
  ALTER TABLE rival_matchday_results ENABLE ROW LEVEL SECURITY;
  ALTER TABLE rival_matchday_results FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON rival_matchday_results FROM PUBLIC;
  -- 037 da CRUD por default a turnogol_app en toda tabla nueva: se le saca.
  REVOKE ALL ON rival_matchday_results FROM turnogol_app;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON rival_matchday_results FROM %I', r);
    END IF;
  END LOOP;
  -- El worker la lee para el export ARCO; las acciones referenciales (CASCADE,
  -- SET NULL) corren como dueño de la tabla y no necesitan permisos.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    EXECUTE 'REVOKE ALL ON rival_matchday_results FROM turnogol_worker';
    EXECUTE 'GRANT SELECT ON rival_matchday_results TO turnogol_worker';
  END IF;
END $$;

-- ─── Guardar el resultado ───────────────────────────────────────────────────
-- Quien gestiona (creador, o admin activo del Fijo: si el creador se dio de
-- baja, lo carga el admin del Fijo; en un partido suelto, nadie). Partido no
-- cancelado y turno no cancelado por el complejo. Ventana con la hora VIGENTE
-- del turno: desde la hora hasta 7 días después; si ya hay resultado, además,
-- hasta 24 h después de la primera carga.
--
-- p_white ∪ p_bib ∪ p_removed tienen que ser exactamente los titulares de ahora;
-- si no, NO tira excepción (dejaría la transacción abortada): devuelve `stale`
-- con los titulares actuales, sin escribir. p_removed = "Ajustar quiénes
-- vinieron": se BORRA su lugar, sin registro de ausencia (como "Me bajo").
-- Con p_split = false: p_bib, goles y en contra vacíos; los equipos quedan NULL.
-- Goles en dos arrays paralelos (entrada, cantidad 1..99). Por lado:
-- Σ goles + en contra ≤ marcador. Figura opcional, una, entre los que jugaron.
CREATE FUNCTION rival_md_save_result(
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

-- ─── Leer el resultado ──────────────────────────────────────────────────────
-- Sin sesión, ninguna fila (las reglas publicadas: link Y cuenta). Con sesión y
-- resultado: una fila con el marcador, los equipos finales, los goles por lugar
-- (arrays paralelos) y la Figura. Nunca player_id ni nombres: los apodos salen
-- de `rival_md_roster`. `correctable` = quien lee puede corregirlo ahora.
CREATE FUNCTION rival_md_result(p_code text)
RETURNS TABLE (
  white_score     integer,
  bib_score       integer,
  split           boolean,
  own_goals_white integer,
  own_goals_bib   integer,
  figura_entry_id uuid,
  verified        boolean,
  first_saved_at  timestamptz,
  correctable     boolean,
  white_entries   uuid[],
  bib_entries     uuid[],
  goal_entries    uuid[],
  goal_counts     integer[]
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
  s       record;
BEGIN
  IF v_actor IS NULL THEN
    RETURN;
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE invite_code = p_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  RETURN QUERY
  SELECT r.white_score::int, r.bib_score::int, r.split,
         r.own_goals_white::int, r.own_goals_bib::int, r.figura_entry_id,
         s.booking_state = 'verified', r.first_saved_at,
         rival_md_can_manage(m.id, v_actor) AND m.status = 'open'
           AND s.booking_state <> 'lost'
           AND now() < s.starts_at + interval '7 days'
           AND now() < r.first_saved_at + interval '24 hours',
         COALESCE((SELECT array_agg(x.id ORDER BY x.queue_seq) FROM rival_matchday_entries x
                   WHERE x.matchday_id = m.id AND x.status = 'starter'
                     AND (x.team = 'white' OR (NOT r.split))), '{}'),
         COALESCE((SELECT array_agg(x.id ORDER BY x.queue_seq) FROM rival_matchday_entries x
                   WHERE x.matchday_id = m.id AND x.status = 'starter' AND x.team = 'bib'
                     AND r.split), '{}'),
         COALESCE((SELECT array_agg(x.id ORDER BY x.queue_seq) FROM rival_matchday_entries x
                   WHERE x.matchday_id = m.id AND x.goals > 0), '{}'),
         COALESCE((SELECT array_agg(x.goals::int ORDER BY x.queue_seq) FROM rival_matchday_entries x
                   WHERE x.matchday_id = m.id AND x.goals > 0), '{}')
  FROM rival_matchday_results r
  WHERE r.matchday_id = m.id;
END;
$$;

-- ─── Baja de cuenta ─────────────────────────────────────────────────────────
-- Misma firma, mismo SET search_path y mismo cuerpo que la 131 (no cancela un
-- partido ya jugado; no sube a nadie del banco en un acta cerrada), más:
--   (d) suelta `saved_by` en los resultados que cargó la persona.
-- Sus goles se van con su lugar (DELETE) y la Figura cae a NULL por la FK.
-- Orden de candados igual que antes: todos los partidos a tocar, en orden de id,
-- ahora también los de los resultados que cargó.
CREATE OR REPLACE FUNCTION rival_md_release_player(p_player uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_md   uuid;
  v_fijo uuid;
BEGIN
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

  DELETE FROM rival_player_cards WHERE player_id = p_player;
  DELETE FROM rival_link_attempts WHERE player_id = p_player;
END;
$$;

-- ─── Grants de funciones ────────────────────────────────────────────────────
-- Mismo patrón que la 130, la 131 y la 133. `rival_md_release_player` conserva
-- su grant al worker (CREATE OR REPLACE no toca los permisos), pero se repite.
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_md_save_result(text, integer, integer, boolean, uuid[], uuid[], uuid[], uuid[], integer[], integer, integer, uuid)',
    'rival_md_result(text)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;

  EXECUTE 'REVOKE EXECUTE ON FUNCTION rival_md_release_player(uuid) FROM PUBLIC';
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION rival_md_release_player(uuid) FROM %I', r);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION rival_md_release_player(uuid) TO turnogol_worker';
  END IF;
END $$;
