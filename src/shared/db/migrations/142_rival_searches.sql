-- 142: RIVAL Fase 1, Sprint 3, entrega 6 — Búsquedas ("Se busca"): falta gente,
-- falta arquero o falta rival. docs/producto/rival.md.
--
-- Aditiva sobre la 130 a la 141: cuatro tablas nuevas (`rival_searches`,
-- `rival_search_contacts`, `rival_search_applications`, `rival_search_reports`),
-- funciones `rival_search_*`, un trigger sobre `rival_fijo_members` (tabla de
-- RIVAL) y `rival_md_release_player` redefinida con la misma firma y permisos.
--
-- Mismo régimen que la 130 a la 141: RLS + FORCE sin policies, cero permisos para
-- `turnogol_app`; la app llega solo por funciones SECURITY DEFINER con
-- `SET search_path`. Nunca se escribe ni se lockea `bookings` ni `players`, y no
-- hay triggers sobre `bookings`. Sin texto libre: puesto y motivo son enums.
--
-- Orden de candados: baja de cuenta → nombre de club → clubes (por id) →
-- Fijos (por id) → partidos (por id) → búsqueda → postulación.
--
-- Cuándo un aviso está abierto se DERIVA al leer (sin jobs): sin cerrar, sin
-- ocultar, partido abierto, turno vigente, antes de la hora y con algo que
-- todavía falte (o, si busca rival, sin rival).
--
-- Rollback manual (nada lo usa fuera de RIVAL Fase 1): volver
-- rival_md_release_player a la versión de la 140; DROP TRIGGER
-- trg_rival_md_fijo_members_search y su función; DROP de las funciones
-- rival_search_*; DROP TABLE rival_search_reports, rival_search_applications,
-- rival_search_contacts, rival_searches.

-- ─── Tablas ─────────────────────────────────────────────────────────────────

-- Un aviso de un partido. Busca jugadores/arquero O busca rival, nunca los dos.
CREATE TABLE rival_searches (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  matchday_id    uuid        NOT NULL REFERENCES rival_matchdays(id) ON DELETE CASCADE,
  players_wanted smallint    NOT NULL DEFAULT 0,
  goalkeeper     boolean     NOT NULL DEFAULT false,
  rival          boolean     NOT NULL DEFAULT false,
  published_by   uuid        NOT NULL REFERENCES players(id),
  -- Cuándo aceptó mostrar su WhatsApp a quien acepte.
  consent_at     timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  closed_at      timestamptz,
  hidden_at      timestamptz,
  CONSTRAINT rival_searches_wanted_check CHECK (players_wanted BETWEEN 0 AND 26),
  CONSTRAINT rival_searches_shape_check CHECK (
    CASE WHEN rival THEN players_wanted = 0 AND NOT goalkeeper
         ELSE players_wanted > 0 OR goalkeeper END
  )
);
CREATE UNIQUE INDEX uq_rival_searches_open ON rival_searches (matchday_id) WHERE closed_at IS NULL;
CREATE INDEX idx_rival_searches_matchday ON rival_searches (matchday_id);
CREATE INDEX idx_rival_searches_publisher ON rival_searches (published_by);

-- El WhatsApp aparte, para borrarlo sin tocar el aviso.
CREATE TABLE rival_search_contacts (
  search_id       uuid        PRIMARY KEY REFERENCES rival_searches(id) ON DELETE CASCADE,
  whatsapp_digits text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rival_search_contacts_digits_check CHECK (whatsapp_digits ~ '^[0-9]{8,15}$')
);

-- `club_id` y `role`: uno u otro (rival = club; jugador = puesto). CASCADE desde
-- el club: una postulación sin club no sirve y no puede frenar la purga.
CREATE TABLE rival_search_applications (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  search_id  uuid        NOT NULL REFERENCES rival_searches(id) ON DELETE CASCADE,
  player_id  uuid        NOT NULL REFERENCES players(id),
  club_id    uuid        REFERENCES rival_clubs(id) ON DELETE CASCADE,
  role       text,
  status     text        NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  -- Fue aceptado alguna vez: sobrevive a volver a postularse y a retirarse, para que
  -- el "Voy" posterior tampoco lo meta en el Fijo.
  accepted_at timestamptz,
  CONSTRAINT rival_search_applications_role_check CHECK (role IN ('field', 'goalkeeper')),
  CONSTRAINT rival_search_applications_shape_check CHECK ((role IS NULL) = (club_id IS NOT NULL)),
  CONSTRAINT rival_search_applications_status_check
    CHECK (status IN ('pending', 'accepted', 'rejected')),
  CONSTRAINT rival_search_applications_decided_check
    CHECK ((status = 'pending') = (decided_at IS NULL)),
  CONSTRAINT uq_rival_search_applications UNIQUE (search_id, player_id)
);
CREATE INDEX idx_rival_search_applications_player ON rival_search_applications (player_id);
CREATE INDEX idx_rival_search_applications_club ON rival_search_applications (club_id)
  WHERE club_id IS NOT NULL;

-- Motivo cerrado. `reporter_player_id` queda NULL al borrar la cuenta.
CREATE TABLE rival_search_reports (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  search_id          uuid        NOT NULL REFERENCES rival_searches(id) ON DELETE CASCADE,
  reporter_player_id uuid        REFERENCES players(id),
  reason             text        NOT NULL,
  counts             boolean     NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rival_search_reports_reason_check
    CHECK (reason IN ('not_exists', 'spam', 'offensive', 'minor')),
  CONSTRAINT uq_rival_search_reports UNIQUE (search_id, reporter_player_id)
);
CREATE INDEX idx_rival_search_reports_reporter ON rival_search_reports (reporter_player_id);

COMMENT ON TABLE rival_searches IS
  'Aviso "Se busca" de un partido de RIVAL. Sin policies ni permisos para la app: solo por las funciones rival_search_*.';
COMMENT ON TABLE rival_search_contacts IS
  'WhatsApp de quien publicó el aviso: lo lee solo quien fue aceptado, hasta la hora del partido.';

DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'rival_searches', 'rival_search_contacts', 'rival_search_applications', 'rival_search_reports'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app', 'turnogol_worker'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
    -- El worker exporta, avisa y purga.
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
      EXECUTE format('GRANT SELECT, DELETE ON %I TO turnogol_worker', t);
    END IF;
  END LOOP;
END $$;

-- ─── Qué falta y si sigue abierto (helpers sin EXECUTE para nadie) ──────────

-- Lo que todavía falta: lo pedido menos los aceptados que siguen anotados, sin
-- pasar los lugares libres. `is_open` suma el resto de las condiciones.
CREATE FUNCTION rival_search_state(p_search uuid)
RETURNS TABLE (need_players integer, need_goalkeeper boolean, is_open boolean)
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  q       rival_searches;
  m       rival_matchdays;
  s       record;
  v_free  integer;
  v_field integer;
  v_gk    boolean := false;
  v_need  integer := 0;
BEGIN
  SELECT * INTO q FROM rival_searches WHERE id = p_search;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE id = q.matchday_id;
  SELECT * INTO s FROM rival_md_booking_state(m.id);

  IF NOT q.rival THEN
    v_free := m.max_starters - m.starters_count;
    SELECT count(*) FILTER (WHERE a.role = 'field'),
           q.goalkeeper AND m.goalkeepers_count < 2
             AND count(*) FILTER (WHERE a.role = 'goalkeeper') = 0
      INTO v_field, v_gk
      FROM rival_search_applications a
      JOIN rival_matchday_entries e ON e.matchday_id = m.id AND e.player_id = a.player_id
      WHERE a.search_id = q.id AND a.status = 'accepted';
    v_gk := v_gk AND v_free > 0;
    v_need := GREATEST(
      LEAST(q.players_wanted - v_field, v_free - CASE WHEN v_gk THEN 1 ELSE 0 END), 0);
  END IF;

  RETURN QUERY SELECT v_need, v_gk,
    q.closed_at IS NULL AND q.hidden_at IS NULL AND m.status = 'open'
    -- Quien publicó dejó de manejar el partido: su aviso (y su WhatsApp) se apaga.
    AND rival_md_can_run(m.id, q.published_by)
    AND s.booking_state = 'verified' AND s.starts_at > now()
    AND CASE
      WHEN q.rival THEN EXISTS (
        SELECT 1 FROM rival_club_matches x
        WHERE x.matchday_id = m.id AND x.away_club_id IS NULL
          AND rival_club_state(x.home_club_id) = 'official')
      ELSE v_need > 0 OR v_gk
    END;
END;
$$;

-- ─── Publicar y cerrar ──────────────────────────────────────────────────────
-- Publica quien maneja el partido (en un partido de club, el capitán o el
-- subcapitán local, y solo para buscar rival). Que esté en la lista lo chequea la
-- app. Con un aviso abierto ya publicado, devuelve ese.
CREATE FUNCTION rival_search_publish(
  p_code       text,
  p_players    integer,
  p_goalkeeper boolean,
  p_rival      boolean,
  p_phone      text
)
RETURNS TABLE (search_id uuid, created boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  v_home  uuid;
  m       rival_matchdays;
  s       record;
  v_prev  rival_searches;
  v_free  integer;
  v_id    uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_players IS NULL OR p_goalkeeper IS NULL OR p_rival IS NULL OR p_players NOT BETWEEN 0 AND 26
     OR p_phone IS NULL OR p_phone !~ '^[0-9]{8,15}$'
     OR (p_rival AND (p_players > 0 OR p_goalkeeper))
     OR (NOT p_rival AND p_players = 0 AND NOT p_goalkeeper) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  SELECT x.home_club_id INTO v_home FROM rival_club_matches x
    JOIN rival_matchdays md ON md.id = x.matchday_id WHERE md.invite_code = p_code;
  IF v_home IS NOT NULL THEN
    PERFORM 1 FROM rival_clubs WHERE id = v_home FOR NO KEY UPDATE;
  END IF;
  m := rival_md_lock(p_code);
  IF NOT rival_md_can_run(m.id, v_actor) THEN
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
  IF s.starts_at <= now() THEN
    RAISE EXCEPTION 'rival_expired';
  END IF;
  IF s.booking_state <> 'verified' THEN
    RAISE EXCEPTION 'rival_search_unlinked';
  END IF;

  SELECT * INTO v_prev FROM rival_searches q
    WHERE q.matchday_id = m.id ORDER BY q.created_at DESC, q.id DESC LIMIT 1;
  -- Un aviso ocultado por denuncias no se vuelve a publicar en ese partido.
  IF EXISTS (SELECT 1 FROM rival_searches q WHERE q.matchday_id = m.id AND q.hidden_at IS NOT NULL)
  THEN
    RAISE EXCEPTION 'rival_search_hidden';
  END IF;
  IF v_prev.id IS NOT NULL AND v_prev.closed_at IS NULL THEN
    IF (SELECT t.is_open FROM rival_search_state(v_prev.id) t) THEN
      RETURN QUERY SELECT v_prev.id, false;
      RETURN;
    END IF;
    UPDATE rival_searches SET closed_at = now() WHERE id = v_prev.id;
  END IF;

  IF p_rival THEN
    IF m.kind <> 'club' OR NOT EXISTS (
      SELECT 1 FROM rival_club_matches x
      WHERE x.matchday_id = m.id AND x.away_club_id IS NULL
        AND rival_club_state(x.home_club_id) = 'official'
    ) THEN
      RAISE EXCEPTION 'rival_search_nothing';
    END IF;
  ELSE
    v_free := m.max_starters - m.starters_count;
    IF m.kind = 'club'
       OR p_players + (CASE WHEN p_goalkeeper THEN 1 ELSE 0 END) > v_free
       OR (p_goalkeeper AND m.goalkeepers_count >= 2) THEN
      RAISE EXCEPTION 'rival_search_nothing';
    END IF;
  END IF;

  INSERT INTO rival_searches (matchday_id, players_wanted, goalkeeper, rival, published_by)
  VALUES (m.id, p_players, p_goalkeeper, p_rival, v_actor)
  RETURNING id INTO v_id;
  INSERT INTO rival_search_contacts (search_id, whatsapp_digits) VALUES (v_id, p_phone);
  RETURN QUERY SELECT v_id, true;
END;
$$;

-- "Dejar de buscar". Quien ya fue aceptado sigue pudiendo escribir hasta la hora.
CREATE FUNCTION rival_search_close(p_search uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_code  text;
  m       rival_matchdays;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  SELECT md.invite_code INTO v_code FROM rival_searches q
    JOIN rival_matchdays md ON md.id = q.matchday_id WHERE q.id = p_search;
  IF v_code IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  m := rival_md_lock(v_code);
  IF NOT rival_md_can_run(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  UPDATE rival_searches SET closed_at = now() WHERE id = p_search AND closed_at IS NULL;
END;
$$;

-- ─── Postularse y retirarse ─────────────────────────────────────────────────
-- Cualquier cuenta. Jugador o arquero: el puesto. Rival: el capitán o subcapitán
-- de otro club que puede jugar. Hasta 5 esperando respuesta.
CREATE FUNCTION rival_search_apply(p_search uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_code  text;
  v_home  uuid;
  v_club  uuid;
  v_role  text;
  v_crole text;
  m       rival_matchdays;
  q       rival_searches;
  t       record;
  a       rival_search_applications;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  -- Serializa las postulaciones de una misma persona (tope de 5).
  PERFORM pg_advisory_xact_lock(hashtextextended('rival_search_apply:' || v_actor::text, 0));
  SELECT md.invite_code, x.home_club_id INTO v_code, v_home
    FROM rival_searches y
    JOIN rival_matchdays md ON md.id = y.matchday_id
    LEFT JOIN rival_club_matches x ON x.matchday_id = md.id
    WHERE y.id = p_search;
  IF v_code IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  SELECT c.club_id INTO v_club FROM rival_club_members c
    WHERE c.player_id = v_actor AND c.left_at IS NULL;
  IF v_home IS NOT NULL THEN
    PERFORM 1 FROM rival_clubs WHERE id IN (v_home, v_club) ORDER BY id FOR NO KEY UPDATE;
  END IF;
  m := rival_md_lock(v_code);
  SELECT * INTO q FROM rival_searches WHERE id = p_search FOR UPDATE;
  SELECT * INTO t FROM rival_search_state(p_search);
  SELECT * INTO a FROM rival_search_applications
    WHERE search_id = p_search AND player_id = v_actor;

  IF q.published_by = v_actor OR rival_md_can_run(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_search_own';
  END IF;
  -- Doble toque.
  IF a.status = 'pending' THEN
    RETURN;
  END IF;
  -- Al descartado y al que llegó tarde se les dice lo mismo.
  IF a.status = 'rejected' OR NOT COALESCE(t.is_open, false) THEN
    RAISE EXCEPTION 'rival_search_closed';
  END IF;
  IF rival_is_banned(v_actor, m.tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;

  IF q.rival THEN
    SELECT c.role INTO v_crole FROM rival_club_members c
      WHERE c.club_id = v_club AND c.player_id = v_actor AND c.left_at IS NULL;
    IF p_role IS NOT NULL OR v_crole IS NULL OR v_crole NOT IN ('captain', 'vice')
       OR v_club = v_home OR NOT rival_club_can_play(v_club) THEN
      RAISE EXCEPTION 'rival_club_match_ineligible';
    END IF;
  ELSE
    IF p_role IS NULL OR p_role NOT IN ('field', 'goalkeeper') THEN
      RAISE EXCEPTION 'rival_invalid_input';
    END IF;
    IF EXISTS (SELECT 1 FROM rival_matchday_entries e
               WHERE e.matchday_id = m.id AND e.player_id = v_actor) THEN
      RAISE EXCEPTION 'rival_already_in';
    END IF;
    IF (p_role = 'goalkeeper' AND NOT t.need_goalkeeper) OR (p_role = 'field' AND t.need_players = 0)
    THEN
      RAISE EXCEPTION 'rival_search_closed';
    END IF;
    v_role := p_role;
    v_club := NULL;
  END IF;

  IF (SELECT count(*) FROM rival_search_applications p
        JOIN rival_searches y ON y.id = p.search_id
        CROSS JOIN LATERAL rival_search_state(y.id) st
        WHERE p.player_id = v_actor AND p.status = 'pending' AND p.search_id <> p_search
          AND st.is_open) >= 5 THEN
    RAISE EXCEPTION 'rival_search_limit';
  END IF;

  -- Una aceptada que después se bajó puede volver a postularse.
  INSERT INTO rival_search_applications (search_id, player_id, club_id, role)
  VALUES (p_search, v_actor, CASE WHEN q.rival THEN v_club END, v_role)
  ON CONFLICT (search_id, player_id) DO UPDATE SET
    club_id = EXCLUDED.club_id, role = EXCLUDED.role, status = 'pending',
    decided_at = NULL, created_at = now();
END;
$$;

-- Retira solo lo pendiente: un descarte queda (no se puede volver a ese aviso) y
-- quien ya entró se baja desde el partido.
CREATE FUNCTION rival_search_withdraw(p_search uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_code  text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  SELECT md.invite_code INTO v_code FROM rival_searches q
    JOIN rival_matchdays md ON md.id = q.matchday_id WHERE q.id = p_search;
  IF v_code IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  PERFORM rival_md_lock(v_code);
  DELETE FROM rival_search_applications
    WHERE search_id = p_search AND player_id = v_actor AND status = 'pending'
      AND accepted_at IS NULL;
  UPDATE rival_search_applications SET status = 'accepted', decided_at = accepted_at
    WHERE search_id = p_search AND player_id = v_actor AND status = 'pending';
END;
$$;

-- ─── Aceptar y descartar ────────────────────────────────────────────────────
-- Aceptar anota a OTRA persona: candado de baja de los dos (en orden de id), carta
-- y cuenta activa del postulado, y todo se vuelve a chequear con el partido
-- tomado. El aceptado entra al partido, nunca al Fijo.
CREATE FUNCTION rival_search_decide(p_application uuid, p_accept boolean)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor  uuid := rival_actor();
  v_search uuid;
  v_target uuid;
  v_club   uuid;
  v_home   uuid;
  v_code   text;
  v_crole  text;
  v_first  uuid;
  m        rival_matchdays;
  q        rival_searches;
  a        rival_search_applications;
  t        record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  -- Antes de los candados, solo para saber a quién y qué tomar.
  SELECT p.search_id, p.player_id, p.club_id, md.invite_code, x.home_club_id
    INTO v_search, v_target, v_club, v_code, v_home
    FROM rival_search_applications p
    JOIN rival_searches y ON y.id = p.search_id
    JOIN rival_matchdays md ON md.id = y.matchday_id
    LEFT JOIN rival_club_matches x ON x.matchday_id = md.id
    WHERE p.id = p_application;
  IF v_search IS NULL THEN
    RAISE EXCEPTION 'rival_search_closed';
  END IF;
  v_first := LEAST(v_actor, v_target);
  PERFORM rival_md_guard_removal(v_first);
  PERFORM rival_md_guard_removal(GREATEST(v_actor, v_target));
  PERFORM rival_md_require_card(v_actor);
  IF v_home IS NOT NULL THEN
    PERFORM 1 FROM rival_clubs WHERE id IN (v_home, v_club) ORDER BY id FOR NO KEY UPDATE;
  END IF;
  m := rival_md_lock(v_code);
  SELECT * INTO q FROM rival_searches WHERE id = v_search FOR UPDATE;
  IF NOT rival_md_can_run(m.id, v_actor) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  SELECT * INTO a FROM rival_search_applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_search_closed';
  END IF;
  -- Doble toque.
  IF a.status = (CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END) THEN
    RETURN;
  END IF;
  IF a.status <> 'pending' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;

  IF NOT p_accept THEN
    UPDATE rival_search_applications SET status = 'rejected', decided_at = now()
      WHERE id = a.id;
    RETURN;
  END IF;

  IF rival_is_banned(v_actor, m.tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  SELECT * INTO t FROM rival_search_state(q.id);
  IF NOT COALESCE(t.is_open, false) THEN
    RAISE EXCEPTION 'rival_search_closed';
  END IF;
  -- Sin carta, cuenta inactiva o baneado en el complejo: no entra.
  IF NOT EXISTS (SELECT 1 FROM rival_player_cards c WHERE c.player_id = a.player_id)
     OR NOT EXISTS (SELECT 1 FROM players p WHERE p.id = a.player_id AND p.status = 'active')
     OR rival_is_banned(a.player_id, m.tenant_id) THEN
    RAISE EXCEPTION 'rival_search_applicant_unavailable';
  END IF;

  IF q.rival THEN
    SELECT c.role INTO v_crole FROM rival_club_members c
      WHERE c.club_id = a.club_id AND c.player_id = a.player_id AND c.left_at IS NULL;
    IF v_crole IS NULL OR v_crole NOT IN ('captain', 'vice') OR a.club_id = v_home
       OR NOT rival_club_can_play(a.club_id) THEN
      RAISE EXCEPTION 'rival_search_applicant_unavailable';
    END IF;
    UPDATE rival_club_matches SET away_club_id = a.club_id, accepted_at = now()
      WHERE matchday_id = m.id AND away_club_id IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'rival_search_closed';
    END IF;
  ELSIF NOT EXISTS (SELECT 1 FROM rival_matchday_entries e
                    WHERE e.matchday_id = m.id AND e.player_id = a.player_id) THEN
    IF (a.role = 'goalkeeper' AND NOT t.need_goalkeeper) OR (a.role = 'field' AND t.need_players = 0)
    THEN
      RAISE EXCEPTION 'rival_search_closed';
    END IF;
    UPDATE rival_matchdays SET entry_seq = entry_seq + 1 WHERE id = m.id
      RETURNING entry_seq INTO m.entry_seq;
    INSERT INTO rival_matchday_entries (matchday_id, origin, player_id, role, status, queue_seq)
    VALUES (m.id, 'self', a.player_id, a.role, 'starter', m.entry_seq);
    PERFORM rival_md_recount(m.id);
  END IF;

  UPDATE rival_search_applications
    SET status = 'accepted', decided_at = now(), accepted_at = now() WHERE id = a.id;
END;
$$;

-- El aceptado entra al partido, no al grupo: mientras ese partido no haya pasado,
-- un "Voy" (o reclamar un lugar) no le crea la membresía. Quien ya la tenía, la
-- conserva.
CREATE FUNCTION rival_search_fijo_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM rival_fijo_members f
                 WHERE f.fijo_id = NEW.fijo_id AND f.player_id = NEW.player_id)
     AND EXISTS (
       SELECT 1 FROM rival_search_applications a
       JOIN rival_searches q ON q.id = a.search_id
       JOIN rival_matchdays m ON m.id = q.matchday_id
       CROSS JOIN LATERAL rival_md_booking_state(m.id) s
       WHERE a.player_id = NEW.player_id AND a.accepted_at IS NOT NULL
         AND m.fijo_id = NEW.fijo_id AND s.starts_at > now())
  THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rival_md_fijo_members_search
  BEFORE INSERT ON rival_fijo_members
  FOR EACH ROW
  EXECUTE FUNCTION rival_search_fijo_guard();

-- ─── Denunciar ──────────────────────────────────────────────────────────────
-- Con 3 denuncias que cuentan (mismo filtro que v1) el aviso se oculta.
CREATE FUNCTION rival_search_report(p_search uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_code  text;
  q       rival_searches;
  v_rows  integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('not_exists', 'spam', 'offensive', 'minor') THEN
    RAISE EXCEPTION 'rival_invalid_report';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  IF NOT EXISTS (SELECT 1 FROM players p WHERE p.id = v_actor AND p.status = 'active') THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  SELECT md.invite_code INTO v_code FROM rival_searches y
    JOIN rival_matchdays md ON md.id = y.matchday_id WHERE y.id = p_search;
  IF v_code IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  PERFORM rival_md_lock(v_code);
  SELECT * INTO q FROM rival_searches WHERE id = p_search FOR UPDATE;
  IF q.published_by = v_actor THEN
    RAISE EXCEPTION 'rival_invalid_report';
  END IF;

  INSERT INTO rival_search_reports (search_id, reporter_player_id, reason, counts)
  SELECT p_search, v_actor, p_reason,
         p.created_at <= now() - interval '7 days' AND rival_games_played(v_actor) >= 1
  FROM players p WHERE p.id = v_actor
  ON CONFLICT (search_id, reporter_player_id) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RAISE EXCEPTION 'rival_already_reported';
  END IF;

  IF (SELECT count(*) FROM rival_search_reports r WHERE r.search_id = p_search AND r.counts) >= 3
  THEN
    UPDATE rival_searches SET hidden_at = now() WHERE id = p_search AND hidden_at IS NULL;
  END IF;
END;
$$;

-- ─── Lecturas ───────────────────────────────────────────────────────────────

-- El aviso, sin ninguna persona. Sin sesión tampoco el nombre del club ni el link
-- del partido. El link (`code`) solo lo recibe quien maneja o quien fue aceptado.
-- Un aviso ocultado por denuncias solo lo ve quien maneja el partido.
CREATE FUNCTION rival_search_public(p_search uuid)
RETURNS TABLE (
  tenant_name     text,
  court_name      text,
  starts_at       timestamptz,
  format          integer,
  max_starters    integer,
  starters_count  integer,
  rival           boolean,
  need_players    integer,
  need_goalkeeper boolean,
  is_open         boolean,
  club_name       text,
  club_initials   text,
  club_shield     text,
  club_pattern    text,
  club_color_a    text,
  club_color_b    text,
  my_status       text,
  my_role         text,
  can_manage      boolean,
  am_in           boolean,
  can_challenge   boolean,
  code            text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor  uuid := rival_actor();
  q        rival_searches;
  m        rival_matchdays;
  s        record;
  t        record;
  c        rival_clubs;
  a        record;
  v_manage boolean := false;
  v_in     boolean := false;
  v_can    boolean := false;
BEGIN
  SELECT * INTO q FROM rival_searches WHERE id = p_search;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE id = q.matchday_id;
  IF v_actor IS NOT NULL THEN
    v_manage := rival_md_can_run(m.id, v_actor);
  END IF;
  IF q.hidden_at IS NOT NULL AND NOT v_manage THEN
    RETURN;
  END IF;
  SELECT * INTO s FROM rival_md_booking_state(m.id);
  SELECT * INTO t FROM rival_search_state(q.id);
  SELECT p.status, p.role INTO a FROM rival_search_applications p
    WHERE p.search_id = q.id AND p.player_id = v_actor;
  IF v_actor IS NOT NULL THEN
    IF q.rival THEN
      SELECT cl.* INTO c FROM rival_club_matches x JOIN rival_clubs cl ON cl.id = x.home_club_id
        WHERE x.matchday_id = m.id;
      -- Aceptado de un rival: sigo siendo capitán o subcapitán del visitante.
      v_in := rival_club_match_role(m.id, v_actor) IS NOT DISTINCT FROM 'away';
      v_can := EXISTS (
        SELECT 1 FROM rival_club_members cm
        WHERE cm.player_id = v_actor AND cm.left_at IS NULL AND cm.role IN ('captain', 'vice')
          AND cm.club_id <> c.id AND rival_club_can_play(cm.club_id));
    ELSE
      v_in := EXISTS (SELECT 1 FROM rival_matchday_entries e
                      WHERE e.matchday_id = m.id AND e.player_id = v_actor);
    END IF;
  END IF;

  RETURN QUERY SELECT
    (SELECT tn.name::text FROM tenants tn WHERE tn.id = m.tenant_id),
    s.court_name, s.starts_at, m.format, m.max_starters, m.starters_count, q.rival,
    t.need_players, t.need_goalkeeper, t.is_open,
    c.name, c.initials, c.shield, c.pattern, c.color_a, c.color_b,
    a.status, a.role, v_manage, v_in, v_can,
    CASE WHEN v_manage OR (a.status = 'accepted' AND v_in) THEN m.invite_code END;
END;
$$;

-- Los avisos abiertos (con sesión). Ninguna persona. Solo complejos que el
-- jugador puede encontrar: el mismo criterio que `rival_board` (mig. 119).
CREATE FUNCTION rival_search_board(p_limit integer DEFAULT 50)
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
  SELECT q.id, tn.name::text, s.starts_at, m.format, q.rival, st.need_players,
         st.need_goalkeeper, c.name
  FROM rival_searches q
  JOIN rival_matchdays m ON m.id = q.matchday_id
  JOIN tenants tn ON tn.id = m.tenant_id
  JOIN players pub ON pub.id = q.published_by AND pub.status = 'active'
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  CROSS JOIN LATERAL rival_search_state(q.id) st
  LEFT JOIN rival_club_matches x ON x.matchday_id = m.id
  LEFT JOIN rival_clubs c ON c.id = x.home_club_id AND q.rival
  WHERE q.closed_at IS NULL AND q.hidden_at IS NULL AND m.status = 'open'
    AND st.is_open
    AND q.published_by <> v_actor
    AND tn.status::text IN ('active', 'trialing', 'canceled', 'trial_expired', 'free')
    AND tn.marketplace_visible
    AND COALESCE((tn.settings ->> 'onboarding_completed')::boolean, false)
  ORDER BY s.starts_at, q.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
END;
$$;

-- El aviso de un partido, para quien lo maneja (La cancha). El último sin cerrar.
CREATE FUNCTION rival_search_mine(p_code text)
RETURNS TABLE (
  id              uuid,
  rival           boolean,
  need_players    integer,
  need_goalkeeper boolean,
  is_open         boolean,
  hidden          boolean,
  pending         integer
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
  SELECT m.id INTO v_md FROM rival_matchdays m WHERE m.invite_code = p_code;
  IF v_md IS NULL OR NOT rival_md_can_run(v_md, v_actor) THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT q.id, q.rival, st.need_players, st.need_goalkeeper, st.is_open, q.hidden_at IS NOT NULL,
         (SELECT count(*)::int FROM rival_search_applications a
           WHERE a.search_id = q.id AND a.status = 'pending')
  FROM rival_searches q
  CROSS JOIN LATERAL rival_search_state(q.id) st
  WHERE q.matchday_id = v_md AND q.closed_at IS NULL
    -- Si quien publicó ya no maneja, su aviso no cuenta: se puede publicar otro.
    AND rival_md_can_run(v_md, q.published_by)
  ORDER BY q.created_at DESC
  LIMIT 1;
END;
$$;

-- Los postulados pendientes, para quien maneja: apodo, foto y puesto; si busca
-- rival, apodo y club. Nunca player_id.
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
  club_color_b   text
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
         c.name, c.initials, c.shield, c.pattern, c.color_a, c.color_b
  FROM rival_search_applications a
  JOIN players p ON p.id = a.player_id AND p.status = 'active'
  JOIN rival_player_cards pc ON pc.player_id = a.player_id
  LEFT JOIN rival_clubs c ON c.id = a.club_id
  WHERE a.search_id = p_search AND a.status = 'pending'
  ORDER BY a.created_at, a.id;
END;
$$;

-- El WhatsApp: solo con la postulación aceptada, anotado en el partido (o siendo
-- capitán o subcapitán del club que entró) y antes de la hora.
CREATE FUNCTION rival_search_contact(p_search uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT c.whatsapp_digits
  FROM rival_searches q
  JOIN rival_search_contacts c ON c.search_id = q.id
  JOIN rival_search_applications a
    ON a.search_id = q.id AND a.player_id = rival_actor() AND a.status = 'accepted'
  JOIN rival_matchdays m ON m.id = q.matchday_id
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  WHERE q.id = p_search AND q.hidden_at IS NULL AND m.status = 'open' AND s.starts_at > now()
    AND s.booking_state = 'verified' AND rival_md_can_run(m.id, q.published_by)
    AND CASE WHEN q.rival
      THEN rival_club_match_role(m.id, rival_actor()) IS NOT DISTINCT FROM 'away'
      ELSE EXISTS (SELECT 1 FROM rival_matchday_entries e
                   WHERE e.matchday_id = m.id AND e.player_id = rival_actor())
    END
$$;

-- ─── Baja de cuenta (redefine la 140) ───────────────────────────────────────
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
      UNION
      SELECT q.matchday_id FROM rival_searches q
      WHERE q.published_by = p_player
        OR EXISTS (SELECT 1 FROM rival_search_applications a
                   WHERE a.search_id = q.id AND a.player_id = p_player)
    )
    ORDER BY m.id
    FOR UPDATE;

  -- Búsquedas: se cierran sus avisos, se borra su WhatsApp y sus postulaciones,
  -- y sus denuncias quedan sin autor.
  DELETE FROM rival_search_contacts c
    USING rival_searches q WHERE q.id = c.search_id AND q.published_by = p_player;
  UPDATE rival_searches SET closed_at = now() WHERE published_by = p_player AND closed_at IS NULL;
  DELETE FROM rival_search_applications WHERE player_id = p_player;
  UPDATE rival_search_reports SET reporter_player_id = NULL WHERE reporter_player_id = p_player;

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
-- La redefinida conserva los permisos que tenía. Las nuevas: la app solo las de
-- primer nivel; helpers y la función de trigger, nadie.
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_search_state(uuid)',
    'rival_search_fijo_guard()',
    'rival_search_publish(text, integer, boolean, boolean, text)',
    'rival_search_close(uuid)',
    'rival_search_apply(uuid, text)',
    'rival_search_withdraw(uuid)',
    'rival_search_decide(uuid, boolean)',
    'rival_search_report(uuid, text)',
    'rival_search_public(uuid)',
    'rival_search_board(integer)',
    'rival_search_mine(text)',
    'rival_search_applicants(uuid)',
    'rival_search_contact(uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_search_publish(text, integer, boolean, boolean, text)',
    'rival_search_close(uuid)',
    'rival_search_apply(uuid, text)',
    'rival_search_withdraw(uuid)',
    'rival_search_decide(uuid, boolean)',
    'rival_search_report(uuid, text)',
    'rival_search_public(uuid)',
    'rival_search_board(integer)',
    'rival_search_mine(text)',
    'rival_search_applicants(uuid)',
    'rival_search_contact(uuid)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;
END $$;
