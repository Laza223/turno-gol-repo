-- RIVAL: "Armar en otro horario" en un Fijo (sigue a la 137).
-- Suma una columna y redefine dos funciones; no toca datos ni permisos.
--
-- 1. rival_matchdays.off_slot: la fecha se armó fuera del día y la hora del grupo.
-- 2. rival_md_create: con la fecha nueva a cualquier día y hora, cierra las
--    fechas del Fijo sin turno de esa semana y no solo la de la misma hora.
-- 3. rival_md_grid_search: una fecha fuera de horario no es origen de la cadena
--    del turno fijo de la semana siguiente.

-- Se decide al armar: si después cambian el día u hora del Fijo, las fechas
-- viejas siguen contando como del grupo.
ALTER TABLE rival_matchdays ADD COLUMN off_slot boolean NOT NULL DEFAULT false;

-- ─── Armar partido (redefine la 137) ────────────────────────────────────────
CREATE OR REPLACE FUNCTION rival_md_create(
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
  v_weekday  smallint;
  v_tenant   text;
  v_id       uuid;
  v_code     text;
  v_active   integer;
  v_off_slot boolean := false;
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
      PERFORM 1 FROM rival_fijos f
        WHERE f.id = v_fijo AND f.tenant_id = p_tenant_id AND f.archived_at IS NULL
        FOR NO KEY UPDATE;
      IF NOT FOUND OR NOT EXISTS (
        SELECT 1 FROM rival_fijo_members fm
        WHERE fm.fijo_id = v_fijo AND fm.player_id = v_actor AND fm.left_at IS NULL
      ) THEN
        RAISE EXCEPTION 'rival_fijo_forbidden';
      END IF;
    ELSE
      v_local := date_trunc('minute', v_starts AT TIME ZONE 'America/Argentina/Buenos_Aires');
      v_weekday := extract(isodow FROM v_local)::smallint;
      SELECT f.id INTO v_fijo FROM rival_fijos f
        WHERE f.created_by_player_id = v_actor AND f.tenant_id = p_tenant_id
          AND f.weekday = v_weekday AND f.local_time = v_local::time
          AND f.archived_at IS NULL AND f.creator_left_at IS NULL
        FOR NO KEY UPDATE;
      IF v_fijo IS NULL THEN
        INSERT INTO rival_fijos (tenant_id, created_by_player_id, name, weekday, local_time)
        VALUES (
          p_tenant_id, v_actor,
          rival_fijo_auto_name(v_weekday, v_local::time, v_tenant),
          v_weekday, v_local::time
        )
        ON CONFLICT (created_by_player_id, tenant_id, weekday, local_time)
          WHERE archived_at IS NULL AND creator_left_at IS NULL
        DO NOTHING
        RETURNING id INTO v_fijo;
        IF v_fijo IS NULL THEN
          RAISE EXCEPTION 'rival_conflict';
        END IF;
        INSERT INTO rival_fijo_members (fijo_id, player_id, role)
        VALUES (v_fijo, v_actor, 'admin');
      END IF;
    END IF;
  END IF;

  -- La fecha del Fijo que se quedó sin turno no frena a la nueva: se cierran acá
  -- las que todavía no pasaron de la misma semana (lunes a domingo, hora
  -- argentina) y la que ocupaba ese mismo horario, aunque el turno se haya pasado
  -- a otra semana antes de caerse. Solo las que quien arma puede gestionar y sin
  -- resultado cargado. Una ya jugada no se toca: se puede volver a vincular.
  IF v_fijo IS NOT NULL THEN
    SELECT extract(isodow FROM v_starts AT TIME ZONE 'America/Argentina/Buenos_Aires') <> f.weekday
        OR date_trunc('minute', v_starts AT TIME ZONE 'America/Argentina/Buenos_Aires')::time
          <> f.local_time
      INTO v_off_slot
      FROM rival_fijos f WHERE f.id = v_fijo;
    -- Primero el candado, en orden de id: si otro le está vinculando un turno,
    -- se lo vuelve a mirar después.
    PERFORM 1 FROM rival_matchdays m
      WHERE m.status = 'open' AND m.fijo_id = v_fijo
      ORDER BY m.id
      FOR UPDATE;
    UPDATE rival_matchdays m
      SET status = 'canceled', canceled_at = now(), canceled_by = v_actor
      WHERE m.status = 'open' AND m.fijo_id = v_fijo
        AND rival_md_can_manage(m.id, v_actor)
        AND NOT EXISTS (SELECT 1 FROM rival_matchday_results r WHERE r.matchday_id = m.id)
        AND EXISTS (
          SELECT 1 FROM rival_md_booking_state(m.id) s
          WHERE s.booking_state = 'lost'
            AND (m.starts_at = v_starts
              OR (s.starts_at > now()
                AND date_trunc('week', s.starts_at AT TIME ZONE 'America/Argentina/Buenos_Aires')
                  = date_trunc('week', v_starts AT TIME ZONE 'America/Argentina/Buenos_Aires'))));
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
    starts_at, format, max_starters, off_slot
  ) VALUES (
    rival_md_generate_code(), p_tenant_id, v_actor, p_kind, v_fijo, p_booking_id,
    p_booking_id IS NOT NULL, v_starts, v_format, p_max_starters, v_off_slot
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

-- ─── Búsqueda del turno (redefine la 131) ───────────────────────────────────
-- Único cambio: qué fecha anterior del Fijo es el origen de la cadena.
CREATE OR REPLACE FUNCTION rival_md_grid_search(
  p_actor    uuid,
  p_tenant   uuid,
  p_starts   timestamptz,
  p_format   integer,
  p_fijo     uuid,
  p_exclude  uuid,
  p_name     text,
  p_court_id uuid,
  p_by_name  boolean,
  p_commit   boolean
)
RETURNS TABLE (
  booking_id  uuid,
  court_id    uuid,
  court_name  text,
  format      integer,
  link_source text
)
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_prev    record;
  v_abonado uuid;
  v_words   text[];
  v_n       integer;
BEGIN
  -- Nombre escrito sin permiso para buscar por nombre: se rechaza antes de todo.
  IF p_name IS NOT NULL AND NOT p_by_name THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;

  -- 1. Cadena del turno fijo. La fecha anterior que cuenta es la última no cancelada: una fecha
  --    cancelada no deja de origen un vínculo que nadie corrigió (lo cancelaron en vez de
  --    desvincularlo), y una semana suspendida no corta la cadena.
  IF p_fijo IS NOT NULL THEN
    SELECT m.booking_id, m.booking_link_source INTO v_prev
      FROM rival_matchdays m
      WHERE m.fijo_id = p_fijo AND m.starts_at < p_starts AND m.status <> 'canceled'
        AND (p_exclude IS NULL OR m.id <> p_exclude)
        -- Ni una armada fuera del horario del grupo: no corta la de la semana que viene.
        AND NOT m.off_slot
      ORDER BY m.starts_at DESC, m.id DESC
      LIMIT 1;
    IF FOUND AND v_prev.booking_id IS NOT NULL AND v_prev.booking_link_source IN ('grid', 'fijo') THEN
      SELECT b.abonado_id INTO v_abonado FROM bookings b WHERE b.id = v_prev.booking_id;
      IF v_abonado IS NOT NULL THEN
        SELECT count(*) INTO v_n
          FROM rival_md_grid_candidates(p_tenant, p_starts, p_format, p_actor, p_exclude) g
          WHERE g.abonado_id = v_abonado AND NOT g.own;
        IF v_n = 1 THEN
          RETURN QUERY
            SELECT g.booking_id, g.court_id, g.court_name, g.format, 'fijo'::text
            FROM rival_md_grid_candidates(p_tenant, p_starts, p_format, p_actor, p_exclude) g
            WHERE g.abonado_id = v_abonado AND NOT g.own
              AND (p_court_id IS NULL OR g.court_id = p_court_id);
          IF FOUND THEN
            RETURN;
          END IF;
        END IF;
      END IF;
    END IF;
  END IF;

  -- 2. Por nombre.
  IF NOT p_by_name THEN
    RETURN;
  END IF;
  IF p_name IS NOT NULL AND (
       char_length(p_name) > 40
       OR cardinality(regexp_split_to_array(btrim(p_name), '\s+')) > 3
     ) THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_link_count(p_actor, 'check', p_commit, NULL);

  IF p_name IS NULL THEN
    SELECT rival_md_name_words(p.first_name || ' ' || COALESCE(p.last_name, '')) INTO v_words
      FROM players p WHERE p.id = p_actor;
  ELSE
    v_words := rival_md_name_words(p_name);
  END IF;

  RETURN QUERY
    SELECT g.booking_id, g.court_id, g.court_name, g.format,
           CASE WHEN g.own THEN 'own' ELSE 'grid' END
    FROM rival_md_grid_candidates(p_tenant, p_starts, p_format, p_actor, p_exclude) g
    WHERE rival_md_name_matches(COALESCE(v_words, '{}'::text[]), g.booked_as)
      AND (p_court_id IS NULL OR g.court_id = p_court_id);
END;
$$;
