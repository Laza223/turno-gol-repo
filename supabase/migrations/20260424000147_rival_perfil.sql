-- 147: RIVAL — el Perfil nuevo: marcos por partidos jugados, álbum de logros y
-- cara dibujada. docs/producto/rival.md.
--
-- Los marcos y los logros no se pierden (decisión del dueño, 2026-12-23): se guarda
-- cuál se ganó y cuándo. Los partidos se borran a los 12 meses, así que también se
-- guarda cuántos sumaba quien los jugó (`past_played`): sin eso el avance hacia el
-- marco siguiente iría para atrás.
--
-- Aditiva sobre la 130 a la 146. Tabla nueva `rival_card_awards` y tres columnas en
-- `rival_player_cards` (`face`, `pinned`, `past_played`). Redefine con la misma firma
-- y los mismos permisos `rival_card_counted` (144): ahora filtra los últimos 12 meses
-- de `rival_card_history`, que tiene la regla de qué partido cuenta.
--
-- Mismo régimen que la 130 a la 146: RLS + FORCE sin policies, cero permisos para
-- `turnogol_app`; funciones SECURITY DEFINER con `SET search_path`. Nunca se escribe
-- ni se lockea `bookings` ni `players`, y no hay triggers. Sin texto libre.
--
-- Lo ve solo su dueño: ninguna función que la app pueda ejecutar recibe de quién.
-- Los logros cuelgan de la carta con ON DELETE CASCADE: la baja de cuenta borra la
-- carta y se van con ella.
--
-- Rollback manual: volver a crear `rival_card_counted` de la 144; DROP de las
-- funciones nuevas; DROP TABLE rival_card_awards. Las columnas pueden quedar.

ALTER TABLE rival_player_cards
  ADD COLUMN face        text,
  ADD COLUMN pinned      text[]  NOT NULL DEFAULT '{}',
  ADD COLUMN past_played integer NOT NULL DEFAULT 0;
ALTER TABLE rival_player_cards
  ADD CONSTRAINT rival_player_cards_face_check CHECK (face IS NULL OR face IN (
    'ten', 'headband', 'keeper', 'curls', 'veteran', 'beard',
    'ponytail', 'bald', 'bun', 'cap', 'glasses', 'blonde')),
  ADD CONSTRAINT rival_player_cards_pinned_check CHECK (cardinality(pinned) <= 3),
  ADD CONSTRAINT rival_player_cards_past_played_check CHECK (past_played >= 0);

CREATE TABLE rival_card_awards (
  player_id uuid        NOT NULL REFERENCES rival_player_cards(player_id) ON DELETE CASCADE,
  kind      text        NOT NULL,
  earned_at timestamptz NOT NULL DEFAULT now(),
  -- Cuándo vio el festejo. Solo importa en los marcos.
  seen_at   timestamptz,
  PRIMARY KEY (player_id, kind),
  CONSTRAINT rival_card_awards_kind_check CHECK (kind IN (
    'frame_debut', 'frame_starter', 'frame_leader', 'frame_idol', 'frame_legend',
    'debut', 'figura', 'hat_trick', 'month', 'last_slot', 'scorer',
    'captain', 'away', 'three_wins', 'clean_sheet', 'colors', 'official'))
);
COMMENT ON TABLE rival_card_awards IS
  'Marcos y logros ganados en Tu Carta de RIVAL. No se pierden. Sin policies ni permisos para la app: solo por rival_card_*.';

ALTER TABLE rival_card_awards ENABLE ROW LEVEL SECURITY;
ALTER TABLE rival_card_awards FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  r text;
BEGIN
  REVOKE ALL ON rival_card_awards FROM PUBLIC;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON rival_card_awards FROM %I', r);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    GRANT SELECT, DELETE ON rival_card_awards TO turnogol_worker;
  END IF;
END $$;

-- ─── Todos sus partidos (sin EXECUTE para nadie) ────────────────────────────
-- La regla de la 144, sin el corte de 12 meses y con lo que piden los logros:
--   decided     = hay marcador y se sabe de qué lado jugó: ganó o no ganó.
--   clean_sheet = fue de arquero y a su lado no le hicieron goles.
CREATE FUNCTION rival_card_history(p_player uuid)
RETURNS TABLE (
  matchday_id uuid,
  starts_at   timestamptz,
  week        date,
  counts      boolean,
  waiting     boolean,
  decided     boolean,
  won         boolean,
  figura      boolean,
  goals       integer,
  clean_sheet boolean,
  tenant_id   uuid,
  organized   boolean,
  club_id     uuid
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT g.id, g.starts_at, date_trunc('week', g.day::timestamp)::date, g.counts,
         NOT g.counts AND now() < g.starts_at + interval '48 hours',
         g.counts AND g.mine IS NOT NULL,
         g.counts AND COALESCE(g.mine > g.theirs, false),
         g.counts AND g.figura,
         CASE WHEN g.counts THEN g.goals ELSE 0 END,
         g.counts AND g.role = 'goalkeeper' AND COALESCE(g.theirs = 0, false),
         g.tenant_id, g.organized, g.club_id
  FROM (
    SELECT m.id, b.date AS day, s.starts_at, e.role, e.goals::int AS goals, m.tenant_id,
           m.creator_player_id = p_player AS organized, e.club_id,
           CASE WHEN m.kind = 'club' THEN cr.matchday_id IS NOT NULL
                ELSE r.matchday_id IS NOT NULL OR now() >= s.starts_at + interval '48 hours'
           END AS counts,
           -- Los goles de su lado y los del otro. NULL = no hay marcador o no se sabe el lado.
           CASE WHEN m.kind = 'club' THEN
                  CASE e.club_id WHEN x.home_club_id THEN cr.home_score
                                 WHEN x.away_club_id THEN cr.away_score END
                WHEN r.split THEN
                  CASE e.team WHEN 'white' THEN r.white_score WHEN 'bib' THEN r.bib_score END
           END AS mine,
           CASE WHEN m.kind = 'club' THEN
                  CASE e.club_id WHEN x.home_club_id THEN cr.away_score
                                 WHEN x.away_club_id THEN cr.home_score END
                WHEN r.split THEN
                  CASE e.team WHEN 'white' THEN r.bib_score WHEN 'bib' THEN r.white_score END
           END AS theirs,
           COALESCE(e.id = COALESCE(cr.figura_entry_id, r.figura_entry_id), false) AS figura
    FROM rival_matchday_entries e
    JOIN rival_matchdays m ON m.id = e.matchday_id AND m.status = 'open'
    CROSS JOIN LATERAL rival_md_booking_state(m.id) s
    JOIN bookings b ON b.id = m.booking_id
    LEFT JOIN rival_matchday_results r ON r.matchday_id = m.id
    LEFT JOIN rival_club_matches x ON x.matchday_id = m.id
    LEFT JOIN rival_club_results cr ON cr.matchday_id = m.id AND cr.status = 'confirmed'
    WHERE e.player_id = p_player AND e.status = 'starter' AND s.booking_state = 'verified'
      AND s.starts_at <= now()
  ) g
$$;

-- Los de los últimos 12 meses (redefine la 144): misma forma, una sola regla.
CREATE OR REPLACE FUNCTION rival_card_counted(p_player uuid)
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
  SELECT h.matchday_id, h.week, h.counts, h.waiting, h.won, h.figura
  FROM rival_card_history(p_player) h
  WHERE h.starts_at > now() - interval '12 months'
$$;

-- ─── El avance (sin EXECUTE para nadie) ─────────────────────────────────────
-- Una fila. `played` suma los partidos que ya se borraron; el resto sale de los que
-- quedan. En las rachas de ganados, un partido sin marcador ni suma ni corta.
CREATE FUNCTION rival_card_progress(p_player uuid)
RETURNS TABLE (
  played       integer,
  goals        integer,
  figuras      integer,
  best_goals   integer,
  best_weeks   integer,
  late         integer,
  organized    integer,
  venues       integer,
  win_run      integer,
  best_run     integer,
  clean_sheets integer,
  club_games   integer,
  club_wins    integer
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH g AS MATERIALIZED (
    SELECT * FROM rival_card_history(p_player) h WHERE h.counts
  ), weeks AS (
    SELECT w.week - (row_number() OVER (ORDER BY w.week))::int * 7 AS island
    FROM (SELECT DISTINCT g.week FROM g) w
  ), runs AS (
    SELECT g.won,
           count(*) FILTER (WHERE NOT g.won) OVER (ORDER BY g.starts_at, g.matchday_id) AS run
    FROM g WHERE g.decided
  )
  SELECT (SELECT count(*) FROM g)::int
           + COALESCE((SELECT pc.past_played FROM rival_player_cards pc
                       WHERE pc.player_id = p_player), 0),
         (SELECT COALESCE(sum(g.goals), 0) FROM g)::int,
         (SELECT count(*) FROM g WHERE g.figura)::int,
         (SELECT COALESCE(max(g.goals), 0) FROM g)::int,
         (SELECT COALESCE(max(i.n), 0)
          FROM (SELECT count(*) AS n FROM weeks GROUP BY island) i)::int,
         (SELECT count(*) FROM g
          WHERE extract(hour FROM g.starts_at AT TIME ZONE 'America/Argentina/Buenos_Aires') >= 23
             OR extract(hour FROM g.starts_at AT TIME ZONE 'America/Argentina/Buenos_Aires') < 5)::int,
         (SELECT count(*) FROM g WHERE g.organized)::int,
         (SELECT count(DISTINCT g.tenant_id) FROM g)::int,
         (SELECT count(*) FROM runs WHERE won AND run = (SELECT max(run) FROM runs))::int,
         (SELECT COALESCE(max(i.n), 0)
          FROM (SELECT count(*) AS n FROM runs WHERE won GROUP BY run) i)::int,
         (SELECT count(*) FROM g WHERE g.clean_sheet)::int,
         (SELECT COALESCE(max(i.n), 0)
          FROM (SELECT count(*) AS n FROM g WHERE g.club_id IS NOT NULL GROUP BY g.club_id) i)::int,
         (SELECT count(*) FROM g WHERE g.club_id IS NOT NULL AND g.won)::int
$$;

-- Anota lo que ya ganó y todavía no estaba. Solo a quien aceptó las reglas que dicen
-- que se guarda (la versión termina en fecha). Los números son los de
-- `card-awards.ts`: si cambia uno, cambia el otro.
CREATE FUNCTION rival_card_award(p_player uuid)
RETURNS void
LANGUAGE sql
VOLATILE
SET search_path = public, pg_temp
AS $$
  INSERT INTO rival_card_awards (player_id, kind)
  SELECT pc.player_id, x.kind
  FROM rival_player_cards pc
  CROSS JOIN LATERAL rival_card_progress(pc.player_id) g
  CROSS JOIN LATERAL (VALUES
    ('frame_debut',   g.played >= 1),
    ('frame_starter', g.played >= 10),
    ('frame_leader',  g.played >= 25),
    ('frame_idol',    g.played >= 50),
    ('frame_legend',  g.played >= 100),
    ('debut',         g.played >= 1),
    ('figura',        g.figuras >= 1),
    ('hat_trick',     g.best_goals >= 3),
    ('month',         g.best_weeks >= 4),
    ('last_slot',     g.late >= 1),
    ('scorer',        g.goals >= 10),
    ('captain',       g.organized >= 10),
    ('away',          g.venues >= 3),
    ('three_wins',    g.best_run >= 3),
    ('clean_sheet',   g.clean_sheets >= 1),
    ('colors',        g.club_games >= 5),
    ('official',      g.club_wins >= 1)
  ) AS x(kind, won)
  WHERE pc.player_id = p_player
    AND substring(pc.terms_version FROM '\d{4}-\d{2}-\d{2}$') >= '2026-12-25'
    AND x.won
  ON CONFLICT (player_id, kind) DO NOTHING
$$;

-- ─── Lo que usa la app ──────────────────────────────────────────────────────
-- Al abrir el Perfil: anota lo nuevo de quien pregunta. Sin carta, no hace nada.
CREATE FUNCTION rival_card_sync()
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
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_card_award(v_actor);
END;
$$;

-- Su cara, sus logros y cuánto le falta. `goals` es de los últimos 12 meses, como los
-- otros números de la Carta; `goals_total`, el avance del logro. Sin sesión o sin
-- carta, ninguna fila.
CREATE FUNCTION rival_card_album()
RETURNS TABLE (
  face        text,
  pinned      text[],
  awards      text[],
  unseen      text[],
  goals       integer,
  played      integer,
  goals_total integer,
  organized   integer,
  venues      integer,
  win_run     integer,
  club_games  integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT pc.face, pc.pinned,
         COALESCE((SELECT array_agg(a.kind ORDER BY a.earned_at DESC, a.kind)
                   FROM rival_card_awards a WHERE a.player_id = pc.player_id), '{}'),
         COALESCE((SELECT array_agg(a.kind)
                   FROM rival_card_awards a
                   WHERE a.player_id = pc.player_id AND a.seen_at IS NULL), '{}'),
         (SELECT COALESCE(sum(h.goals), 0) FROM rival_card_history(pc.player_id) h
          WHERE h.counts AND h.starts_at > now() - interval '12 months')::int,
         g.played, g.goals, g.organized, g.venues, g.win_run, g.club_games
  FROM rival_player_cards pc
  CROSS JOIN LATERAL rival_card_progress(pc.player_id) g
  WHERE pc.player_id = rival_actor()
$$;

-- Vio el festejo.
CREATE FUNCTION rival_card_seen()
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
  PERFORM rival_md_guard_removal(v_actor);
  UPDATE rival_card_awards SET seen_at = now() WHERE player_id = v_actor AND seen_at IS NULL;
END;
$$;

-- Los logros que lleva en la Carta: hasta 3, distintos, ganados, y nunca un marco.
CREATE FUNCTION rival_card_pin(p_kinds text[])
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
  IF p_kinds IS NULL OR cardinality(p_kinds) > 3 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  IF (SELECT count(*) FROM rival_card_awards a
      WHERE a.player_id = v_actor AND a.kind = ANY (p_kinds)
        AND a.kind NOT LIKE 'frame\_%') <> cardinality(p_kinds) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  UPDATE rival_player_cards SET pinned = p_kinds, updated_at = now() WHERE player_id = v_actor;
END;
$$;

-- La cara dibujada. NULL = la foto o la inicial.
CREATE FUNCTION rival_card_face(p_face text)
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
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  UPDATE rival_player_cards SET face = p_face, updated_at = now() WHERE player_id = v_actor;
EXCEPTION
  WHEN check_violation THEN
    RAISE EXCEPTION 'rival_invalid_input';
END;
$$;

-- ─── Antes de borrar partidos (solo el worker) ──────────────────────────────
-- La limpieza de los 12 meses y la baja de un complejo borran partidos. En la misma
-- transacción y antes del DELETE: anota los logros que falten y suma esos partidos a
-- `past_played`, así el marco siguiente no se aleja.
CREATE FUNCTION rival_card_bank(p_matchdays uuid[])
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_player uuid;
BEGIN
  FOR v_player IN
    SELECT DISTINCT e.player_id
    FROM rival_matchday_entries e
    JOIN rival_player_cards pc ON pc.player_id = e.player_id
    WHERE e.matchday_id = ANY (p_matchdays) AND e.status = 'starter'
      AND substring(pc.terms_version FROM '\d{4}-\d{2}-\d{2}$') >= '2026-12-25'
    ORDER BY e.player_id
  LOOP
    PERFORM rival_card_award(v_player);
    UPDATE rival_player_cards SET past_played = past_played + (
      SELECT count(*)::int FROM rival_card_history(v_player) h
      WHERE h.counts AND h.matchday_id = ANY (p_matchdays))
    WHERE player_id = v_player;
  END LOOP;
END;
$$;

-- ─── Grants de funciones ────────────────────────────────────────────────────
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_card_history(uuid)',
    'rival_card_progress(uuid)',
    'rival_card_award(uuid)',
    'rival_card_sync()',
    'rival_card_album()',
    'rival_card_seen()',
    'rival_card_pin(text[])',
    'rival_card_face(text)',
    'rival_card_bank(uuid[])'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_card_sync()',
    'rival_card_album()',
    'rival_card_seen()',
    'rival_card_pin(text[])',
    'rival_card_face(text)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    GRANT EXECUTE ON FUNCTION rival_card_bank(uuid[]) TO turnogol_worker;
  END IF;
END $$;
