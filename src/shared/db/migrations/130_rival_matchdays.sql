-- 130: RIVAL Fase 1, Sprint 1 — el partido del grupo ("La cancha").
-- Decisión: docs/decisions/2026-12-11-rival-fase1-sprint1.md.
--
-- Modelo nuevo AL LADO de RIVAL v1 (migr. 099). No toca ninguna tabla, trigger
-- ni función existente: solo CREATE. Es inerte hasta que el código lo llame, y
-- el código lo llama solo con `RIVAL_V2_ALLOWLIST` cargada.
--
-- Régimen de acceso: las cinco tablas tienen RLS + FORCE SIN policies y cero
-- permisos para `turnogol_app` (como `tenant_handoffs`, migr. 128). La app llega
-- solo por las funciones `rival_md_*` / `rival_card_*` / `rival_fijos_*`,
-- SECURITY DEFINER: corren como el dueño de las tablas y son la única barrera.
-- Por eso cada función que escribe:
--   1. exige sesión de jugador (`rival_actor()`): no existe el atajo de v1
--      "sin actor = escritura de sistema";
--   2. toma primero el candado COMPARTIDO de baja de cuenta (misma clave que
--      `lockPlayerRemoval`, src/modules/relationships/player-removal-lock.ts),
--      para no cruzarse con `anonymizePlayer`, que lo toma exclusivo;
--   3. lockea la fila del partido (FOR UPDATE) antes de tocar el plantel.
-- Orden de candados, siempre el mismo: baja de cuenta → creador (solo al
-- crear) → fila del partido. Nunca se lockea una fila de `bookings` ni de
-- `players`.
--
-- El turno vinculado no se copia: hora y cancha se leen de la reserva en cada
-- lectura (`rival_md_booking_state`). Si el complejo la MUEVE, el partido
-- muestra la hora y la cancha nuevas. Si la CANCELA o la BORRA, acá no falla
-- nada: el partido pasa a "turno cancelado" (`lost`) y nadie se puede anotar,
-- pero bajarse y cancelar siguen andando.
--
-- Fuera de esta migración, y requisito ANTES de cargar `RIVAL_V2_ALLOWLIST`
-- (entrega 2): el wipe de retención por complejo, el anulado del nombre de los
-- invitados a los 30 días y la llamada a `rival_md_release_player` desde
-- `anonymizePlayer`. Mientras la lista esté vacía nadie escribe estas tablas.
--
-- Errores: `RAISE EXCEPTION 'rival_*'` (SQLSTATE P0001), igual que v1; los lee
-- `rivalErrorCode` (src/shared/db/pg-errors.ts).
--
-- Rollback manual (nada de esto lo usa v1):
--   DROP FUNCTION rival_md_release_player(uuid), rival_fijos_mine(),
--     rival_md_for_booking(uuid), rival_md_roster(text), rival_md_public(text),
--     rival_md_cancel(text), rival_md_revert_claim(text, uuid),
--     rival_md_claim_guest(text, uuid), rival_md_remove_guest(text, uuid),
--     rival_md_add_guest(text, text, text, text), rival_md_leave(text),
--     rival_md_join(text, text), rival_md_create(uuid, text, uuid, uuid,
--     timestamptz, integer, integer, text), rival_card_accept(text, text),
--     rival_md_settle(uuid), rival_md_recount(uuid), rival_md_lock(text),
--     rival_md_booking_state(uuid), rival_md_require_card(uuid),
--     rival_md_guard_removal(uuid), rival_md_generate_code();
--   DROP TABLE rival_matchday_entries, rival_matchdays, rival_fijo_members,
--     rival_fijos, rival_player_cards;

-- ─── Tablas ─────────────────────────────────────────────────────────────────

-- Lo único que RIVAL Fase 1 guarda del jugador: apodo y aceptación de las
-- reglas de RIVAL. El apodo es texto libre propio (excepción escrita en la
-- decisión del 2026-12-11), corto y sin caracteres de control.
CREATE TABLE rival_player_cards (
  player_id     uuid        PRIMARY KEY REFERENCES players(id),
  nickname      text        NOT NULL,
  accepted_at   timestamptz NOT NULL,
  terms_version text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rival_player_cards_nickname_check
    CHECK (char_length(nickname) BETWEEN 1 AND 18
           AND nickname = btrim(nickname)
           AND nickname !~ '[[:cntrl:]]'),
  CONSTRAINT rival_player_cards_terms_version_check
    CHECK (char_length(terms_version) BETWEEN 1 AND 40)
);

-- El grupo que juega siempre el mismo día y hora en el mismo complejo. El
-- nombre se deriva ("Martes 21:00 · Complejo"): no es texto libre.
CREATE TABLE rival_fijos (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            uuid        NOT NULL REFERENCES tenants(id),
  created_by_player_id uuid        NOT NULL REFERENCES players(id),
  name                 text        NOT NULL,
  weekday              smallint    NOT NULL,
  local_time           time        NOT NULL,
  archived_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rival_fijos_weekday_check CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT rival_fijos_name_check CHECK (char_length(name) BETWEEN 1 AND 160)
);
-- Un mismo creador no duplica su Fijo: volver a armarlo reusa el que tiene.
CREATE UNIQUE INDEX uq_rival_fijos_creator_slot
  ON rival_fijos (created_by_player_id, tenant_id, weekday, local_time)
  WHERE archived_at IS NULL;
CREATE INDEX idx_rival_fijos_tenant ON rival_fijos (tenant_id);

CREATE TABLE rival_fijo_members (
  fijo_id   uuid        NOT NULL REFERENCES rival_fijos(id) ON DELETE CASCADE,
  player_id uuid        NOT NULL REFERENCES players(id),
  role      text        NOT NULL DEFAULT 'member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at   timestamptz,
  PRIMARY KEY (fijo_id, player_id),
  CONSTRAINT rival_fijo_members_role_check CHECK (role IN ('member', 'admin'))
);
CREATE INDEX idx_rival_fijo_members_player ON rival_fijo_members (player_id) WHERE left_at IS NULL;

CREATE TABLE rival_matchdays (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code       text        NOT NULL,
  tenant_id         uuid        NOT NULL REFERENCES tenants(id),
  creator_player_id uuid        NOT NULL REFERENCES players(id),
  kind              text        NOT NULL,
  -- RESTRICT: el wipe de retención tiene que borrar los partidos antes que los Fijos. Un
  -- SET NULL chocaría con el CHECK de abajo (la misma trampa que anota 099).
  fijo_id           uuid        REFERENCES rival_fijos(id) ON DELETE RESTRICT,
  -- SET NULL: borrar la reserva (cancelar un fijo, retención) deja el partido
  -- como "turno cancelado"; `booking_linked` recuerda que tuvo uno.
  booking_id        uuid        REFERENCES bookings(id) ON DELETE SET NULL,
  booking_linked    boolean     NOT NULL DEFAULT false,
  starts_at         timestamptz NOT NULL,
  format            integer     NOT NULL,
  max_starters      integer     NOT NULL,
  status            text        NOT NULL DEFAULT 'open',
  starters_count    integer     NOT NULL DEFAULT 0,
  goalkeepers_count integer     NOT NULL DEFAULT 0,
  entry_seq         integer     NOT NULL DEFAULT 0,
  canceled_at       timestamptz,
  canceled_by       uuid        REFERENCES players(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rival_matchdays_code_check
    CHECK (invite_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$'),
  CONSTRAINT rival_matchdays_kind_check CHECK (kind IN ('casual', 'fijo')),
  CONSTRAINT rival_matchdays_fijo_check CHECK ((kind = 'fijo') = (fijo_id IS NOT NULL)),
  CONSTRAINT rival_matchdays_booking_check CHECK (booking_id IS NULL OR booking_linked),
  CONSTRAINT rival_matchdays_format_check CHECK (format BETWEEN 4 AND 11),
  CONSTRAINT rival_matchdays_max_check
    CHECK (max_starters BETWEEN format * 2 AND format * 2 + 4),
  CONSTRAINT rival_matchdays_status_check CHECK (status IN ('open', 'canceled')),
  CONSTRAINT rival_matchdays_canceled_check
    CHECK ((status = 'canceled') = (canceled_at IS NOT NULL)),
  CONSTRAINT rival_matchdays_starters_check
    CHECK (starters_count BETWEEN 0 AND max_starters),
  CONSTRAINT rival_matchdays_goalkeepers_check
    CHECK (goalkeepers_count BETWEEN 0 AND 2 AND goalkeepers_count <= starters_count),
  CONSTRAINT rival_matchdays_seq_check CHECK (entry_seq >= 0)
);
CREATE UNIQUE INDEX uq_rival_matchdays_code ON rival_matchdays (invite_code);
-- Un solo partido abierto por reserva y uno por fecha de un Fijo: dos altas
-- simultáneas terminan en el mismo partido.
CREATE UNIQUE INDEX uq_rival_matchdays_open_booking
  ON rival_matchdays (booking_id) WHERE status = 'open' AND booking_id IS NOT NULL;
CREATE UNIQUE INDEX uq_rival_matchdays_open_fijo_date
  ON rival_matchdays (fijo_id, starts_at) WHERE status = 'open' AND fijo_id IS NOT NULL;
CREATE INDEX idx_rival_matchdays_creator_open
  ON rival_matchdays (creator_player_id, starts_at) WHERE status = 'open';
CREATE INDEX idx_rival_matchdays_tenant ON rival_matchdays (tenant_id);
CREATE INDEX idx_rival_matchdays_fijo ON rival_matchdays (fijo_id) WHERE fijo_id IS NOT NULL;

-- Una fila por lugar en el partido. `origin` no cambia nunca:
--   self  = el jugador se anotó él mismo (player_id siempre presente);
--   guest = lo anotó otro (added_by_player_id). Mientras nadie lo reclama,
--           player_id es NULL y se muestra guest_name. Al reclamarlo, la misma
--           fila pasa a tener player_id: conserva lugar, orden y rol.
-- Bajarse borra la fila: no queda registro de quién se bajó (lo negativo no
-- existe, blueprint §0.3).
CREATE TABLE rival_matchday_entries (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  matchday_id        uuid        NOT NULL REFERENCES rival_matchdays(id) ON DELETE CASCADE,
  origin             text        NOT NULL,
  player_id          uuid        REFERENCES players(id),
  added_by_player_id uuid        REFERENCES players(id),
  guest_name         text,
  guest_relation     text,
  claimed_at         timestamptz,
  role               text        NOT NULL,
  status             text        NOT NULL,
  queue_seq          integer     NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rival_md_entries_origin_check CHECK (origin IN ('self', 'guest')),
  CONSTRAINT rival_md_entries_role_check CHECK (role IN ('field', 'goalkeeper')),
  CONSTRAINT rival_md_entries_status_check CHECK (status IN ('starter', 'bench')),
  CONSTRAINT rival_md_entries_self_shape CHECK (
    origin <> 'self' OR (
      player_id IS NOT NULL AND added_by_player_id IS NULL AND guest_name IS NULL
      AND guest_relation IS NULL AND claimed_at IS NULL
    )
  ),
  -- El nombre del invitado se anulará a los 30 días del partido (retención), así
  -- que puede quedar NULL; mientras existe, es corto y sin caracteres de control.
  CONSTRAINT rival_md_entries_guest_shape CHECK (
    origin <> 'guest' OR (
      guest_relation IN ('friend', 'family', 'teammate', 'guest')
      AND (player_id IS NULL) = (claimed_at IS NULL)
    )
  ),
  CONSTRAINT rival_md_entries_guest_name_check CHECK (
    guest_name IS NULL OR (
      char_length(guest_name) BETWEEN 1 AND 18
      AND guest_name = btrim(guest_name)
      AND guest_name !~ '[[:cntrl:]]'
    )
  ),
  CONSTRAINT rival_md_entries_seq_check CHECK (queue_seq >= 1)
);
CREATE UNIQUE INDEX uq_rival_md_entries_player
  ON rival_matchday_entries (matchday_id, player_id) WHERE player_id IS NOT NULL;
CREATE UNIQUE INDEX uq_rival_md_entries_seq ON rival_matchday_entries (matchday_id, queue_seq);
CREATE INDEX idx_rival_md_entries_player ON rival_matchday_entries (player_id) WHERE player_id IS NOT NULL;
CREATE INDEX idx_rival_md_entries_added_by
  ON rival_matchday_entries (added_by_player_id) WHERE added_by_player_id IS NOT NULL;

COMMENT ON TABLE rival_matchdays IS
  'Partido de RIVAL Fase 1 (La cancha). Sin policies ni permisos para la app: se lee y escribe solo por las funciones rival_md_*. Hora y cancha vigentes salen de la reserva vinculada en cada lectura.';
COMMENT ON TABLE rival_matchday_entries IS
  'Lugares del partido: titulares y banco, propios (self) o invitados (guest). Bajarse borra la fila.';
COMMENT ON TABLE rival_fijos IS 'Grupo que juega siempre el mismo día y hora en un complejo. Nombre derivado, no texto libre.';
COMMENT ON TABLE rival_player_cards IS 'Apodo y aceptación de las reglas de RIVAL Fase 1. accepted_at lo escribe solo rival_card_accept.';

-- ─── Acceso: deny-all para la app ───────────────────────────────────────────
DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'rival_player_cards', 'rival_fijos', 'rival_fijo_members',
    'rival_matchdays', 'rival_matchday_entries'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    -- 037 da CRUD por default a turnogol_app en toda tabla nueva: se le saca.
    EXECUTE format('REVOKE ALL ON %I FROM turnogol_app', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO turnogol_worker', t);
    END IF;
  END LOOP;
END $$;

-- ─── Helpers internos (sin EXECUTE para nadie: los llaman las funciones) ────

-- 12 símbolos del mismo alfabeto que v1 (sin I/L/O/0/1). v1 usa 10: el largo
-- distingue un link del otro sin tocar nada de v1.
CREATE FUNCTION rival_md_generate_code()
RETURNS text
LANGUAGE sql
VOLATILE
SET search_path = public, pg_temp
AS $$
  SELECT rival_generate_invite_code() || substr(rival_generate_invite_code(), 1, 2)
$$;

-- Candado compartido de baja de cuenta: la misma clave que lockPlayerRemoval.
CREATE FUNCTION rival_md_guard_removal(p_player uuid)
RETURNS void
LANGUAGE sql
VOLATILE
SET search_path = public, pg_temp
AS $$
  SELECT pg_advisory_xact_lock_shared(hashtextextended('player-removal:' || p_player::text, 0))
$$;

-- Sin apodo y aceptación de las reglas no se escribe nada en RIVAL Fase 1.
CREATE FUNCTION rival_md_require_card(p_player uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM rival_player_cards WHERE player_id = p_player) THEN
    RAISE EXCEPTION 'rival_welcome_required';
  END IF;
  -- Una cuenta baneada o dada de baja no escribe, aunque le haya quedado carta.
  IF NOT EXISTS (SELECT 1 FROM players WHERE id = p_player AND status = 'active') THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
END;
$$;

-- Estado vigente del turno vinculado:
--   verified = reserva viva (confirmada o jugada): hora y cancha salen de ella;
--   lost     = tuvo reserva y ya no (cancelada, vencida, ausente o borrada);
--   unlinked = se armó sin reserva.
CREATE FUNCTION rival_md_booking_state(p_matchday uuid)
RETURNS TABLE (booking_state text, starts_at timestamptz, court_name text)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT
    CASE
      WHEN NOT m.booking_linked THEN 'unlinked'
      WHEN b.id IS NOT NULL AND b.status IN ('confirmed', 'completed') THEN 'verified'
      ELSE 'lost'
    END,
    CASE WHEN b.id IS NOT NULL AND b.status IN ('confirmed', 'completed')
         THEN b.starts_at ELSE m.starts_at END,
    CASE WHEN b.id IS NOT NULL AND b.status IN ('confirmed', 'completed')
         THEN c.name ELSE NULL END
  FROM rival_matchdays m
  LEFT JOIN bookings b ON b.id = m.booking_id
  LEFT JOIN courts c ON c.id = b.court_id
  WHERE m.id = p_matchday
$$;

-- La fila del partido, lockeada. Todo camino que toca el plantel pasa por acá.
CREATE FUNCTION rival_md_lock(p_code text)
RETURNS rival_matchdays
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  m rival_matchdays;
BEGIN
  SELECT * INTO m FROM rival_matchdays WHERE invite_code = p_code FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  RETURN m;
END;
$$;

-- Recuento entero (no ±1). Si algo se pasa del cupo, el CHECK aborta la
-- transacción entera: es el último candado.
CREATE FUNCTION rival_md_recount(p_matchday uuid)
RETURNS void
LANGUAGE sql
VOLATILE
SET search_path = public, pg_temp
AS $$
  UPDATE rival_matchdays m SET
    starters_count = (
      SELECT count(*) FROM rival_matchday_entries e
      WHERE e.matchday_id = m.id AND e.status = 'starter'
    ),
    goalkeepers_count = (
      SELECT count(*) FROM rival_matchday_entries e
      WHERE e.matchday_id = m.id AND e.status = 'starter' AND e.role = 'goalkeeper'
    )
  WHERE m.id = p_matchday
$$;

-- Ascenso del banco: sube suplentes en orden de llegada HASTA LLENAR los
-- lugares libres (una baja con invitados libera más de un lugar). Saltea a los
-- baneados. Un arquero que sube con los dos arcos ocupados entra como jugador.
-- Se llama con la fila del partido ya lockeada; devuelve a los que subieron.
CREATE FUNCTION rival_md_settle(p_matchday uuid)
RETURNS TABLE (entry_id uuid, player_id uuid)
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  m       rival_matchdays;
  v_free  integer;
  v_gk    integer;
  e       record;
BEGIN
  SELECT * INTO m FROM rival_matchdays WHERE id = p_matchday;
  IF m.status <> 'open' THEN
    RETURN;
  END IF;
  SELECT count(*) FILTER (WHERE x.status = 'starter'),
         count(*) FILTER (WHERE x.status = 'starter' AND x.role = 'goalkeeper')
    INTO v_free, v_gk
    FROM rival_matchday_entries x WHERE x.matchday_id = p_matchday;
  v_free := m.max_starters - v_free;

  FOR e IN
    SELECT x.id, x.player_id, x.role
    FROM rival_matchday_entries x
    WHERE x.matchday_id = p_matchday AND x.status = 'bench'
    ORDER BY x.queue_seq
  LOOP
    EXIT WHEN v_free <= 0;
    CONTINUE WHEN e.player_id IS NOT NULL AND rival_is_banned(e.player_id, m.tenant_id);
    IF e.role = 'goalkeeper' AND v_gk >= 2 THEN
      UPDATE rival_matchday_entries SET status = 'starter', role = 'field' WHERE id = e.id;
    ELSE
      UPDATE rival_matchday_entries SET status = 'starter' WHERE id = e.id;
      IF e.role = 'goalkeeper' THEN
        v_gk := v_gk + 1;
      END IF;
    END IF;
    v_free := v_free - 1;
    entry_id := e.id;
    player_id := e.player_id;
    RETURN NEXT;
  END LOOP;
END;
$$;

-- ─── Carta: apodo + aceptación ──────────────────────────────────────────────
-- accepted_at se escribe al aceptar por primera vez y solo cambia si se acepta
-- una versión NUEVA de las reglas. Cambiar el apodo no toca la aceptación.
CREATE FUNCTION rival_card_accept(p_nickname text, p_terms_version text)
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
  PERFORM rival_md_guard_removal(v_actor);
  IF NOT EXISTS (SELECT 1 FROM players WHERE id = v_actor AND status = 'active') THEN
    RAISE EXCEPTION 'rival_banned';
  END IF;
  INSERT INTO rival_player_cards AS c (player_id, nickname, accepted_at, terms_version)
  VALUES (v_actor, btrim(p_nickname), now(), p_terms_version)
  ON CONFLICT (player_id) DO UPDATE SET
    nickname      = EXCLUDED.nickname,
    accepted_at   = CASE WHEN c.terms_version = EXCLUDED.terms_version
                         THEN c.accepted_at ELSE now() END,
    terms_version = EXCLUDED.terms_version,
    updated_at    = now();
END;
$$;

-- ─── Armar partido ──────────────────────────────────────────────────────────
-- p_kind:        'casual' | 'fijo'.
-- p_fijo_id:     Fijo existente (hay que ser miembro activo); NULL con 'fijo'
--                crea uno nuevo (o reusa el propio del mismo día y hora).
-- p_booking_id:  reserva propia, confirmada y futura. Con reserva, hora y
--                formato salen de ella y se ignoran p_starts_at / p_format.
-- p_creator_role: 'field' | 'goalkeeper' | 'none' (el organizador no juega).
-- Quién puede armar (lista de emails) lo decide la capa TS antes de llamar:
-- la base no conoce los emails. Lo que sí impone acá: que un Fijo ajeno no se
-- use (rival_fijo_forbidden).
-- Si la reserva o la fecha del Fijo ya tienen partido abierto, lo devuelve
-- con created = false.
CREATE FUNCTION rival_md_create(
  p_tenant_id    uuid,
  p_kind         text,
  p_fijo_id      uuid,
  p_booking_id   uuid,
  p_starts_at    timestamptz,
  p_format       integer,
  p_max_starters integer,
  p_creator_role text
)
RETURNS TABLE (matchday_id uuid, invite_code text, created boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor    uuid := rival_actor();
  v_starts   timestamptz := p_starts_at;
  v_format   integer := p_format;
  v_fijo     uuid := p_fijo_id;
  v_booking  record;
  v_local    timestamp;
  v_tenant   text;
  v_id       uuid;
  v_code     text;
  v_active   integer;
  v_days     constant text[] := ARRAY['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_kind NOT IN ('casual', 'fijo') OR p_creator_role NOT IN ('field', 'goalkeeper', 'none') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF p_kind = 'casual' AND p_fijo_id IS NOT NULL THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;

  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  -- Que el complejo exista; si es visible al público lo valida la capa TS
  -- (publicTenantVisibilityConds), igual que v1.
  SELECT t.name INTO v_tenant FROM tenants t WHERE t.id = p_tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_tenant_unavailable';
  END IF;
  IF rival_is_banned(v_actor, p_tenant_id) THEN
    RAISE EXCEPTION 'rival_banned';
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
    -- Convivencia con v1: una reserva, un solo partido.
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
  IF p_max_starters IS NULL OR p_max_starters NOT BETWEEN v_format * 2 AND v_format * 2 + 4 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;

  -- Serializa las altas del mismo creador (tope de activos y reuso).
  PERFORM pg_advisory_xact_lock(hashtextextended('rival_md_org:' || v_actor::text, 0));

  IF p_kind = 'fijo' THEN
    IF v_fijo IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM rival_fijos f
        JOIN rival_fijo_members fm ON fm.fijo_id = f.id
        WHERE f.id = v_fijo AND f.tenant_id = p_tenant_id AND f.archived_at IS NULL
          AND fm.player_id = v_actor AND fm.left_at IS NULL
      ) THEN
        RAISE EXCEPTION 'rival_fijo_forbidden';
      END IF;
    ELSE
      v_local := date_trunc('minute', v_starts AT TIME ZONE 'America/Argentina/Buenos_Aires');
      INSERT INTO rival_fijos (tenant_id, created_by_player_id, name, weekday, local_time)
      VALUES (
        p_tenant_id, v_actor,
        left(v_days[extract(isodow FROM v_local)::int] || ' ' || to_char(v_local, 'HH24:MI')
             || ' · ' || v_tenant, 160),
        extract(isodow FROM v_local)::smallint,
        v_local::time
      )
      ON CONFLICT (created_by_player_id, tenant_id, weekday, local_time)
        WHERE archived_at IS NULL
      DO NOTHING
      RETURNING id INTO v_fijo;
      IF v_fijo IS NULL THEN
        SELECT f.id INTO v_fijo FROM rival_fijos f
          WHERE f.created_by_player_id = v_actor AND f.tenant_id = p_tenant_id
            AND f.weekday = extract(isodow FROM v_local)::smallint
            AND f.local_time = v_local::time AND f.archived_at IS NULL;
      END IF;
      INSERT INTO rival_fijo_members (fijo_id, player_id, role)
      VALUES (v_fijo, v_actor, 'admin')
      ON CONFLICT (fijo_id, player_id) DO UPDATE SET left_at = NULL, role = 'admin';
    END IF;
  END IF;

  -- ¿Ya hay partido abierto para esta reserva o esta fecha del Fijo?
  SELECT m.id, m.invite_code INTO v_id, v_code
    FROM rival_matchdays m
    WHERE m.status = 'open'
      AND ((p_booking_id IS NOT NULL AND m.booking_id = p_booking_id)
        OR (v_fijo IS NOT NULL AND m.fijo_id = v_fijo AND m.starts_at = v_starts));
  IF FOUND THEN
    RETURN QUERY SELECT v_id, v_code, false;
    RETURN;
  END IF;

  SELECT count(*) INTO v_active
    FROM rival_matchdays m
    WHERE m.creator_player_id = v_actor AND m.status = 'open' AND m.starts_at > now();
  IF v_active >= 3 THEN
    RAISE EXCEPTION 'rival_limit_active';
  END IF;

  INSERT INTO rival_matchdays (
    invite_code, tenant_id, creator_player_id, kind, fijo_id, booking_id, booking_linked,
    starts_at, format, max_starters
  ) VALUES (
    rival_md_generate_code(), p_tenant_id, v_actor, p_kind, v_fijo, p_booking_id,
    p_booking_id IS NOT NULL, v_starts, v_format, p_max_starters
  )
  ON CONFLICT DO NOTHING
  RETURNING id, rival_matchdays.invite_code INTO v_id, v_code;

  IF v_id IS NULL THEN
    -- Otro miembro del Fijo armó la misma fecha en paralelo: se devuelve ese.
    SELECT m.id, m.invite_code INTO v_id, v_code
      FROM rival_matchdays m
      WHERE m.status = 'open'
        AND ((p_booking_id IS NOT NULL AND m.booking_id = p_booking_id)
          OR (v_fijo IS NOT NULL AND m.fijo_id = v_fijo AND m.starts_at = v_starts));
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'rival_conflict';
    END IF;
    RETURN QUERY SELECT v_id, v_code, false;
    RETURN;
  END IF;

  IF p_creator_role <> 'none' THEN
    UPDATE rival_matchdays SET entry_seq = 1 WHERE id = v_id;
    INSERT INTO rival_matchday_entries (matchday_id, origin, player_id, role, status, queue_seq)
    VALUES (v_id, 'self', v_actor, p_creator_role, 'starter', 1);
    PERFORM rival_md_recount(v_id);
  END IF;

  RETURN QUERY SELECT v_id, v_code, true;
END;
$$;

-- ─── Voy ────────────────────────────────────────────────────────────────────
-- Titular si hay lugar; si no, al banco. Con p_role = 'goalkeeper' y los dos
-- arcos ocupados: rival_gk_full (el jugador elige si va de jugador). Anotarse
-- en un partido de Fijo lo suma al Fijo.
CREATE FUNCTION rival_md_join(p_code text, p_role text)
RETURNS TABLE (entry_id uuid, status text, joined boolean)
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
  IF p_role NOT IN ('field', 'goalkeeper') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  m := rival_md_lock(p_code);

  SELECT x.id, x.status INTO v_id, v_st
    FROM rival_matchday_entries x WHERE x.matchday_id = m.id AND x.player_id = v_actor;
  IF FOUND THEN
    RETURN QUERY SELECT v_id, v_st, false;
    RETURN;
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
  INSERT INTO rival_matchday_entries (matchday_id, origin, player_id, role, status, queue_seq)
  VALUES (m.id, 'self', v_actor, p_role, v_st, m.entry_seq)
  RETURNING id INTO v_id;

  IF m.fijo_id IS NOT NULL THEN
    INSERT INTO rival_fijo_members (fijo_id, player_id)
    VALUES (m.fijo_id, v_actor)
    ON CONFLICT (fijo_id, player_id) DO UPDATE SET left_at = NULL;
  END IF;

  PERFORM rival_md_recount(m.id);
  RETURN QUERY SELECT v_id, v_st, true;
END;
$$;

-- ─── Me bajo ────────────────────────────────────────────────────────────────
-- Borra la entrada propia y la de los invitados que anoté y nadie reclamó; los
-- que reclamaron su lugar quedan, sin anfitrión. Sube gente del banco hasta
-- llenar. Devuelve a los que subieron (para la hoja "Subió X" y el mail).
CREATE FUNCTION rival_md_leave(p_code text)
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
        OR (x.origin = 'guest' AND x.added_by_player_id = v_actor AND x.player_id IS NULL));
  UPDATE rival_matchday_entries x SET added_by_player_id = NULL
    WHERE x.matchday_id = m.id AND x.added_by_player_id = v_actor;

  RETURN QUERY SELECT * FROM rival_md_settle(m.id);
  PERFORM rival_md_recount(m.id);
END;
$$;

-- ─── Invitados ──────────────────────────────────────────────────────────────
-- Solo quien ya está anotado. Hasta 3 por persona. Quien anota declara que el
-- invitado es mayor de 18 y está avisado (lo muestra la pantalla).
CREATE FUNCTION rival_md_add_guest(p_code text, p_name text, p_relation text, p_role text)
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
      WHERE x.matchday_id = m.id AND x.added_by_player_id = v_actor) >= 3 THEN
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

-- Saca a un invitado sin reclamar: su anfitrión o quien gestiona el partido.
CREATE FUNCTION rival_md_remove_guest(p_code text, p_entry uuid)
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
  IF g.added_by_player_id IS DISTINCT FROM v_actor AND NOT (
    m.creator_player_id = v_actor
    OR EXISTS (SELECT 1 FROM rival_fijo_members fm
               WHERE fm.fijo_id = m.fijo_id AND fm.player_id = v_actor
                 AND fm.role = 'admin' AND fm.left_at IS NULL)
  ) THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;

  DELETE FROM rival_matchday_entries WHERE id = g.id;
  RETURN QUERY SELECT * FROM rival_md_settle(m.id);
  PERFORM rival_md_recount(m.id);
END;
$$;

-- "Reclamar mi lugar": el invitado entra con su cuenta y se queda con la misma
-- fila (lugar, orden y rol).
CREATE FUNCTION rival_md_claim_guest(p_code text, p_entry uuid)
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
  g       record;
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

  SELECT x.id, x.origin, x.player_id, x.status INTO g
    FROM rival_matchday_entries x WHERE x.id = p_entry AND x.matchday_id = m.id;
  IF NOT FOUND OR g.origin <> 'guest' THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  IF g.player_id IS NOT NULL THEN
    RAISE EXCEPTION 'rival_guest_taken';
  END IF;
  IF EXISTS (
    SELECT 1 FROM rival_matchday_entries x WHERE x.matchday_id = m.id AND x.player_id = v_actor
  ) THEN
    RAISE EXCEPTION 'rival_already_in';
  END IF;

  UPDATE rival_matchday_entries SET player_id = v_actor, claimed_at = now() WHERE id = g.id;

  IF m.fijo_id IS NOT NULL THEN
    INSERT INTO rival_fijo_members (fijo_id, player_id)
    VALUES (m.fijo_id, v_actor)
    ON CONFLICT (fijo_id, player_id) DO UPDATE SET left_at = NULL;
  END IF;

  RETURN QUERY SELECT g.id, g.status;
END;
$$;

-- "Revertir a invitado": el anfitrión o quien gestiona deshace un reclamo
-- equivocado. Si el anfitrión ya no está en el partido, el lugar se libera.
CREATE FUNCTION rival_md_revert_claim(p_code text, p_entry uuid)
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
  IF g.added_by_player_id IS DISTINCT FROM v_actor AND NOT (
    m.creator_player_id = v_actor
    OR EXISTS (SELECT 1 FROM rival_fijo_members fm
               WHERE fm.fijo_id = m.fijo_id AND fm.player_id = v_actor
                 AND fm.role = 'admin' AND fm.left_at IS NULL)
  ) THEN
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

-- ─── Cancelar partido ───────────────────────────────────────────────────────
-- El creador o el admin del Fijo. Anda aunque el turno se haya caído.
CREATE FUNCTION rival_md_cancel(p_code text)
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
  IF NOT (
    m.creator_player_id = v_actor
    OR EXISTS (SELECT 1 FROM rival_fijo_members fm
               WHERE fm.fijo_id = m.fijo_id AND fm.player_id = v_actor
                 AND fm.role = 'admin' AND fm.left_at IS NULL)
  ) THEN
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

-- ─── Lecturas ───────────────────────────────────────────────────────────────
-- Sin sesión: complejo, cancha y hora vigentes, cupo y banco. CERO personas.
-- Con sesión suma qué es uno en el partido (my_status) y si lo gestiona.
CREATE FUNCTION rival_md_public(p_code text)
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
         m.status, s.booking_state, m.kind, f.name,
         me.status, me.role,
         COALESCE(rival_actor() IS NOT NULL AND (
           m.creator_player_id = rival_actor()
           OR EXISTS (SELECT 1 FROM rival_fijo_members fm
                      WHERE fm.fijo_id = m.fijo_id AND fm.player_id = rival_actor()
                        AND fm.role = 'admin' AND fm.left_at IS NULL)
         ), false)
  FROM rival_matchdays m
  JOIN tenants t ON t.id = m.tenant_id
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  LEFT JOIN rival_fijos f ON f.id = m.fijo_id
  LEFT JOIN rival_matchday_entries me
    ON me.matchday_id = m.id AND me.player_id = rival_actor()
  WHERE m.invite_code = p_code
$$;

-- Con sesión: el plantel con apodo y foto, y qué puede hacer uno con cada
-- ficha. Nunca devuelve player_id, email, teléfono ni posición.
CREATE FUNCTION rival_md_roster(p_code text)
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
  v_manage := m.creator_player_id = v_actor OR EXISTS (
    SELECT 1 FROM rival_fijo_members fm
    WHERE fm.fijo_id = m.fijo_id AND fm.player_id = v_actor
      AND fm.role = 'admin' AND fm.left_at IS NULL
  );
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

-- El partido de una reserva PROPIA (para la reserva confirmada). Busca en el
-- modelo nuevo y en v1: una reserva tiene un solo partido.
CREATE FUNCTION rival_md_for_booking(p_booking_id uuid)
RETURNS TABLE (source text, invite_code text, starters_count integer, max_starters integer)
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
  IF NOT EXISTS (SELECT 1 FROM bookings b WHERE b.id = p_booking_id AND b.player_id = v_actor) THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT 'matchday'::text, m.invite_code, m.starters_count, m.max_starters
    FROM rival_matchdays m
    WHERE m.booking_id = p_booking_id AND m.status = 'open'
    UNION ALL
    SELECT 'v1'::text, rm.invite_code, rm.confirmed_count, rm.capacity
    FROM rival_matches rm
    WHERE rm.booking_id = p_booking_id AND rm.status = 'open'
      AND rm.organizer_player_id = v_actor
    LIMIT 1;
END;
$$;

-- Mis Fijos activos (para armar la próxima fecha).
CREATE FUNCTION rival_fijos_mine()
RETURNS TABLE (
  fijo_id     uuid,
  tenant_id   uuid,
  tenant_name text,
  name        text,
  weekday     smallint,
  local_time  time,
  role        text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT f.id, f.tenant_id, t.name, f.name, f.weekday, f.local_time, fm.role
  FROM rival_fijo_members fm
  JOIN rival_fijos f ON f.id = fm.fijo_id
  JOIN tenants t ON t.id = f.tenant_id
  WHERE fm.player_id = rival_actor() AND fm.left_at IS NULL AND f.archived_at IS NULL
  ORDER BY f.weekday, f.local_time
$$;

-- ─── Sistema: baja de cuenta (solo el worker) ───────────────────────────────
-- La llama anonymizePlayer dentro de su transacción, con el candado de baja
-- EXCLUSIVO ya tomado. Baja al jugador de todo partido (y a sus invitados sin
-- reclamar), cancela los partidos abiertos que creó, cierra sus membresías
-- (el admin de un Fijo pasa al miembro activo más antiguo) y borra su carta.
CREATE FUNCTION rival_md_release_player(p_player uuid)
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
  -- Todos los partidos que se van a tocar, lockeados en orden de id ANTES de
  -- escribir: dos bajas simultáneas (cada uno anotado en el partido del otro)
  -- no se cruzan.
  PERFORM 1 FROM rival_matchdays m
    WHERE m.id IN (
      SELECT id FROM rival_matchdays WHERE creator_player_id = p_player AND status = 'open'
      UNION
      SELECT x.matchday_id FROM rival_matchday_entries x
      WHERE x.player_id = p_player OR x.added_by_player_id = p_player
    )
    ORDER BY m.id
    FOR UPDATE;

  UPDATE rival_matchdays
    SET status = 'canceled', canceled_at = now(), canceled_by = NULL
    WHERE creator_player_id = p_player AND status = 'open';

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
    PERFORM rival_md_settle(v_md);
    PERFORM rival_md_recount(v_md);
  END LOOP;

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
END;
$$;

-- ─── Grants de funciones ────────────────────────────────────────────────────
-- Todo REVOKE de PUBLIC/anon/authenticated (patrón 056/080/099). La app recibe
-- solo las de primer nivel; los helpers no tienen EXECUTE para nadie (los
-- invoca el dueño desde las funciones DEFINER). La baja de cuenta, solo el
-- worker.
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_md_generate_code()',
    'rival_md_guard_removal(uuid)',
    'rival_md_require_card(uuid)',
    'rival_md_booking_state(uuid)',
    'rival_md_lock(text)',
    'rival_md_recount(uuid)',
    'rival_md_settle(uuid)',
    'rival_card_accept(text, text)',
    'rival_md_create(uuid, text, uuid, uuid, timestamptz, integer, integer, text)',
    'rival_md_join(text, text)',
    'rival_md_leave(text)',
    'rival_md_add_guest(text, text, text, text)',
    'rival_md_remove_guest(text, uuid)',
    'rival_md_claim_guest(text, uuid)',
    'rival_md_revert_claim(text, uuid)',
    'rival_md_cancel(text)',
    'rival_md_public(text)',
    'rival_md_roster(text)',
    'rival_md_for_booking(uuid)',
    'rival_fijos_mine()',
    'rival_md_release_player(uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_card_accept(text, text)',
    'rival_md_create(uuid, text, uuid, uuid, timestamptz, integer, integer, text)',
    'rival_md_join(text, text)',
    'rival_md_leave(text)',
    'rival_md_add_guest(text, text, text, text)',
    'rival_md_remove_guest(text, uuid)',
    'rival_md_claim_guest(text, uuid)',
    'rival_md_revert_claim(text, uuid)',
    'rival_md_cancel(text)',
    'rival_md_public(text)',
    'rival_md_roster(text)',
    'rival_md_for_booking(uuid)',
    'rival_fijos_mine()'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION rival_md_release_player(uuid) TO turnogol_worker';
    EXECUTE 'GRANT EXECUTE ON FUNCTION rival_md_public(text) TO turnogol_worker';
  END IF;
END $$;
