-- 140: RIVAL Fase 1, Sprint 3, entrega 5 — partido de club y resultado oficial,
-- más dos arreglos de Mis Fijos (decisiones del dueño del 2026-12-15 y
-- 2026-12-19): docs/producto/rival.md.
--
-- Aditiva sobre la 130 a la 139: dos tablas nuevas (`rival_club_matches`,
-- `rival_club_results`), una columna (`rival_matchday_entries.club_id`), el
-- CHECK de `kind` ampliado, dos triggers sobre tablas de RIVAL, funciones
-- nuevas y otras redefinidas con la misma firma y los mismos permisos.
--
-- Mismo régimen que la 130 y la 139: sin permisos para `turnogol_app`; todo pasa
-- por funciones SECURITY DEFINER con `SET search_path`. Nunca se escribe ni se
-- lockea `bookings` ni `players`, y no hay triggers sobre `bookings`.
--
-- Orden de candados: baja de cuenta → nombre de club → clubes (por id) →
-- Fijos (por id) → partidos (por id).
--
-- Quién maneja un partido:
--   * suelto y de Fijo: `rival_md_can_manage` (quien lo armó, mientras siga en el
--     grupo si es de un Fijo, o un admin activo del Fijo);
--   * de club: nunca por esa función (la usa `rival_md_team_inputs`, que lee la
--     división oculta). Lo decide `rival_club_match_role` (capitán o
--     subcapitán vigente de cada club).
--
-- Rollback manual (nada lo usa fuera de RIVAL Fase 1): volver a crear las
-- funciones redefinidas con su versión anterior (rival_md_public 136,
-- rival_md_cancel/_remove_guest/_revert_claim/_roster 130,
-- rival_md_link_grid/_unlink/_link_info 131, rival_md_can_manage 133,
-- rival_md_ack_change/rival_home 137, rival_fijo_remove_member 136,
-- rival_club_leave/_remove/rival_md_release_player 139); borrar los partidos
-- kind='club'; DROP de las funciones rival_club_match_*, rival_club_result_*,
-- rival_club_home, rival_club_history, rival_fijo_remove, rival_md_can_run y
-- los triggers; DROP TABLE rival_club_results, rival_club_matches; DROP COLUMN
-- rival_matchday_entries.club_id; volver el CHECK de kind a ('casual','fijo').

-- ─── Esquema ────────────────────────────────────────────────────────────────

ALTER TABLE rival_matchdays DROP CONSTRAINT rival_matchdays_kind_check;
ALTER TABLE rival_matchdays ADD CONSTRAINT rival_matchdays_kind_check
  CHECK (kind IN ('casual', 'fijo', 'club'));

-- Por qué club juega cada lugar. NULL en los partidos sueltos y de Fijo.
ALTER TABLE rival_matchday_entries ADD COLUMN club_id uuid;

-- Los dos clubes de un partido. `away_club_id` NULL = falta rival. El que armó
-- es el local. `rival_token` es el link para el otro capitán (no es el del
-- partido). Sin CASCADE desde el club: un club con partidos no se borra.
CREATE TABLE rival_club_matches (
  matchday_id  uuid        PRIMARY KEY REFERENCES rival_matchdays(id) ON DELETE CASCADE,
  home_club_id uuid        NOT NULL REFERENCES rival_clubs(id),
  away_club_id uuid        REFERENCES rival_clubs(id),
  rival_token  text        NOT NULL,
  accepted_at  timestamptz,
  CONSTRAINT rival_club_matches_token_check CHECK (rival_token ~ '^[A-Z2-9]{32}$'),
  CONSTRAINT rival_club_matches_sides_check CHECK (away_club_id IS DISTINCT FROM home_club_id),
  CONSTRAINT rival_club_matches_accepted_check CHECK ((away_club_id IS NULL) = (accepted_at IS NULL))
);
CREATE INDEX idx_rival_club_matches_home ON rival_club_matches (home_club_id);
CREATE INDEX idx_rival_club_matches_away ON rival_club_matches (away_club_id)
  WHERE away_club_id IS NOT NULL;

-- El resultado. Lo propone un CLUB, no una persona: no se guarda quién tocó.
-- Sin Figura de nadie más que la que eligió quien propuso.
CREATE TABLE rival_club_results (
  matchday_id      uuid        PRIMARY KEY REFERENCES rival_club_matches(matchday_id) ON DELETE CASCADE,
  home_score       smallint    NOT NULL,
  away_score       smallint    NOT NULL,
  proposed_by_club uuid        NOT NULL,
  round            smallint    NOT NULL DEFAULT 1,
  status           text        NOT NULL DEFAULT 'pending',
  confirmed_at     timestamptz,
  figura_entry_id  uuid        REFERENCES rival_matchday_entries(id) ON DELETE SET NULL,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rival_club_results_score_check
    CHECK (home_score BETWEEN 0 AND 99 AND away_score BETWEEN 0 AND 99),
  CONSTRAINT rival_club_results_round_check CHECK (round BETWEEN 1 AND 3),
  CONSTRAINT rival_club_results_status_check
    CHECK (status IN ('pending', 'confirmed', 'no_agreement')),
  CONSTRAINT rival_club_results_confirmed_check
    CHECK ((status = 'confirmed') = (confirmed_at IS NOT NULL))
);
CREATE INDEX idx_rival_club_results_figura ON rival_club_results (figura_entry_id)
  WHERE figura_entry_id IS NOT NULL;

COMMENT ON TABLE rival_club_matches IS
  'Partido entre dos clubes de RIVAL. Sin policies ni permisos para la app: solo por las funciones rival_club_match_*.';
COMMENT ON TABLE rival_club_results IS
  'Resultado de un partido de club: oficial solo cuando lo confirma el otro club. Sin policies ni permisos para la app.';

ALTER TABLE rival_club_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE rival_club_matches FORCE ROW LEVEL SECURITY;
ALTER TABLE rival_club_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE rival_club_results FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rival_club_matches', 'rival_club_results'] LOOP
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app', 'turnogol_worker'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
    -- El worker exporta y purga (las cascadas corren como dueño de la tabla).
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
      EXECUTE format('GRANT SELECT, DELETE ON %I TO turnogol_worker', t);
    END IF;
  END LOOP;
END $$;

-- ─── Lo que un partido de club no admite ────────────────────────────────────
-- Con estos dos triggers, `rival_md_join`, `_add_guest`, `_save_teams` y
-- `_save_result` fallan solas en un partido de club, sin redefinirlas: un lugar
-- sin club, un invitado, un equipo o un resultado de "Armar equipos".
CREATE FUNCTION rival_md_club_entry_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_kind text;
  c      rival_club_matches;
BEGIN
  SELECT m.kind INTO v_kind FROM rival_matchdays m WHERE m.id = NEW.matchday_id;
  IF v_kind IS DISTINCT FROM 'club' THEN
    IF NEW.club_id IS NOT NULL THEN
      RAISE EXCEPTION 'rival_club_only';
    END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO c FROM rival_club_matches x WHERE x.matchday_id = NEW.matchday_id;
  IF NEW.club_id IS NULL OR NEW.origin <> 'self' OR NEW.status <> 'starter' OR NEW.team IS NOT NULL
     OR (NEW.club_id IS DISTINCT FROM c.home_club_id AND NEW.club_id IS DISTINCT FROM c.away_club_id)
  THEN
    RAISE EXCEPTION 'rival_club_only';
  END IF;
  RETURN NEW;
END;
$$;

-- Nombre después de `trg_rival_md_entries_team` (orden alfabético): ve el equipo
-- que ese trigger haya puesto.
CREATE TRIGGER trg_rival_md_entries_zz_club
  BEFORE INSERT OR UPDATE ON rival_matchday_entries
  FOR EACH ROW
  EXECUTE FUNCTION rival_md_club_entry_guard();

CREATE FUNCTION rival_md_club_result_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM rival_matchdays m WHERE m.id = NEW.matchday_id AND m.kind = 'club') THEN
    RAISE EXCEPTION 'rival_club_only';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rival_md_results_no_club
  BEFORE INSERT ON rival_matchday_results
  FOR EACH ROW
  EXECUTE FUNCTION rival_md_club_result_guard();

-- ─── Quién maneja (helpers sin EXECUTE para nadie) ──────────────────────────
-- Redefine la 133. Dos cambios: en un partido de club devuelve siempre false, y
-- quien armó una fecha de un Fijo la maneja solo mientras es miembro activo.
CREATE OR REPLACE FUNCTION rival_md_can_manage(p_matchday uuid, p_actor uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT p_actor IS NOT NULL AND EXISTS (
    SELECT 1 FROM rival_matchdays m
    WHERE m.id = p_matchday AND m.kind <> 'club'
      AND ((m.creator_player_id = p_actor
            AND (m.fijo_id IS NULL
              OR EXISTS (SELECT 1 FROM rival_fijo_members fm
                         WHERE fm.fijo_id = m.fijo_id AND fm.player_id = p_actor
                           AND fm.left_at IS NULL)))
        OR EXISTS (SELECT 1 FROM rival_fijo_members fm
                   WHERE fm.fijo_id = m.fijo_id AND fm.player_id = p_actor
                     AND fm.role = 'admin' AND fm.left_at IS NULL))
  )
$$;

-- 'home' / 'away' si la persona es hoy capitán o subcapitán de ese lado.
CREATE FUNCTION rival_club_match_role(p_matchday uuid, p_actor uuid)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN cm.club_id = x.home_club_id THEN 'home' ELSE 'away' END
  FROM rival_club_matches x
  JOIN rival_club_members cm
    ON cm.club_id IN (x.home_club_id, x.away_club_id)
      AND cm.player_id = p_actor AND cm.left_at IS NULL AND cm.role IN ('captain', 'vice')
  JOIN rival_clubs c ON c.id = cm.club_id AND c.archived_at IS NULL
  WHERE x.matchday_id = p_matchday
$$;

-- Cancelar, vincular, desvincular y "Ya avisé": quien maneja, y en un partido de
-- club solo el local.
CREATE FUNCTION rival_md_can_run(p_matchday uuid, p_actor uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM rival_matchdays m WHERE m.id = p_matchday AND m.kind = 'club')
      THEN rival_club_match_role(p_matchday, p_actor) IS NOT DISTINCT FROM 'home'
    ELSE rival_md_can_manage(p_matchday, p_actor)
  END
$$;

-- Un club puede jugar contra otro: oficial y con 5 o más fichados hoy.
CREATE FUNCTION rival_club_can_play(p_club uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT rival_club_state(p_club) IS NOT DISTINCT FROM 'official'
    AND (SELECT count(*) FROM rival_club_members WHERE club_id = p_club AND left_at IS NULL) >= 5
$$;

-- Cuentas anotadas por un club en un partido.
CREATE FUNCTION rival_club_match_signed(p_matchday uuid, p_club uuid)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT count(*)::int FROM rival_matchday_entries
  WHERE matchday_id = p_matchday AND club_id = p_club AND player_id IS NOT NULL
$$;

-- Mínimo de cuentas por club para que el resultado sea oficial.
CREATE FUNCTION rival_club_match_min(p_format integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$ SELECT ceil(p_format * 0.6)::int $$;


-- ─── Armar un partido de club ───────────────────────────────────────────────
-- Capitán o subcapitán de un club oficial con 5 o más (que esté en la lista lo
-- chequea la app, como en `rival_md_create`). Con reserva propia, hora y formato
-- salen de ella. Sin banco: el cupo por club es formato + 2.
CREATE FUNCTION rival_club_match_create(
  p_tenant_id    uuid,
  p_booking_id   uuid,
  p_starts_at    timestamptz,
  p_format       integer,
  p_creator_role text
)
RETURNS TABLE (invite_code text, created boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor   uuid := rival_actor();
  v_club    uuid;
  v_role    text;
  v_starts  timestamptz := p_starts_at;
  v_format  integer := p_format;
  v_booking record;
  v_id      uuid;
  v_code    text;
  v_home    uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_creator_role IS NULL OR p_creator_role NOT IN ('field', 'goalkeeper', 'none') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  IF NOT EXISTS (SELECT 1 FROM tenants t WHERE t.id = p_tenant_id) THEN
    RAISE EXCEPTION 'rival_tenant_unavailable';
  END IF;
  IF rival_is_banned(v_actor, p_tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;

  SELECT club_id INTO v_club FROM rival_club_members WHERE player_id = v_actor AND left_at IS NULL;
  PERFORM 1 FROM rival_clubs WHERE id = v_club FOR NO KEY UPDATE;
  -- Releído con el club tomado.
  SELECT role INTO v_role FROM rival_club_members
    WHERE club_id = v_club AND player_id = v_actor AND left_at IS NULL;
  IF v_role IS NULL OR v_role NOT IN ('captain', 'vice') OR NOT rival_club_can_play(v_club) THEN
    RAISE EXCEPTION 'rival_club_match_ineligible';
  END IF;

  IF p_booking_id IS NOT NULL THEN
    SELECT b.player_id, b.tenant_id, b.status::text AS status, b.starts_at, c.format
      INTO v_booking
      FROM bookings b JOIN courts c ON c.id = b.court_id
      WHERE b.id = p_booking_id;
    IF NOT FOUND
       OR v_booking.player_id IS DISTINCT FROM v_actor
       OR v_booking.tenant_id IS DISTINCT FROM p_tenant_id
       OR v_booking.status <> 'confirmed' THEN
      RAISE EXCEPTION 'rival_booking_mismatch';
    END IF;
    v_starts := v_booking.starts_at;
    v_format := v_booking.format;
    IF EXISTS (
      SELECT 1 FROM rival_matches rm WHERE rm.booking_id = p_booking_id AND rm.status = 'open'
    ) THEN
      RAISE EXCEPTION 'rival_booking_has_match';
    END IF;
  END IF;

  IF v_starts IS NULL OR v_format IS NULL OR v_format NOT BETWEEN 4 AND 11 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF v_starts <= now() THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  IF v_starts > now() + interval '60 days' THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('rival_md_org:' || v_actor::text, 0));

  -- Doble toque o la misma reserva: el partido que ya está.
  SELECT m.invite_code, x.home_club_id INTO v_code, v_home
    FROM rival_matchdays m
    LEFT JOIN rival_club_matches x ON x.matchday_id = m.id
    WHERE m.status = 'open'
      AND ((p_booking_id IS NOT NULL AND m.booking_id = p_booking_id)
        OR (p_booking_id IS NULL AND x.home_club_id = v_club AND m.tenant_id = p_tenant_id
            AND m.starts_at = v_starts));
  IF FOUND THEN
    IF v_home IS DISTINCT FROM v_club THEN
      RAISE EXCEPTION 'rival_booking_has_match';
    END IF;
    RETURN QUERY SELECT v_code, false;
    RETURN;
  END IF;

  IF (SELECT count(*) FROM rival_matchdays m
        WHERE m.creator_player_id = v_actor AND m.status = 'open' AND m.starts_at > now()) >= 3 THEN
    RAISE EXCEPTION 'rival_limit_active';
  END IF;

  INSERT INTO rival_matchdays (
    invite_code, tenant_id, creator_player_id, kind, booking_id, booking_linked,
    starts_at, format, max_starters
  ) VALUES (
    rival_md_generate_code(), p_tenant_id, v_actor, 'club', p_booking_id,
    p_booking_id IS NOT NULL, v_starts, v_format, v_format * 2 + 4
  )
  ON CONFLICT DO NOTHING
  RETURNING id, rival_matchdays.invite_code INTO v_id, v_code;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'rival_conflict';
  END IF;
  INSERT INTO rival_club_matches (matchday_id, home_club_id, rival_token)
  VALUES (v_id, v_club, rival_club_new_token());

  IF p_creator_role <> 'none' THEN
    UPDATE rival_matchdays SET entry_seq = 1 WHERE id = v_id;
    INSERT INTO rival_matchday_entries (matchday_id, origin, player_id, club_id, role, status, queue_seq)
    VALUES (v_id, 'self', v_actor, v_club, p_creator_role, 'starter', 1);
    PERFORM rival_md_recount(v_id);
  END IF;

  RETURN QUERY SELECT v_code, true;
END;
$$;

-- Qué ve quien abre el link para el otro capitán. Ninguna persona.
--   ok | own (es su club) | taken | closed | no_club | not_captain | not_ready
CREATE FUNCTION rival_club_match_offer(p_code text, p_token text)
RETURNS TABLE (status text, my_club_name text)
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
  s       record;
  me      record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE invite_code = p_code AND kind = 'club';
  SELECT * INTO x FROM rival_club_matches WHERE matchday_id = m.id AND rival_token = p_token;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT cm.club_id, cm.role, c.name INTO me
    FROM rival_club_members cm JOIN rival_clubs c ON c.id = cm.club_id
    WHERE cm.player_id = v_actor AND cm.left_at IS NULL AND c.archived_at IS NULL;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  RETURN QUERY SELECT
    CASE
      WHEN me.club_id = x.home_club_id THEN 'own'
      WHEN me.club_id = x.away_club_id THEN 'own'
      WHEN x.away_club_id IS NOT NULL THEN 'taken'
      WHEN m.status <> 'open' OR s.booking_state = 'lost' OR s.starts_at <= now()
           OR rival_club_state(x.home_club_id) <> 'official' THEN 'closed'
      WHEN me.club_id IS NULL THEN 'no_club'
      WHEN me.role NOT IN ('captain', 'vice') THEN 'not_captain'
      WHEN NOT rival_club_can_play(me.club_id) THEN 'not_ready'
      ELSE 'ok'
    END,
    me.name;
END;
$$;

-- Aceptar el partido: capitán o subcapitán de otro club oficial con 5 o más,
-- con cualquier cuenta. Los dos clubes tomados en orden de id, después el partido.
CREATE FUNCTION rival_club_match_accept(p_code text, p_token text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_club  uuid;
  v_home  uuid;
  v_role  text;
  m       rival_matchdays;
  x       rival_club_matches;
  s       record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  SELECT c.home_club_id INTO v_home FROM rival_club_matches c
    JOIN rival_matchdays md ON md.id = c.matchday_id
    WHERE md.invite_code = p_code AND c.rival_token = p_token;
  IF v_home IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  SELECT club_id INTO v_club FROM rival_club_members WHERE player_id = v_actor AND left_at IS NULL;
  PERFORM 1 FROM rival_clubs WHERE id IN (v_home, v_club) ORDER BY id FOR NO KEY UPDATE;
  m := rival_md_lock(p_code);
  SELECT * INTO x FROM rival_club_matches WHERE matchday_id = m.id;

  SELECT role INTO v_role FROM rival_club_members
    WHERE club_id = v_club AND player_id = v_actor AND left_at IS NULL;
  IF v_role IS NULL OR v_role NOT IN ('captain', 'vice') OR v_club = x.home_club_id
     OR NOT rival_club_can_play(v_club) THEN
    RAISE EXCEPTION 'rival_club_match_ineligible';
  END IF;
  -- Ya lo aceptó mi club: doble toque.
  IF x.away_club_id = v_club THEN
    RETURN;
  END IF;
  IF x.away_club_id IS NOT NULL THEN
    RAISE EXCEPTION 'rival_club_match_taken';
  END IF;
  IF m.status <> 'open' OR rival_club_state(x.home_club_id) <> 'official' THEN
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
  UPDATE rival_club_matches SET away_club_id = v_club, accepted_at = now()
    WHERE matchday_id = m.id;
END;
$$;

-- "Voy" en un partido de club: por mi club, siempre titular, con tope por club.
-- Mi club tomado, confirmo que sigo en él, y recién después el partido.
CREATE FUNCTION rival_club_match_join(p_code text, p_role text)
RETURNS TABLE (entry_id uuid, joined boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  v_club  uuid;
  v_id    uuid;
  m       rival_matchdays;
  x       rival_club_matches;
  s       record;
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
  SELECT club_id INTO v_club FROM rival_club_members WHERE player_id = v_actor AND left_at IS NULL;
  PERFORM 1 FROM rival_clubs WHERE id = v_club FOR NO KEY UPDATE;
  m := rival_md_lock(p_code);
  SELECT * INTO x FROM rival_club_matches WHERE matchday_id = m.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;

  SELECT e.id INTO v_id FROM rival_matchday_entries e
    WHERE e.matchday_id = m.id AND e.player_id = v_actor;
  IF FOUND THEN
    RETURN QUERY SELECT v_id, false;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM rival_club_members
                 WHERE club_id = v_club AND player_id = v_actor AND left_at IS NULL)
     OR (v_club IS DISTINCT FROM x.home_club_id AND v_club IS DISTINCT FROM x.away_club_id) THEN
    RAISE EXCEPTION 'rival_club_match_ineligible';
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
  IF rival_is_banned(v_actor, m.tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  IF rival_club_match_signed(m.id, v_club) >= m.max_starters / 2 THEN
    RAISE EXCEPTION 'rival_club_match_full';
  END IF;
  IF p_role = 'goalkeeper' AND EXISTS (
    SELECT 1 FROM rival_matchday_entries e
    WHERE e.matchday_id = m.id AND e.club_id = v_club AND e.role = 'goalkeeper'
  ) THEN
    RAISE EXCEPTION 'rival_gk_full';
  END IF;

  UPDATE rival_matchdays SET entry_seq = entry_seq + 1 WHERE id = m.id
    RETURNING entry_seq INTO m.entry_seq;
  INSERT INTO rival_matchday_entries (matchday_id, origin, player_id, club_id, role, status, queue_seq)
  VALUES (m.id, 'self', v_actor, v_club, p_role, 'starter', m.entry_seq)
  RETURNING id INTO v_id;
  PERFORM rival_md_recount(m.id);
  RETURN QUERY SELECT v_id, true;
END;
$$;

-- ─── Lecturas del partido de club ───────────────────────────────────────────
-- Con sesión (cualquier cuenta con el link): los dos clubes, cuántos van, qué
-- puedo hacer y el resultado. Sin sesión, ninguna fila.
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

CREATE FUNCTION rival_club_match_view(p_code text)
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
CREATE FUNCTION rival_club_match_roster(p_code text)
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

-- ─── Resultado oficial ──────────────────────────────────────────────────────
-- Toma los dos clubes (por id) y el partido, y revalida todo. Devuelve el lado
-- de quien escribe. Sin EXECUTE para nadie.
CREATE FUNCTION rival_club_result_lock(p_code text)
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
  IF now() < s.starts_at THEN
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

-- Los goles de UN club (el de quien escribe): arrays paralelos entrada/cantidad.
CREATE FUNCTION rival_club_set_goals(
  p_matchday     uuid,
  p_club         uuid,
  p_score        integer,
  p_goal_entries uuid[],
  p_goal_counts  integer[]
)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_goal_entries IS NULL OR p_goal_counts IS NULL
     OR cardinality(p_goal_entries) <> cardinality(p_goal_counts)
     OR array_position(p_goal_entries, NULL) IS NOT NULL
     OR array_position(p_goal_counts, NULL) IS NOT NULL
     OR EXISTS (SELECT 1 FROM unnest(p_goal_counts) c WHERE c NOT BETWEEN 1 AND 99)
     OR (SELECT count(DISTINCT g) FROM unnest(p_goal_entries) g) <> cardinality(p_goal_entries)
     OR EXISTS (SELECT 1 FROM unnest(p_goal_entries) g
                WHERE g NOT IN (SELECT e.id FROM rival_matchday_entries e
                                WHERE e.matchday_id = p_matchday AND e.club_id = p_club))
  THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF (SELECT COALESCE(sum(c), 0) FROM unnest(p_goal_counts) c) > p_score THEN
    RAISE EXCEPTION 'rival_goals_over';
  END IF;
  UPDATE rival_matchday_entries e SET goals = COALESCE((
      SELECT c FROM unnest(p_goal_entries, p_goal_counts) AS t(g, c) WHERE g = e.id
    ), 0)
    WHERE e.matchday_id = p_matchday AND e.club_id = p_club;
END;
$$;

-- Cargar (ronda 1) o corregir lo que cargó el otro club (ronda 2 y 3). Una
-- corrección más allá de la segunda queda "Sin acuerdo", sin resultado; desde
-- ahí cualquiera de los dos vuelve a empezar, dentro de los 7 días.
CREATE FUNCTION rival_club_result_propose(
  p_code         text,
  p_home         integer,
  p_away         integer,
  p_goal_entries uuid[],
  p_goal_counts  integer[],
  p_figura       uuid
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  k       record;
  x       rival_club_matches;
  r       rival_club_results;
  v_round integer := 1;
  v_other uuid;
  v_mine  integer;
BEGIN
  IF p_home IS NULL OR p_home NOT BETWEEN 0 AND 99 OR p_away IS NULL OR p_away NOT BETWEEN 0 AND 99 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  SELECT * INTO k FROM rival_club_result_lock(p_code);
  SELECT * INTO x FROM rival_club_matches WHERE matchday_id = k.matchday_id;
  SELECT * INTO r FROM rival_club_results WHERE matchday_id = k.matchday_id;
  IF FOUND THEN
    IF r.status = 'confirmed' THEN
      RAISE EXCEPTION 'rival_result_closed';
    END IF;
    IF r.status = 'pending' THEN
      IF r.proposed_by_club = k.club_id THEN
        RAISE EXCEPTION 'rival_club_result_waiting';
      END IF;
      IF r.home_score = p_home AND r.away_score = p_away THEN
        RAISE EXCEPTION 'rival_club_result_same';
      END IF;
      -- Carga (ronda 1), primera corrección (2) y la segunda corrección que tampoco coincide
      -- cierra sin acuerdo: no hay una ronda 3 pendiente.
      IF r.round >= 2 THEN
        UPDATE rival_club_results SET status = 'no_agreement', updated_at = now()
          WHERE matchday_id = k.matchday_id;
        RETURN 'no_agreement';
      END IF;
      v_round := r.round + 1;
    END IF;
  END IF;
  IF p_figura IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM rival_matchday_entries e
    WHERE e.matchday_id = k.matchday_id AND e.id = p_figura
  ) THEN
    RAISE EXCEPTION 'rival_figura_invalid';
  END IF;

  v_mine := CASE WHEN k.club_id = x.home_club_id THEN p_home ELSE p_away END;
  PERFORM rival_club_set_goals(k.matchday_id, k.club_id, v_mine, p_goal_entries, p_goal_counts);
  -- Si los goles del otro club ya no entran en el marcador nuevo, se borran.
  v_other := CASE WHEN k.club_id = x.home_club_id THEN x.away_club_id ELSE x.home_club_id END;
  IF (SELECT COALESCE(sum(e.goals), 0) FROM rival_matchday_entries e
        WHERE e.matchday_id = k.matchday_id AND e.club_id = v_other)
     > (CASE WHEN v_other = x.home_club_id THEN p_home ELSE p_away END) THEN
    UPDATE rival_matchday_entries SET goals = 0
      WHERE matchday_id = k.matchday_id AND club_id = v_other;
  END IF;

  INSERT INTO rival_club_results (
    matchday_id, home_score, away_score, proposed_by_club, round, figura_entry_id
  ) VALUES (k.matchday_id, p_home, p_away, k.club_id, v_round, p_figura)
  ON CONFLICT (matchday_id) DO UPDATE SET
    home_score = EXCLUDED.home_score,
    away_score = EXCLUDED.away_score,
    proposed_by_club = EXCLUDED.proposed_by_club,
    round = EXCLUDED.round,
    status = 'pending',
    figura_entry_id = EXCLUDED.figura_entry_id,
    updated_at = now();
  RETURN 'saved';
END;
$$;

-- Confirmar manda el marcador que se vio: si cambió, no confirma ('stale'). Solo
-- el OTRO club. Confirmado no se edita más. Quien confirma puede sumar los goles
-- de su club.
CREATE FUNCTION rival_club_result_confirm(
  p_code         text,
  p_home         integer,
  p_away         integer,
  p_goal_entries uuid[],
  p_goal_counts  integer[]
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  k record;
  x rival_club_matches;
  r rival_club_results;
BEGIN
  SELECT * INTO k FROM rival_club_result_lock(p_code);
  SELECT * INTO x FROM rival_club_matches WHERE matchday_id = k.matchday_id;
  SELECT * INTO r FROM rival_club_results WHERE matchday_id = k.matchday_id;
  IF NOT FOUND THEN
    RETURN 'stale';
  END IF;
  IF r.proposed_by_club = k.club_id THEN
    RAISE EXCEPTION 'rival_club_result_waiting';
  END IF;
  IF r.home_score IS DISTINCT FROM p_home OR r.away_score IS DISTINCT FROM p_away
     OR r.status = 'no_agreement' THEN
    RETURN 'stale';
  END IF;
  -- Ya estaba confirmado con este marcador (doble toque, o el otro dirigente).
  IF r.status = 'confirmed' THEN
    RETURN 'confirmed';
  END IF;
  PERFORM rival_club_set_goals(
    k.matchday_id, k.club_id,
    CASE WHEN k.club_id = x.home_club_id THEN p_home ELSE p_away END,
    p_goal_entries, p_goal_counts);
  UPDATE rival_club_results SET status = 'confirmed', confirmed_at = now(), updated_at = now()
    WHERE matchday_id = k.matchday_id;
  RETURN 'confirmed';
END;
$$;

-- El historial oficial de mi club (solo el plantel): confirmados, con el turno
-- todavía vigente, de los últimos 12 meses.
CREATE FUNCTION rival_club_history(p_club uuid)
RETURNS TABLE (
  invite_code   text,
  starts_at     timestamptz,
  rival_name    text,
  rival_initials text,
  rival_shield  text,
  rival_pattern text,
  rival_color_a text,
  rival_color_b text,
  my_score      integer,
  rival_score   integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF rival_actor() IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM rival_club_members
                 WHERE club_id = p_club AND player_id = rival_actor() AND left_at IS NULL) THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  RETURN QUERY
  SELECT m.invite_code, s.starts_at, c.name, c.initials, c.shield, c.pattern, c.color_a, c.color_b,
         (CASE WHEN x.home_club_id = p_club THEN r.home_score ELSE r.away_score END)::int,
         (CASE WHEN x.home_club_id = p_club THEN r.away_score ELSE r.home_score END)::int
  FROM rival_club_matches x
  JOIN rival_matchdays m ON m.id = x.matchday_id
  JOIN rival_club_results r ON r.matchday_id = m.id AND r.status = 'confirmed'
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  JOIN rival_clubs c
    ON c.id = CASE WHEN x.home_club_id = p_club THEN x.away_club_id ELSE x.home_club_id END
  WHERE p_club IN (x.home_club_id, x.away_club_id) AND s.booking_state = 'verified'
    AND s.starts_at > now() - interval '12 months'
  ORDER BY s.starts_at DESC, m.id
  LIMIT 60;
END;
$$;

-- Lo de club para Hoy: los partidos de mi club que vienen (`match`) y, para
-- capitán y subcapitán, lo que falta cargar (`load`) o confirmar (`confirm`).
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
  away_color_b  text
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
           CASE
             WHEN s.starts_at > now() THEN 'match'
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
         a.name, a.initials, a.shield, a.pattern, a.color_a, a.color_b
  FROM found f
  JOIN rival_clubs h ON h.id = f.home_club_id
  LEFT JOIN rival_clubs a ON a.id = f.away_club_id
  WHERE f.kind IS NOT NULL
  ORDER BY f.starts_at, f.id
  LIMIT 12;
END;
$$;

-- ─── Irse o ser sacado baja de los partidos que no empezaron ────────────────
-- Con el club ya tomado; toma los partidos en orden de id. Sin EXECUTE.
CREATE FUNCTION rival_club_unsign(p_club uuid, p_player uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_md uuid;
BEGIN
  FOR v_md IN
    SELECT m.id FROM rival_matchdays m
    WHERE m.kind = 'club'
      AND EXISTS (SELECT 1 FROM rival_matchday_entries e
                  WHERE e.matchday_id = m.id AND e.player_id = p_player AND e.club_id = p_club)
    ORDER BY m.id
    FOR UPDATE
  LOOP
    IF (SELECT s.starts_at FROM rival_md_booking_state(v_md) s) > now() THEN
      DELETE FROM rival_matchday_entries
        WHERE matchday_id = v_md AND player_id = p_player AND club_id = p_club;
      PERFORM rival_md_recount(v_md);
    END IF;
  END LOOP;
END;
$$;

-- ─── Mis Fijos: sacar a alguien ─────────────────────────────────────────────
-- El sacado además se baja de las fechas de ese Fijo que no empezaron, con sus
-- invitados sin reclamar, como "Me bajo". Devuelve a quienes subieron del banco
-- (para el mail de siempre). Los partidos se toman ANTES de tocar el grupo: un
-- "Voy" del mismo sacado toma el partido y después su fila de miembro.
CREATE FUNCTION rival_fijo_remove(p_fijo uuid, p_member uuid)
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
          OR (e.origin = 'guest' AND e.added_by_player_id = v_target AND e.player_id IS NULL));
    UPDATE rival_matchday_entries e SET added_by_player_id = NULL
      WHERE e.matchday_id = m.id AND e.added_by_player_id = v_target;
    RETURN QUERY SELECT m.id, q.entry_id, q.player_id FROM rival_md_settle(m.id) q;
    PERFORM rival_md_recount(m.id);
  END LOOP;
END;
$$;

-- La firma de la 136 queda para el código que todavía la llama durante el
-- deploy: hace exactamente lo mismo, sin devolver a quienes subieron.
CREATE OR REPLACE FUNCTION rival_fijo_remove_member(p_fijo uuid, p_member uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM * FROM rival_fijo_remove(p_fijo, p_member);
END;
$$;

-- ─── Irse y sacar del club (redefine la 139) ────────────────────────────────
CREATE OR REPLACE FUNCTION rival_club_leave(p_club uuid, p_successor uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_role  text;
BEGIN
  v_role := rival_club_lock(p_club, false);
  UPDATE rival_club_members cm
    SET left_at = now(), role = 'player',
        left_official = (SELECT c.activated_at IS NOT NULL FROM rival_clubs c WHERE c.id = p_club)
    WHERE cm.club_id = p_club AND cm.player_id = v_actor AND cm.left_at IS NULL;
  IF v_role = 'captain' AND p_successor IS NOT NULL THEN
    UPDATE rival_club_members SET role = 'captain'
      WHERE club_id = p_club AND id = p_successor AND left_at IS NULL;
  END IF;
  PERFORM rival_club_fix_roles(p_club);
  PERFORM rival_club_unsign(p_club, v_actor);
END;
$$;

CREATE OR REPLACE FUNCTION rival_club_remove(p_club uuid, p_member uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target uuid;
BEGIN
  IF rival_club_lock(p_club, true) <> 'captain' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  SELECT player_id INTO v_target FROM rival_club_members
    WHERE club_id = p_club AND id = p_member AND left_at IS NULL;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  -- Para irse uno está "Salir del club".
  IF v_target = rival_actor() THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  UPDATE rival_club_members cm
    SET left_at = now(), role = 'player',
        left_official = (SELECT c.activated_at IS NOT NULL FROM rival_clubs c WHERE c.id = p_club)
    WHERE cm.id = p_member;
  PERFORM rival_club_fix_roles(p_club);
  PERFORM rival_club_unsign(p_club, v_target);
END;
$$;

-- ─── Las que repetían la regla de quién maneja ──────────────────────────────
-- Cada una desde su última versión; ahora todas preguntan a una sola función.
CREATE OR REPLACE FUNCTION rival_md_public(p_code text)
RETURNS TABLE (
  matchday_id       uuid,
  invite_code       text,
  tenant_id         uuid,
  tenant_name       text,
  tenant_slug       text,
  tenant_city       text,
  court_name        text,
  starts_at         timestamptz,
  format            integer,
  max_starters      integer,
  starters_count    integer,
  goalkeepers_count integer,
  bench_count       integer,
  status            text,
  booking_state     text,
  kind              text,
  fijo_name         text,
  my_status         text,
  my_role           text,
  can_manage        boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT m.id, m.invite_code, m.tenant_id, t.name, t.slug, t.city,
         s.court_name, s.starts_at, m.format, m.max_starters, m.starters_count,
         m.goalkeepers_count,
         (SELECT count(*)::int FROM rival_matchday_entries x
            WHERE x.matchday_id = m.id AND x.status = 'bench'),
         m.status, s.booking_state, m.kind,
         CASE WHEN f.name_is_custom AND rival_actor() IS NULL
              THEN rival_fijo_auto_name(f.weekday, f.local_time, t.name)
              ELSE f.name END,
         me.status, me.role,
         rival_md_can_manage(m.id, rival_actor())
  FROM rival_matchdays m
  JOIN tenants t ON t.id = m.tenant_id
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  LEFT JOIN rival_fijos f ON f.id = m.fijo_id
  LEFT JOIN rival_matchday_entries me
    ON me.matchday_id = m.id AND me.player_id = rival_actor()
  WHERE m.invite_code = p_code
$$;

CREATE OR REPLACE FUNCTION rival_md_cancel(p_code text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
  IF NOT rival_md_can_run(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF m.status <> 'open' THEN
    RETURN;
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF s.starts_at <= now() THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  UPDATE rival_matchdays
    SET status = 'canceled', canceled_at = now(), canceled_by = v_actor
    WHERE id = m.id;
END;
$$;

CREATE OR REPLACE FUNCTION rival_md_remove_guest(p_code text, p_entry uuid)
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

  SELECT x.id, x.origin, x.player_id, x.added_by_player_id INTO g
    FROM rival_matchday_entries x WHERE x.id = p_entry AND x.matchday_id = m.id;
  IF NOT FOUND OR g.origin <> 'guest' OR g.player_id IS NOT NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  IF g.added_by_player_id IS DISTINCT FROM v_actor
     AND NOT rival_md_can_manage(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;

  DELETE FROM rival_matchday_entries WHERE id = g.id;
  RETURN QUERY SELECT * FROM rival_md_settle(m.id);
  PERFORM rival_md_recount(m.id);
END;
$$;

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

  SELECT x.id, x.origin, x.player_id, x.added_by_player_id INTO g
    FROM rival_matchday_entries x WHERE x.id = p_entry AND x.matchday_id = m.id;
  IF NOT FOUND OR g.origin <> 'guest' OR g.player_id IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  IF g.added_by_player_id IS DISTINCT FROM v_actor
     AND NOT rival_md_can_manage(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;

  IF g.added_by_player_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM rival_matchday_entries x
    WHERE x.matchday_id = m.id AND x.player_id = g.added_by_player_id
  ) THEN
    DELETE FROM rival_matchday_entries WHERE id = g.id;
    RETURN QUERY SELECT * FROM rival_md_settle(m.id);
  ELSE
    UPDATE rival_matchday_entries SET player_id = NULL, claimed_at = NULL WHERE id = g.id;
  END IF;
  PERFORM rival_md_recount(m.id);
END;
$$;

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
         x.added_by_player_id IS NOT DISTINCT FROM v_actor AND x.added_by_player_id IS NOT NULL,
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

CREATE OR REPLACE FUNCTION rival_md_link_grid(
  p_code     text,
  p_court_id uuid,
  p_name     text,
  p_commit   boolean,
  p_in_list  boolean
)
RETURNS TABLE (
  outcome     text,
  court_id    uuid,
  court_name  text,
  format      integer,
  link_source text,
  by_name     boolean
)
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
  v_by_name boolean;
  r         record;
  v_found   record;
  v_rows    integer := 0;
  v_named   boolean;
  v_ids     uuid[] := '{}';
  v_courts  uuid[] := '{}';
  v_names   text[] := '{}';
  v_formats integer[] := '{}';
  v_sources text[] := '{}';
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  m := rival_md_lock(p_code);
  IF NOT rival_md_can_run(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  -- Con un marcador cargado, el turno de un partido de club ya no se cambia.
  IF EXISTS (SELECT 1 FROM rival_club_results r WHERE r.matchday_id = m.id AND r.status = 'confirmed') THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF s.booking_state = 'verified' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF now() >= s.starts_at + interval '7 days' THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  IF rival_is_banned(v_actor, m.tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;

  v_by_name := COALESCE(p_in_list, false) OR (m.fijo_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM rival_fijo_members fm
    WHERE fm.fijo_id = m.fijo_id AND fm.player_id = v_actor
      AND fm.role = 'admin' AND fm.left_at IS NULL
  ));

  -- En arreglos y no en una tabla temporal: el rol de la app tiene TEMP y podría
  -- dejar una con el mismo nombre en su pg_temp (con un trigger que correría
  -- como el dueño).
  FOR r IN
    SELECT * FROM rival_md_grid_search(v_actor, m.tenant_id, s.starts_at, m.format, m.fijo_id,
                                       m.id, p_name, p_court_id, v_by_name, p_commit)
  LOOP
    v_rows := v_rows + 1;
    v_found := r;
    v_ids := v_ids || r.booking_id;
    v_courts := v_courts || r.court_id;
    v_names := v_names || r.court_name;
    v_formats := v_formats || r.format;
    v_sources := v_sources || r.link_source;
  END LOOP;
  -- ¿Corrió la búsqueda por nombre? (la cadena del Fijo no cuenta intentos)
  v_named := v_by_name AND NOT ('fijo' = ANY (v_sources));
  -- En el tope, confirmar solo pasa para un turno que ya se mostró. Lo demás gasta la
  -- confirmación y sale como "no lo encontramos" (igual si no coincidió nada que si coincidió
  -- otro turno: no dice cuál de los dos fue).
  IF v_named AND p_commit AND NOT rival_md_link_count(v_actor, 'gate', true, v_ids) THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::text, NULL::integer, NULL::text, v_by_name;
    RETURN;
  END IF;

  IF p_commit AND v_rows = 1 THEN
    BEGIN
      -- Convivencia con v1 (en la práctica solo importa para turnos propios).
      IF EXISTS (
        SELECT 1 FROM rival_matches rm WHERE rm.booking_id = v_found.booking_id AND rm.status = 'open'
      ) THEN
        RAISE unique_violation;
      END IF;
      UPDATE rival_matchdays
        SET booking_id = v_found.booking_id,
            booking_linked = true,
            booking_link_source = v_found.link_source
        WHERE id = m.id;
    EXCEPTION
      -- Otro partido vinculó el mismo turno (uq_rival_matchdays_open_booking) o el
      -- panel lo borró mientras tanto: para afuera es "no lo encontramos".
      WHEN unique_violation OR foreign_key_violation THEN
        IF v_named THEN
          PERFORM rival_md_link_count(v_actor, 'miss', p_commit, v_ids);
        END IF;
        RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::text, NULL::integer, NULL::text, v_by_name;
        RETURN;
    END;
    IF v_named THEN
      PERFORM rival_md_link_count(v_actor, 'hit', p_commit, v_ids);
    END IF;
    RETURN QUERY SELECT 'linked'::text, v_found.court_id, v_found.court_name, v_found.format,
                        v_found.link_source, v_by_name;
    RETURN;
  END IF;

  IF v_named THEN
    PERFORM rival_md_link_count(v_actor, 'miss', p_commit, v_ids);
  END IF;
  IF v_rows = 0 THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::text, NULL::integer, NULL::text, v_by_name;
    RETURN;
  END IF;
  RETURN QUERY
    SELECT 'choose'::text, u.c, u.n, u.f, u.s, v_by_name
    FROM unnest(v_courts, v_names, v_formats, v_sources) AS u(c, n, f, s);
END;
$$;

CREATE OR REPLACE FUNCTION rival_md_unlink(p_code text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
  IF NOT rival_md_can_run(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF m.status <> 'open' THEN
    RAISE EXCEPTION 'rival_canceled';
  END IF;
  IF EXISTS (SELECT 1 FROM rival_club_results r WHERE r.matchday_id = m.id) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF NOT m.booking_linked THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  IF now() >= s.starts_at + interval '7 days' THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  UPDATE rival_matchdays
    SET booking_id = NULL, booking_linked = false, booking_link_source = NULL
    WHERE id = m.id;
END;
$$;

CREATE OR REPLACE FUNCTION rival_md_link_info(p_code text, p_in_list boolean)
RETURNS TABLE (link_source text, can_link boolean, can_unlink boolean, by_name boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor  uuid := rival_actor();
  m        rival_matchdays;
  s        record;
  v_manage boolean;
  v_admin  boolean;
  v_window boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE invite_code = p_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  v_admin := m.fijo_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM rival_fijo_members fm
    WHERE fm.fijo_id = m.fijo_id AND fm.player_id = v_actor
      AND fm.role = 'admin' AND fm.left_at IS NULL
  );
  v_manage := rival_md_can_run(m.id, v_actor);
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  v_window := m.status = 'open' AND now() < s.starts_at + interval '7 days'
    AND NOT EXISTS (SELECT 1 FROM rival_club_results r WHERE r.matchday_id = m.id);
  RETURN QUERY SELECT
    CASE WHEN v_manage AND m.booking_linked THEN COALESCE(m.booking_link_source, 'own') END,
    v_manage AND v_window AND s.booking_state <> 'verified',
    v_manage AND v_window AND m.booking_linked,
    v_manage AND (COALESCE(p_in_list, false) OR v_admin);
END;
$$;

CREATE OR REPLACE FUNCTION rival_md_ack_change(p_code text, p_starts_at timestamptz, p_court_id uuid)
RETURNS boolean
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
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  m := rival_md_lock(p_code);
  IF NOT rival_md_can_run(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  -- El JavaScript trabaja en milisegundos.
  UPDATE rival_matchdays md
    SET seen_starts_at = b.starts_at, seen_court_id = b.court_id
    FROM bookings b
    WHERE md.id = m.id AND md.status = 'open' AND b.id = md.booking_id
      AND b.status IN ('confirmed', 'completed')
      AND date_trunc('milliseconds', b.starts_at) = date_trunc('milliseconds', p_starts_at)
      AND b.court_id = p_court_id;
  RETURN FOUND;
END;
$$;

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
    AND s.booking_state <> 'lost' AND s.starts_at <= now()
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

-- ─── Baja de cuenta (redefine la 139) ───────────────────────────────────────
CREATE OR REPLACE FUNCTION rival_md_release_player(p_player uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_md    uuid;
  v_fijo  uuid;
  v_fijos uuid[];
  v_club  uuid;
  v_clubs uuid[];
BEGIN
  SELECT COALESCE(array_agg(l.id), '{}') INTO v_clubs FROM (
    SELECT c.id FROM rival_clubs c
    WHERE c.id IN (SELECT cm.club_id FROM rival_club_members cm
                   WHERE cm.player_id = p_player AND cm.left_at IS NULL
                   UNION
                   SELECT x.home_club_id FROM rival_club_matches x
                   JOIN rival_matchdays m ON m.id = x.matchday_id
                   WHERE m.creator_player_id = p_player AND m.status = 'open')
    ORDER BY c.id
    FOR NO KEY UPDATE
  ) l;

  SELECT COALESCE(array_agg(l.id), '{}') INTO v_fijos FROM (
    SELECT f.id FROM rival_fijos f
    WHERE f.created_by_player_id = p_player
      OR f.id IN (SELECT fm.fijo_id FROM rival_fijo_members fm WHERE fm.player_id = p_player)
    ORDER BY f.id
    FOR NO KEY UPDATE
  ) l;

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

  -- Clubes: lo vencido se asienta, el capitán pasa y la persona sale de todos.
  FOREACH v_club IN ARRAY v_clubs LOOP
    PERFORM rival_club_settle(v_club);
  END LOOP;
  DELETE FROM rival_club_members WHERE player_id = p_player;
  FOREACH v_club IN ARRAY v_clubs LOOP
    PERFORM rival_club_fix_roles(v_club);
  END LOOP;

  -- Un partido de club que no empezó no se cae con quien lo armó: pasa al
  -- capitán vigente del club local. Sin nadie en el club, se cancela abajo.
  UPDATE rival_matchdays m
    SET creator_player_id = cm.player_id
    FROM rival_club_matches x
    JOIN rival_club_members cm
      ON cm.club_id = x.home_club_id AND cm.left_at IS NULL AND cm.role = 'captain'
    WHERE x.matchday_id = m.id AND m.creator_player_id = p_player AND m.status = 'open'
      AND (SELECT s.starts_at FROM rival_md_booking_state(m.id) s) > now();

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
    ORDER BY fm.fijo_id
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

  UPDATE rival_fijos SET creator_left_at = now()
    WHERE created_by_player_id = p_player AND creator_left_at IS NULL;
  UPDATE rival_fijos f SET archived_at = now()
    WHERE f.id = ANY (v_fijos) AND f.archived_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM rival_fijo_members fm
                      WHERE fm.fijo_id = f.id AND fm.left_at IS NULL);

  DELETE FROM rival_player_cards WHERE player_id = p_player;
  DELETE FROM rival_link_attempts WHERE player_id = p_player;
  UPDATE rival_venue_requests SET player_id = NULL WHERE player_id = p_player;
END;
$$;

-- ─── Grants de funciones ────────────────────────────────────────────────────
-- Las redefinidas conservan los permisos que ya tenían. Las nuevas: la app solo
-- las de primer nivel; helpers y funciones de trigger, nadie.
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_md_club_entry_guard()',
    'rival_md_club_result_guard()',
    'rival_club_match_role(uuid, uuid)',
    'rival_md_can_run(uuid, uuid)',
    'rival_club_can_play(uuid)',
    'rival_club_match_signed(uuid, uuid)',
    'rival_club_match_min(integer)',
    'rival_club_result_visible(uuid, uuid)',
    'rival_club_result_lock(text)',
    'rival_club_set_goals(uuid, uuid, integer, uuid[], integer[])',
    'rival_club_unsign(uuid, uuid)',
    'rival_club_match_create(uuid, uuid, timestamptz, integer, text)',
    'rival_club_match_offer(text, text)',
    'rival_club_match_accept(text, text)',
    'rival_club_match_join(text, text)',
    'rival_club_match_view(text)',
    'rival_club_match_roster(text)',
    'rival_club_result_propose(text, integer, integer, uuid[], integer[], uuid)',
    'rival_club_result_confirm(text, integer, integer, uuid[], integer[])',
    'rival_club_history(uuid)',
    'rival_club_home()',
    'rival_fijo_remove(uuid, uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_club_match_create(uuid, uuid, timestamptz, integer, text)',
    'rival_club_match_offer(text, text)',
    'rival_club_match_accept(text, text)',
    'rival_club_match_join(text, text)',
    'rival_club_match_view(text)',
    'rival_club_match_roster(text)',
    'rival_club_result_propose(text, integer, integer, uuid[], integer[], uuid)',
    'rival_club_result_confirm(text, integer, integer, uuid[], integer[])',
    'rival_club_history(uuid)',
    'rival_club_home()',
    'rival_fijo_remove(uuid, uuid)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;
END $$;
