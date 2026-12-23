-- 145: RIVAL Fase 1, Sprint 4, entrega 2 — bloquear, denunciar y revisar.
-- docs/producto/rival.md.
--
-- Aditiva sobre la 130 a la 144: dos tablas nuevas (`rival_blocks` y
-- `rival_person_reports`), las columnas `rival_player_cards.nickname_removed_at` y
-- `rival_search_reports.reviewed_at`, y funciones nuevas. Redefine con la misma firma
-- y los mismos permisos, partiendo de su última versión: `rival_search_apply`,
-- `_decide`, `_public`, `_board`, `_mine`, `_contact` y `rival_md_release_player`
-- (142) y `rival_search_applicants` (144).
--
-- Mismo régimen que la 130 a la 144: RLS + FORCE sin policies, cero permisos para
-- `turnogol_app`; la app llega solo por funciones SECURITY DEFINER con
-- `SET search_path`. Nunca se escribe ni se lockea `bookings` ni `players`, y no hay
-- triggers sobre `bookings`. Sin texto libre: el motivo y la medida son enums.
--
-- Ninguna función devuelve `player_id`: se bloquea y se denuncia por una referencia
-- (lugar del partido, miembro del Fijo o del club, postulación) y la base resuelve
-- quién es, solo si quien pide lo puede ver.
--
-- Orden de candados: baja de cuenta → nombre de club → clubes (por id) → Fijos (por
-- id) → partidos (por id) → búsqueda → postulación → bloqueo o denuncia.
--
-- Rollback manual (nada lo usa fuera de RIVAL): volver a crear las ocho funciones
-- redefinidas con su versión anterior (142 y 144); DROP TRIGGER
-- trg_rival_card_nickname_restored; DROP de las funciones nuevas; DROP TABLE
-- rival_person_reports, rival_blocks. Las dos columnas pueden quedar.

-- ─── Tablas ─────────────────────────────────────────────────────────────────

CREATE TABLE rival_blocks (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_player_id uuid        NOT NULL REFERENCES players(id),
  blocked_player_id uuid        NOT NULL REFERENCES players(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rival_blocks_self_check CHECK (blocker_player_id <> blocked_player_id),
  CONSTRAINT uq_rival_blocks UNIQUE (blocker_player_id, blocked_player_id)
);
CREATE INDEX idx_rival_blocks_blocked ON rival_blocks (blocked_player_id);

-- A una persona, o el nombre de un invitado, un Fijo o un club. `matchday_id` es el
-- contexto: SET NULL para no trabar la purga del partido ni perder la denuncia. El
-- invitado, el Fijo y el club caen con CASCADE: sin ellos no hay nada que revisar.
CREATE TABLE rival_person_reports (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Queda NULL al borrar la cuenta de quien denunció.
  reporter_player_id uuid        REFERENCES players(id),
  target_kind        text        NOT NULL,
  target_player_id   uuid        REFERENCES players(id),
  target_entry_id    uuid        REFERENCES rival_matchday_entries(id) ON DELETE CASCADE,
  target_fijo_id     uuid        REFERENCES rival_fijos(id) ON DELETE CASCADE,
  target_club_id     uuid        REFERENCES rival_clubs(id) ON DELETE CASCADE,
  matchday_id        uuid        REFERENCES rival_matchdays(id) ON DELETE SET NULL,
  reason             text        NOT NULL,
  status             text        NOT NULL DEFAULT 'open',
  -- Las medidas que se tomaron mirando esta denuncia.
  actions            text[]      NOT NULL DEFAULT '{}',
  acted_at           timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  resolved_at        timestamptz,
  CONSTRAINT rival_person_reports_kind_check
    CHECK (target_kind IN ('player', 'guest', 'fijo', 'club')),
  CONSTRAINT rival_person_reports_target_check CHECK (
    num_nonnulls(target_player_id, target_entry_id, target_fijo_id, target_club_id) = 1
    AND CASE target_kind
          WHEN 'player' THEN target_player_id IS NOT NULL
          WHEN 'guest' THEN target_entry_id IS NOT NULL
          WHEN 'fijo' THEN target_fijo_id IS NOT NULL
          ELSE target_club_id IS NOT NULL
        END
  ),
  CONSTRAINT rival_person_reports_reason_check CHECK (reason IN (
    'aggression', 'no_show_search', 'offensive_name', 'whatsapp_spam', 'underage_suspected')),
  -- A un invitado, un Fijo o un club solo se le denuncia el nombre.
  CONSTRAINT rival_person_reports_name_only_check
    CHECK (target_kind = 'player' OR reason = 'offensive_name'),
  CONSTRAINT rival_person_reports_status_check
    CHECK (status IN ('open', 'dismissed', 'actioned')),
  CONSTRAINT rival_person_reports_actions_check CHECK (
    actions <@ ARRAY['nickname_removed', 'photo_removed', 'name_removed']::text[]
    AND (status <> 'dismissed' OR cardinality(actions) = 0)
    AND (status <> 'actioned' OR cardinality(actions) > 0)
    AND (cardinality(actions) = 0) = (acted_at IS NULL)
  ),
  CONSTRAINT rival_person_reports_resolved_check
    CHECK ((status = 'open') = (resolved_at IS NULL))
);
CREATE INDEX idx_rival_person_reports_reporter
  ON rival_person_reports (reporter_player_id, created_at);
CREATE INDEX idx_rival_person_reports_player ON rival_person_reports (target_player_id)
  WHERE target_player_id IS NOT NULL;
CREATE INDEX idx_rival_person_reports_entry ON rival_person_reports (target_entry_id)
  WHERE target_entry_id IS NOT NULL;
CREATE INDEX idx_rival_person_reports_fijo ON rival_person_reports (target_fijo_id)
  WHERE target_fijo_id IS NOT NULL;
CREATE INDEX idx_rival_person_reports_club ON rival_person_reports (target_club_id)
  WHERE target_club_id IS NOT NULL;
CREATE INDEX idx_rival_person_reports_matchday ON rival_person_reports (matchday_id)
  WHERE matchday_id IS NOT NULL;
CREATE INDEX idx_rival_person_reports_open ON rival_person_reports (created_at)
  WHERE status = 'open';

COMMENT ON TABLE rival_blocks IS
  'Quién bloqueó a quién en RIVAL. Sin policies ni permisos para la app: solo por funciones. No se le avisa al bloqueado.';
COMMENT ON TABLE rival_person_reports IS
  'Denuncias de RIVAL a una persona o a un nombre, con motivo cerrado. Ninguna tiene efecto automático: las resuelve el super admin.';

DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rival_blocks', 'rival_person_reports'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app', 'turnogol_worker'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
    -- El worker muestra, exporta y purga. Moderar pasa por las funciones `rival_mod_*`.
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
      EXECUTE format('GRANT SELECT, DELETE ON %I TO turnogol_worker', t);
    END IF;
  END LOOP;
END $$;

-- ─── Columnas nuevas ────────────────────────────────────────────────────────

-- TurnoGol sacó el apodo: figura como "Jugador" hasta que elija otro.
ALTER TABLE rival_player_cards ADD COLUMN nickname_removed_at timestamptz;

-- Ya se miró en el super admin: sale de la lista para revisar.
ALTER TABLE rival_search_reports ADD COLUMN reviewed_at timestamptz;

-- Elegir otro apodo (por donde sea) apaga el aviso.
CREATE FUNCTION rival_card_nickname_restored()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.nickname IS DISTINCT FROM OLD.nickname
     AND NEW.nickname_removed_at IS NOT DISTINCT FROM OLD.nickname_removed_at THEN
    NEW.nickname_removed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rival_card_nickname_restored
  BEFORE UPDATE OF nickname ON rival_player_cards
  FOR EACH ROW
  EXECUTE FUNCTION rival_card_nickname_restored();

-- ─── Helpers (sin EXECUTE para nadie) ───────────────────────────────────────

-- ¿Se bloquearon, en cualquiera de los dos sentidos?
CREATE FUNCTION rival_blocked_pair(p_a uuid, p_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM rival_blocks b
    WHERE (b.blocker_player_id = p_a AND b.blocked_player_id = p_b)
       OR (b.blocker_player_id = p_b AND b.blocked_player_id = p_a)
  )
$$;

-- Candado del par: bloquear contra postularse o aceptar se resuelve de a uno.
CREATE FUNCTION rival_block_lock(p_a uuid, p_b uuid)
RETURNS void
LANGUAGE sql
VOLATILE
SET search_path = public, pg_temp
AS $$
  SELECT pg_advisory_xact_lock(
    hashtextextended('rival_block:' || LEAST(p_a, p_b)::text || ':' || GREATEST(p_a, p_b)::text, 0))
$$;

-- Quién es la persona de una referencia, solo si quien pide la puede ver. Sin fila =
-- no existe, no la ve, es él mismo o la cuenta ya no está activa.
--   entry       = un lugar de un partido, con el link (`p_code`);
--   application = una postulación, para quien maneja el partido;
--   publisher   = quien publicó un aviso, para quien fue aceptado;
--   fijo_member = un miembro de un Fijo, para otro miembro;
--   club_member = un fichado, para otro del mismo club.
CREATE FUNCTION rival_person_ref(p_kind text, p_ref uuid, p_code text, p_actor uuid)
RETURNS TABLE (player_id uuid, matchday_id uuid)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT x.player_id, x.matchday_id
  FROM (
    SELECT e.player_id, m.id AS matchday_id
    FROM rival_matchday_entries e
    JOIN rival_matchdays m ON m.id = e.matchday_id
    WHERE p_kind = 'entry' AND e.id = p_ref AND m.invite_code = p_code
    UNION ALL
    SELECT a.player_id, q.matchday_id
    FROM rival_search_applications a
    JOIN rival_searches q ON q.id = a.search_id
    WHERE p_kind = 'application' AND a.id = p_ref
      AND (a.status = 'pending' OR a.accepted_at IS NOT NULL)
      AND rival_md_can_run(q.matchday_id, p_actor)
    UNION ALL
    SELECT q.published_by, q.matchday_id
    FROM rival_searches q
    WHERE p_kind = 'publisher' AND q.id = p_ref
      AND EXISTS (SELECT 1 FROM rival_search_applications a
                  WHERE a.search_id = q.id AND a.player_id = p_actor
                    AND a.accepted_at IS NOT NULL)
    UNION ALL
    SELECT t.player_id, NULL::uuid
    FROM rival_fijo_members t
    JOIN rival_fijo_members me
      ON me.fijo_id = t.fijo_id AND me.player_id = p_actor AND me.left_at IS NULL
    WHERE p_kind = 'fijo_member' AND t.member_id = p_ref AND t.left_at IS NULL
    UNION ALL
    SELECT t.player_id, NULL::uuid
    FROM rival_club_members t
    JOIN rival_club_members me
      ON me.club_id = t.club_id AND me.player_id = p_actor AND me.left_at IS NULL
    WHERE p_kind = 'club_member' AND t.id = p_ref AND t.left_at IS NULL
  ) x
  JOIN players p ON p.id = x.player_id AND p.status = 'active'
  WHERE x.player_id <> p_actor
$$;

-- El nombre que se denuncia (invitado, Fijo o club), solo si quien pide lo puede ver.
--   guest            = un invitado sin cuenta que anotó otro, con el link;
--   fijo             = el nombre propio de un Fijo: con el link de una fecha, o siendo miembro;
--   club_home/_away  = un club de un partido de club, con el link;
--   club             = mi club;
--   club_application = el club que se postuló, para quien maneja el partido.
CREATE FUNCTION rival_name_ref(p_kind text, p_ref uuid, p_code text, p_actor uuid)
RETURNS TABLE (target_kind text, target_id uuid, matchday_id uuid)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT 'guest', e.id, m.id
  FROM rival_matchday_entries e
  JOIN rival_matchdays m ON m.id = e.matchday_id
  WHERE p_kind = 'guest' AND e.id = p_ref AND m.invite_code = p_code
    AND e.player_id IS NULL AND e.guest_name IS NOT NULL
    AND e.added_by_player_id IS DISTINCT FROM p_actor
  UNION ALL
  SELECT 'fijo', f.id, m.id
  FROM rival_matchdays m
  JOIN rival_fijos f ON f.id = m.fijo_id AND f.name_is_custom
  WHERE p_kind = 'fijo' AND p_ref IS NULL AND m.invite_code = p_code
  UNION ALL
  SELECT 'fijo', f.id, NULL::uuid
  FROM rival_fijos f
  JOIN rival_fijo_members me
    ON me.fijo_id = f.id AND me.player_id = p_actor AND me.left_at IS NULL
  WHERE p_kind = 'fijo' AND f.id = p_ref AND f.name_is_custom
  UNION ALL
  SELECT 'club', CASE p_kind WHEN 'club_home' THEN x.home_club_id ELSE x.away_club_id END, m.id
  FROM rival_matchdays m
  JOIN rival_club_matches x ON x.matchday_id = m.id
  WHERE p_kind IN ('club_home', 'club_away') AND m.invite_code = p_code
    AND CASE p_kind WHEN 'club_home' THEN x.home_club_id ELSE x.away_club_id END IS NOT NULL
  UNION ALL
  SELECT 'club', me.club_id, NULL::uuid
  FROM rival_club_members me
  WHERE p_kind = 'club' AND me.club_id = p_ref AND me.player_id = p_actor AND me.left_at IS NULL
  UNION ALL
  SELECT 'club', a.club_id, q.matchday_id
  FROM rival_search_applications a
  JOIN rival_searches q ON q.id = a.search_id
  WHERE p_kind = 'club_application' AND a.id = p_ref AND a.club_id IS NOT NULL
    AND (a.status = 'pending' OR a.accepted_at IS NOT NULL)
    AND rival_md_can_run(q.matchday_id, p_actor)
$$;

-- "Entró por un aviso y no vino": lo puede decir quien maneja el partido, sobre alguien
-- aceptado como jugador por un aviso de ese partido y con la hora ya pasada.
CREATE FUNCTION rival_report_no_show(p_matchday uuid, p_actor uuid, p_target uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM rival_search_applications a
    JOIN rival_searches q ON q.id = a.search_id
    JOIN rival_matchdays m ON m.id = q.matchday_id
    CROSS JOIN LATERAL rival_md_booking_state(m.id) s
    WHERE q.matchday_id = p_matchday AND a.player_id = p_target
      AND a.accepted_at IS NOT NULL AND a.club_id IS NULL
      AND m.status = 'open' AND s.booking_state <> 'lost' AND s.starts_at <= now()
      AND rival_md_can_run(m.id, p_actor)
  )
$$;

-- ─── Bloquear ───────────────────────────────────────────────────────────────
-- No pide la carta ni las reglas vigentes: es para cuidarse.
CREATE FUNCTION rival_block(p_kind text, p_ref uuid, p_code text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor  uuid := rival_actor();
  v_target uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  SELECT r.player_id INTO v_target FROM rival_person_ref(p_kind, p_ref, p_code, v_actor) r;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  PERFORM rival_md_guard_removal(LEAST(v_actor, v_target));
  PERFORM rival_md_guard_removal(GREATEST(v_actor, v_target));
  IF NOT EXISTS (SELECT 1 FROM players p WHERE p.id = v_actor AND p.status = 'active') THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  PERFORM rival_block_lock(v_actor, v_target);
  -- Con los candados tomados: si la otra cuenta se borró mientras tanto, no queda colgado.
  IF NOT EXISTS (SELECT 1 FROM players p WHERE p.id = v_target AND p.status = 'active') THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  INSERT INTO rival_blocks (blocker_player_id, blocked_player_id)
  VALUES (v_actor, v_target)
  ON CONFLICT (blocker_player_id, blocked_player_id) DO NOTHING;
END;
$$;

CREATE FUNCTION rival_unblock(p_block uuid)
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
  -- Solo lo propio. Que ya no esté no es un error (doble toque).
  DELETE FROM rival_blocks WHERE id = p_block AND blocker_player_id = v_actor;
END;
$$;

-- A quién bloqueé yo, con el apodo de hoy.
CREATE FUNCTION rival_blocks_mine()
RETURNS TABLE (block_id uuid, nickname text, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT b.id, COALESCE(pc.nickname, 'Jugador'), b.created_at
  FROM rival_blocks b
  JOIN players p ON p.id = b.blocked_player_id AND p.status = 'active'
  LEFT JOIN rival_player_cards pc ON pc.player_id = b.blocked_player_id
  WHERE b.blocker_player_id = rival_actor()
  ORDER BY b.created_at DESC, b.id
$$;

-- Lo que necesita el menú de una persona. Sin fila = no la puedo ver.
CREATE FUNCTION rival_person_info(p_kind text, p_ref uuid, p_code text)
RETURNS TABLE (nickname text, block_id uuid, can_report_no_show boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(pc.nickname, 'Jugador'), b.id,
         rival_report_no_show(r.matchday_id, rival_actor(), r.player_id)
  FROM rival_person_ref(p_kind, p_ref, p_code, rival_actor()) r
  LEFT JOIN rival_player_cards pc ON pc.player_id = r.player_id
  LEFT JOIN rival_blocks b
    ON b.blocker_player_id = rival_actor() AND b.blocked_player_id = r.player_id
  WHERE rival_actor() IS NOT NULL
$$;

-- Los que entraron por un aviso a un partido que ya pasó, para quien lo maneja: al
-- ajustar quiénes vinieron su lugar se borra, y desde acá se los puede denunciar.
CREATE FUNCTION rival_search_accepted(p_code text)
RETURNS TABLE (application_id uuid, nickname text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT a.id, COALESCE(pc.nickname, 'Jugador')
  FROM rival_matchdays m
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  JOIN rival_searches q ON q.matchday_id = m.id
  JOIN rival_search_applications a
    ON a.search_id = q.id AND a.accepted_at IS NOT NULL AND a.club_id IS NULL
  JOIN players p ON p.id = a.player_id AND p.status = 'active'
  LEFT JOIN rival_player_cards pc ON pc.player_id = a.player_id
  WHERE m.invite_code = p_code AND s.starts_at <= now()
    AND rival_actor() IS NOT NULL AND rival_md_can_run(m.id, rival_actor())
    AND a.player_id <> rival_actor()
  ORDER BY a.accepted_at, a.id
$$;

-- ─── Denunciar ──────────────────────────────────────────────────────────────
-- Una persona (5 motivos) o un nombre (solo "ofende"). Hasta 5 por día argentino y
-- una por persona o nombre cada 30 días. No tiene ningún efecto: solo queda para que
-- la mire el super admin.
CREATE FUNCTION rival_person_report(p_kind text, p_ref uuid, p_code text, p_reason text)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor  uuid := rival_actor();
  v_person boolean;
  v_kind   text;
  v_target uuid;
  v_md     uuid;
  v_id     uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN (
    'aggression', 'no_show_search', 'offensive_name', 'whatsapp_spam', 'underage_suspected') THEN
    RAISE EXCEPTION 'rival_invalid_report';
  END IF;
  v_person := p_kind IN ('entry', 'application', 'publisher', 'fijo_member', 'club_member');
  IF v_person THEN
    SELECT 'player', r.player_id, r.matchday_id INTO v_kind, v_target, v_md
      FROM rival_person_ref(p_kind, p_ref, p_code, v_actor) r;
  ELSE
    SELECT r.target_kind, r.target_id, r.matchday_id INTO v_kind, v_target, v_md
      FROM rival_name_ref(p_kind, p_ref, p_code, v_actor) r;
  END IF;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  IF NOT v_person AND p_reason <> 'offensive_name' THEN
    RAISE EXCEPTION 'rival_invalid_report';
  END IF;

  IF v_person THEN
    PERFORM rival_md_guard_removal(LEAST(v_actor, v_target));
    PERFORM rival_md_guard_removal(GREATEST(v_actor, v_target));
  ELSE
    PERFORM rival_md_guard_removal(v_actor);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM players p WHERE p.id = v_actor AND p.status = 'active') THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  -- Serializa las denuncias de una misma persona: los dos topes se cuentan de a uno.
  PERFORM pg_advisory_xact_lock(hashtextextended('rival_report:' || v_actor::text, 0));
  IF v_person
     AND NOT EXISTS (SELECT 1 FROM players p WHERE p.id = v_target AND p.status = 'active') THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  IF p_reason = 'no_show_search' AND NOT rival_report_no_show(v_md, v_actor, v_target) THEN
    RAISE EXCEPTION 'rival_invalid_report';
  END IF;
  IF EXISTS (
    SELECT 1 FROM rival_person_reports r
    WHERE r.reporter_player_id = v_actor AND r.created_at > now() - interval '30 days'
      AND COALESCE(r.target_player_id, r.target_entry_id, r.target_fijo_id, r.target_club_id)
          = v_target
  ) THEN
    RAISE EXCEPTION 'rival_person_reported';
  END IF;
  IF (SELECT count(*) FROM rival_person_reports r
        WHERE r.reporter_player_id = v_actor
          AND (r.created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date
              = (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date) >= 5 THEN
    RAISE EXCEPTION 'rival_report_limit';
  END IF;

  INSERT INTO rival_person_reports (
    reporter_player_id, target_kind, target_player_id, target_entry_id, target_fijo_id,
    target_club_id, matchday_id, reason)
  VALUES (
    v_actor, v_kind,
    CASE WHEN v_kind = 'player' THEN v_target END,
    CASE WHEN v_kind = 'guest' THEN v_target END,
    CASE WHEN v_kind = 'fijo' THEN v_target END,
    CASE WHEN v_kind = 'club' THEN v_target END,
    v_md, p_reason)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- ¿TurnoGol me sacó el apodo y todavía no elegí otro?
CREATE FUNCTION rival_card_nickname_removed()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM rival_player_cards c
                 WHERE c.player_id = rival_actor() AND c.nickname_removed_at IS NOT NULL)
$$;

-- ─── Partidos de v1 (099): solo el chequeo de bloqueo ───────────────────────
-- De esos partidos, cuáles organiza alguien con quien hay un bloqueo. La app los saca
-- de la lista y corta el pedido de sumarse. Sin bloqueos no devuelve nada.
CREATE FUNCTION rival_block_v1_hidden(p_match_ids uuid[])
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT m.id FROM rival_matches m
  WHERE m.id = ANY (p_match_ids) AND rival_actor() IS NOT NULL
    AND rival_blocked_pair(rival_actor(), m.organizer_player_id)
$$;

-- Los pedidos pendientes de ese partido con los que hay un bloqueo, para quien lo
-- organiza: dejan de verse y no se pueden aceptar.
CREATE FUNCTION rival_block_v1_requests(p_match uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p.id FROM rival_participants p
  JOIN rival_matches m ON m.id = p.match_id
  WHERE p.match_id = p_match AND p.status = 'requested'
    AND m.organizer_player_id = rival_actor()
    AND rival_blocked_pair(rival_actor(), p.player_id)
$$;

-- ─── Revisar (solo el worker: el super admin) ───────────────────────────────

-- Toma las denuncias abiertas sobre eso y dice cuántas son: dos clics no actúan a la
-- vez. El worker no tiene UPDATE sobre la tabla, así que el candado también va por función.
CREATE FUNCTION rival_mod_lock(p_kind text, p_target uuid)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rows integer;
BEGIN
  -- Primero la fila de la que cuelgan las denuncias, en el orden en que la toma quien la
  -- borra: al revés se trababan contra "Me bajo" o la limpieza.
  IF p_kind = 'club' THEN
    PERFORM 1 FROM rival_clubs WHERE id = p_target FOR NO KEY UPDATE;
  ELSIF p_kind = 'fijo' THEN
    PERFORM 1 FROM rival_fijos WHERE id = p_target FOR NO KEY UPDATE;
  ELSIF p_kind = 'guest' THEN
    PERFORM 1 FROM rival_matchday_entries WHERE id = p_target FOR NO KEY UPDATE;
  END IF;
  PERFORM 1 FROM rival_person_reports r
    WHERE r.status = 'open' AND r.target_kind = p_kind
      AND COALESCE(r.target_player_id, r.target_entry_id, r.target_fijo_id, r.target_club_id)
          = p_target
    ORDER BY r.id
    FOR UPDATE;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;

-- Una medida sobre lo denunciado. La foto la saca el service (escribe `players`); acá
-- solo se anota, en las denuncias que se miraron (`p_reports`). Con `p_close`, además se
-- cierran. Cada denuncia se escribe UNA sola vez: una segunda escritura en la misma
-- transacción revalida sus FK, toma candados sobre el partido y las personas, y se traba
-- contra "Me bajo" y la baja de cuenta.
CREATE FUNCTION rival_mod_measure(p_kind text, p_target uuid, p_action text,
                                  p_reports uuid[], p_close boolean)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_before text[];
BEGIN
  IF p_action = 'nickname_removed' AND p_kind = 'player' THEN
    UPDATE rival_player_cards SET nickname = 'Jugador', nickname_removed_at = now(),
                                  updated_at = now()
      WHERE player_id = p_target;
  ELSIF p_action = 'name_removed' AND p_kind = 'guest' THEN
    -- Sin nombre se muestra "Invitado", como a los 30 días. Aunque ya haya reclamado su
    -- lugar: si el reclamo se deshace, el nombre no puede volver.
    UPDATE rival_matchday_entries SET guest_name = NULL WHERE id = p_target;
  ELSIF p_action = 'name_removed' AND p_kind IN ('fijo', 'club') THEN
    PERFORM rival_name_reset(p_kind, p_target);
  ELSIF NOT (p_action = 'photo_removed' AND p_kind = 'player') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;

  -- Al cerrar, todas quedan con todo lo que se hizo.
  SELECT COALESCE(array_agg(DISTINCT u.a), '{}') INTO v_before
    FROM rival_person_reports r, unnest(r.actions) AS u(a)
    WHERE p_close AND r.status = 'open' AND r.target_kind = p_kind AND r.id = ANY (p_reports)
      AND COALESCE(r.target_player_id, r.target_entry_id, r.target_fijo_id, r.target_club_id)
          = p_target;
  UPDATE rival_person_reports SET
    actions     = ARRAY(SELECT DISTINCT a FROM unnest(actions || v_before || p_action) AS a),
    acted_at    = now(),
    status      = CASE WHEN p_close THEN 'actioned' ELSE status END,
    resolved_at = CASE WHEN p_close THEN now() END
  WHERE status = 'open' AND target_kind = p_kind AND id = ANY (p_reports)
    AND COALESCE(target_player_id, target_entry_id, target_fijo_id, target_club_id) = p_target;
END;
$$;

-- Cierra las denuncias que se miraron (`p_reports`): con medida si se tomó alguna,
-- desestimadas si no. Una que entró después queda abierta.
CREATE FUNCTION rival_mod_close(p_kind text, p_target uuid, p_reports uuid[])
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actions text[];
  v_acted   timestamptz;
  v_rows    integer;
BEGIN
  SELECT COALESCE(array_agg(DISTINCT u.a), '{}'), max(r.acted_at)
    INTO v_actions, v_acted
    FROM rival_person_reports r
    LEFT JOIN LATERAL unnest(r.actions) AS u(a) ON true
    WHERE r.status = 'open' AND r.target_kind = p_kind AND r.id = ANY (p_reports)
      AND COALESCE(r.target_player_id, r.target_entry_id, r.target_fijo_id, r.target_club_id)
          = p_target;
  v_actions := array_remove(v_actions, NULL);
  UPDATE rival_person_reports SET
    status      = CASE WHEN cardinality(v_actions) > 0 THEN 'actioned' ELSE 'dismissed' END,
    actions     = v_actions,
    acted_at    = v_acted,
    resolved_at = now()
  WHERE status = 'open' AND target_kind = p_kind AND id = ANY (p_reports)
    AND COALESCE(target_player_id, target_entry_id, target_fijo_id, target_club_id) = p_target;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;

-- Ocultar o volver a mostrar un aviso. Mostrarlo anula las denuncias que lo ocultaron:
-- si no, la próxima lo oculta de nuevo. `p_reports` son las que se miraron: con otras sin
-- revisar no hace nada. Devuelve falso en ese caso o si el aviso no existe.
CREATE FUNCTION rival_mod_search(p_search uuid, p_hide boolean, p_reports uuid[])
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_hide IS NULL THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM 1 FROM rival_searches WHERE id = p_search FOR UPDATE;
  IF EXISTS (SELECT 1 FROM rival_search_reports r
             WHERE r.search_id = p_search AND r.reviewed_at IS NULL
               AND NOT COALESCE(r.id = ANY (p_reports), false)) THEN
    RETURN false;
  END IF;
  UPDATE rival_searches SET hidden_at = CASE WHEN p_hide THEN COALESCE(hidden_at, now()) END
    WHERE id = p_search;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE rival_search_reports SET
    reviewed_at = COALESCE(reviewed_at, now()),
    counts      = counts AND p_hide
  WHERE search_id = p_search AND (id = ANY (p_reports) OR reviewed_at IS NOT NULL);
  RETURN true;
END;
$$;

-- ─── Búsquedas con bloqueos (redefine la 142 y la 144) ──────────────────────
-- En todas cuenta quien publicó el aviso.

-- Al bloqueado se le contesta lo mismo que a quien llegó tarde.
CREATE OR REPLACE FUNCTION rival_search_apply(p_search uuid, p_role text)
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
  PERFORM rival_block_lock(v_actor, q.published_by);
  -- Al descartado, al que llegó tarde y al bloqueado se les dice lo mismo.
  IF a.status = 'rejected' OR NOT COALESCE(t.is_open, false)
     OR rival_blocked_pair(v_actor, q.published_by) THEN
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
          AND st.is_open AND NOT rival_blocked_pair(v_actor, y.published_by)) >= 5 THEN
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

CREATE OR REPLACE FUNCTION rival_search_decide(p_application uuid, p_accept boolean)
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
  -- Sin carta, cuenta inactiva, baneado en el complejo o con un bloqueo con quien
  -- publicó: no entra.
  PERFORM rival_block_lock(a.player_id, q.published_by);
  IF NOT EXISTS (SELECT 1 FROM rival_player_cards c WHERE c.player_id = a.player_id)
     OR NOT EXISTS (SELECT 1 FROM players p WHERE p.id = a.player_id AND p.status = 'active')
     OR rival_is_banned(a.player_id, m.tenant_id)
     OR rival_blocked_pair(a.player_id, q.published_by) THEN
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

-- Con un bloqueo, el aviso se ve como el que ya no tiene lugar.
CREATE OR REPLACE FUNCTION rival_search_public(p_search uuid)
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
  v_actor   uuid := rival_actor();
  q         rival_searches;
  m         rival_matchdays;
  s         record;
  t         record;
  c         rival_clubs;
  a         record;
  v_manage  boolean := false;
  v_in      boolean := false;
  v_can     boolean := false;
  v_blocked boolean := false;
BEGIN
  SELECT * INTO q FROM rival_searches WHERE id = p_search;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT * INTO m FROM rival_matchdays WHERE id = q.matchday_id;
  IF v_actor IS NOT NULL THEN
    v_manage := rival_md_can_run(m.id, v_actor);
    v_blocked := NOT v_manage AND rival_blocked_pair(v_actor, q.published_by);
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
    CASE WHEN v_blocked THEN 0 ELSE t.need_players END,
    NOT v_blocked AND t.need_goalkeeper,
    NOT v_blocked AND t.is_open,
    c.name, c.initials, c.shield, c.pattern, c.color_a, c.color_b,
    a.status, a.role, v_manage, v_in, NOT v_blocked AND v_can,
    CASE WHEN v_manage OR (a.status = 'accepted' AND v_in) THEN m.invite_code END;
END;
$$;

CREATE OR REPLACE FUNCTION rival_search_board(p_limit integer DEFAULT 50)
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
    AND NOT rival_blocked_pair(v_actor, q.published_by)
    AND tn.status::text IN ('active', 'trialing', 'canceled', 'trial_expired', 'free')
    AND tn.marketplace_visible
    AND COALESCE((tn.settings ->> 'onboarding_completed')::boolean, false)
  ORDER BY s.starts_at, q.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
END;
$$;

CREATE OR REPLACE FUNCTION rival_search_mine(p_code text)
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
         -- Los mismos que lista `rival_search_applicants`.
         (SELECT count(*)::int FROM rival_search_applications a
           WHERE a.search_id = q.id AND a.status = 'pending'
             AND NOT rival_blocked_pair(a.player_id, q.published_by))
  FROM rival_searches q
  CROSS JOIN LATERAL rival_search_state(q.id) st
  WHERE q.matchday_id = v_md AND q.closed_at IS NULL
    -- Si quien publicó ya no maneja, su aviso no cuenta: se puede publicar otro.
    AND rival_md_can_run(v_md, q.published_by)
  ORDER BY q.created_at DESC
  LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION rival_search_applicants(p_search uuid)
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
  JOIN rival_searches q ON q.id = a.search_id
  JOIN players p ON p.id = a.player_id AND p.status = 'active'
  JOIN rival_player_cards pc ON pc.player_id = a.player_id
  LEFT JOIN rival_clubs c ON c.id = a.club_id
  WHERE a.search_id = p_search AND a.status = 'pending'
    AND NOT rival_blocked_pair(a.player_id, q.published_by)
  ORDER BY a.created_at, a.id;
END;
$$;

CREATE OR REPLACE FUNCTION rival_search_contact(p_search uuid)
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
    -- Sigue en el partido, pero con un bloqueo no ve el WhatsApp.
    AND NOT rival_blocked_pair(rival_actor(), q.published_by)
    AND CASE WHEN q.rival
      THEN rival_club_match_role(m.id, rival_actor()) IS NOT DISTINCT FROM 'away'
      ELSE EXISTS (SELECT 1 FROM rival_matchday_entries e
                   WHERE e.matchday_id = m.id AND e.player_id = rival_actor())
    END
$$;

-- ─── Baja de cuenta (redefine la 142) ───────────────────────────────────────
-- Suma: los bloqueos se borran en los dos sentidos, las denuncias que hizo quedan sin
-- autor y las que recibió se borran. El resto del cuerpo es el de la 142.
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

  -- Bloqueos y denuncias.
  DELETE FROM rival_blocks WHERE blocker_player_id = p_player OR blocked_player_id = p_player;
  DELETE FROM rival_person_reports WHERE target_player_id = p_player;
  UPDATE rival_person_reports SET reporter_player_id = NULL WHERE reporter_player_id = p_player;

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
-- Las redefinidas conservan los permisos que tenían. Las nuevas: la app solo las de
-- primer nivel; `rival_mod_*` solo el worker; helpers y trigger, nadie.
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_card_nickname_restored()',
    'rival_blocked_pair(uuid, uuid)',
    'rival_block_lock(uuid, uuid)',
    'rival_person_ref(text, uuid, text, uuid)',
    'rival_name_ref(text, uuid, text, uuid)',
    'rival_report_no_show(uuid, uuid, uuid)',
    'rival_block(text, uuid, text)',
    'rival_unblock(uuid)',
    'rival_blocks_mine()',
    'rival_person_info(text, uuid, text)',
    'rival_search_accepted(text)',
    'rival_person_report(text, uuid, text, text)',
    'rival_card_nickname_removed()',
    'rival_block_v1_hidden(uuid[])',
    'rival_block_v1_requests(uuid)',
    'rival_mod_lock(text, uuid)',
    'rival_mod_measure(text, uuid, text, uuid[], boolean)',
    'rival_mod_close(text, uuid, uuid[])',
    'rival_mod_search(uuid, boolean, uuid[])'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_block(text, uuid, text)',
    'rival_unblock(uuid)',
    'rival_blocks_mine()',
    'rival_person_info(text, uuid, text)',
    'rival_search_accepted(text)',
    'rival_person_report(text, uuid, text, text)',
    'rival_card_nickname_removed()',
    'rival_block_v1_hidden(uuid[])',
    'rival_block_v1_requests(uuid)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION rival_mod_lock(text, uuid) TO turnogol_worker';
    EXECUTE 'GRANT EXECUTE ON FUNCTION rival_mod_measure(text, uuid, text, uuid[], boolean) TO turnogol_worker';
    EXECUTE 'GRANT EXECUTE ON FUNCTION rival_mod_close(text, uuid, uuid[]) TO turnogol_worker';
    EXECUTE 'GRANT EXECUTE ON FUNCTION rival_mod_search(uuid, boolean, uuid[]) TO turnogol_worker';
  END IF;
END $$;
