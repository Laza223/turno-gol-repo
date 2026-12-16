-- 136: RIVAL Fase 1, Sprint 3, entrega 2 — Mis Fijos (tabla del grupo,
-- historial, plantel y ajustes). Decisión del dueño del 2026-12-15:
-- docs/producto/rival.md.
--
-- Aditiva sobre la 130 a la 135: tres columnas nuevas, ninguna tabla nueva,
-- funciones `rival_fijo_*` nuevas y cuatro redefinidas con la misma firma
-- (`rival_md_create`, `rival_md_public`, `rival_md_release_player`, y ninguna
-- otra). El único índice que se reemplaza es `uq_rival_fijos_creator_slot`, para
-- que un Fijo cuyo creador ya no está no se reuse.
--
-- Mismo régimen que la 130: las tablas siguen sin permisos para `turnogol_app`;
-- todo pasa por funciones SECURITY DEFINER con `SET search_path`. Nunca se
-- escribe ni se lockea `bookings` ni `players`, y no hay triggers sobre
-- `bookings`.
--
-- Orden de candados, siempre el mismo: baja de cuenta → creador (solo al armar)
-- → Fijos, en orden de id → partidos, en orden de id. Los Fijos se toman con
-- FOR NO KEY UPDATE: sumar un miembro o armar una fecha toma un candado de clave
-- sobre esa fila por la FK, y FOR UPDATE chocaría con él.
--
-- Ninguna lectura devuelve `player_id`. Quien no es miembro activo recibe
-- `rival_not_found`, igual que si el Fijo no existiera.
--
-- Rollback manual (nada lo usa fuera de RIVAL Fase 1):
--   DROP FUNCTION rival_fijo_list(), rival_fijo_summary(uuid), rival_fijo_table(uuid),
--     rival_fijo_history(uuid, timestamptz, integer), rival_fijo_roster(uuid),
--     rival_fijo_rename(uuid, text), rival_fijo_set_slot(uuid, integer, time),
--     rival_fijo_set_role(uuid, uuid, text), rival_fijo_remove_member(uuid, uuid),
--     rival_fijo_leave(uuid), rival_md_fijo(text), rival_card_mine(),
--     rival_name_reset(text, uuid), rival_fijo_lock_member(uuid),
--     rival_fijo_require_member(uuid), rival_fijo_people(uuid),
--     rival_fijo_counted(uuid);
--   -- volver a crear rival_md_create y rival_md_public con el cuerpo de la 130 y
--   -- rival_md_release_player con el de la 134; después:
--   DROP FUNCTION rival_fijo_auto_name(smallint, time, text);
--   DROP INDEX uq_rival_fijos_creator_slot;
--   CREATE UNIQUE INDEX uq_rival_fijos_creator_slot
--     ON rival_fijos (created_by_player_id, tenant_id, weekday, local_time)
--     WHERE archived_at IS NULL;
--   ALTER TABLE rival_fijo_members DROP COLUMN member_id;
--   ALTER TABLE rival_fijos DROP COLUMN creator_left_at, DROP COLUMN name_is_custom;

-- ─── Columnas nuevas ────────────────────────────────────────────────────────

-- El nombre propio va en `name`, así las funciones que ya lo leen no cambian.
ALTER TABLE rival_fijos
  ADD COLUMN name_is_custom  boolean NOT NULL DEFAULT false,
  ADD COLUMN creator_left_at timestamptz;
ALTER TABLE rival_fijos ADD CONSTRAINT rival_fijos_custom_name_check CHECK (
  NOT name_is_custom OR (
    char_length(name) BETWEEN 3 AND 24 AND name = btrim(name) AND name !~ '[[:cntrl:]]'
  )
);

-- El identificador de un miembro que sí puede viajar al navegador.
ALTER TABLE rival_fijo_members ADD COLUMN member_id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX uq_rival_fijo_members_member ON rival_fijo_members (member_id);

-- Los Fijos cuyo creador ya salió (hoy, por baja de cuenta).
UPDATE rival_fijos f SET creator_left_at = fm.left_at
  FROM rival_fijo_members fm
  WHERE fm.fijo_id = f.id AND fm.player_id = f.created_by_player_id AND fm.left_at IS NOT NULL;

-- Armar de nuevo reusa el Fijo solo si quien lo creó sigue en él.
DROP INDEX uq_rival_fijos_creator_slot;
CREATE UNIQUE INDEX uq_rival_fijos_creator_slot
  ON rival_fijos (created_by_player_id, tenant_id, weekday, local_time)
  WHERE archived_at IS NULL AND creator_left_at IS NULL;

COMMENT ON COLUMN rival_fijos.name_is_custom IS
  'true = name lo escribió un admin (privado del grupo, con filtro). Sin sesión se ve el automático.';
COMMENT ON COLUMN rival_fijos.creator_left_at IS
  'Cuándo salió del grupo quien lo creó (o dio de baja la cuenta). Desde ahí no se reusa.';

-- ─── Helpers internos (sin EXECUTE para nadie) ──────────────────────────────

-- "Martes 21:00 · Complejo": el mismo texto que arma rival_md_create.
CREATE FUNCTION rival_fijo_auto_name(p_weekday smallint, p_time time, p_tenant text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT left(
    (ARRAY['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'])[p_weekday]
      || ' ' || to_char(p_time, 'HH24:MI') || ' · ' || p_tenant,
    160)
$$;

-- Lectura: miembro activo de un Fijo vivo, o `rival_not_found`. Devuelve el rol.
CREATE FUNCTION rival_fijo_require_member(p_fijo uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_role  text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT fm.role INTO v_role
    FROM rival_fijo_members fm
    JOIN rival_fijos f ON f.id = fm.fijo_id
    WHERE fm.fijo_id = p_fijo AND fm.player_id = v_actor AND fm.left_at IS NULL
      AND f.archived_at IS NULL;
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  RETURN v_role;
END;
$$;

-- Escritura: sesión, candado de baja, carta, el Fijo tomado y recién después el
-- rol (así dos admins que se sacan a la vez no dejan el grupo sin admin).
CREATE FUNCTION rival_fijo_lock_member(p_fijo uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  PERFORM 1 FROM rival_fijos WHERE id = p_fijo AND archived_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  RETURN rival_fijo_require_member(p_fijo);
END;
$$;

-- Los que se ven en la tabla, el plantel y el historial: miembros activos que
-- aceptaron las reglas que hablan de la tabla (la versión termina en fecha). El
-- resto aparece cuando las acepte, con lo que ya jugó.
CREATE FUNCTION rival_fijo_people(p_fijo uuid)
RETURNS TABLE (
  player_id  uuid,
  member_id  uuid,
  role       text,
  joined_at  timestamptz,
  nickname   text,
  avatar_url text
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT fm.player_id, fm.member_id, fm.role, fm.joined_at, pc.nickname, p.avatar_url::text
  FROM rival_fijo_members fm
  JOIN rival_player_cards pc ON pc.player_id = fm.player_id
  JOIN players p ON p.id = fm.player_id
  WHERE fm.fijo_id = p_fijo AND fm.left_at IS NULL
    AND substring(pc.terms_version FROM '\d{4}-\d{2}-\d{2}$') >= '2026-12-15'
$$;

-- Las fechas que cuentan: no canceladas, con el turno vigente, de los últimos 12
-- meses, y con resultado o con 48 h desde la hora. `rn` 1 = la más reciente.
CREATE FUNCTION rival_fijo_counted(p_fijo uuid)
RETURNS TABLE (
  matchday_id uuid,
  rn          bigint,
  split       boolean,
  white_score smallint,
  bib_score   smallint
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT m.id, row_number() OVER (ORDER BY s.starts_at DESC, m.id),
         r.split, r.white_score, r.bib_score
  FROM rival_matchdays m
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  LEFT JOIN rival_matchday_results r ON r.matchday_id = m.id
  WHERE m.fijo_id = p_fijo AND m.status = 'open' AND s.booking_state = 'verified'
    AND s.starts_at <= now() AND s.starts_at > now() - interval '12 months'
    AND (r.matchday_id IS NOT NULL OR now() >= s.starts_at + interval '48 hours')
$$;

-- ─── Lecturas (solo miembros) ───────────────────────────────────────────────

-- Mis Fijos, con la próxima fecha armada y mi lugar en ella.
CREATE FUNCTION rival_fijo_list()
RETURNS TABLE (
  fijo_id        uuid,
  name           text,
  name_is_custom boolean,
  weekday        smallint,
  local_time     time,
  tenant_name    text,
  next_starts_at timestamptz,
  my_status      text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT f.id, f.name, f.name_is_custom, f.weekday, f.local_time, t.name,
         nx.starts_at, nx.status
  FROM rival_fijo_members fm
  JOIN rival_fijos f ON f.id = fm.fijo_id
  JOIN tenants t ON t.id = f.tenant_id
  LEFT JOIN LATERAL (
    SELECT s.starts_at, e.status
    FROM rival_matchdays m
    CROSS JOIN LATERAL rival_md_booking_state(m.id) s
    LEFT JOIN rival_matchday_entries e ON e.matchday_id = m.id AND e.player_id = fm.player_id
    WHERE m.fijo_id = f.id AND m.status = 'open' AND s.starts_at > now()
    ORDER BY s.starts_at
    LIMIT 1
  ) nx ON true
  WHERE fm.player_id = rival_actor() AND fm.left_at IS NULL AND f.archived_at IS NULL
  ORDER BY f.weekday, f.local_time, f.id
$$;

-- La cabecera del grupo: quién soy, quién queda de admin si salgo, la próxima
-- fecha y la última jugada sin turno (para vincularlo y que sume).
CREATE FUNCTION rival_fijo_summary(p_fijo uuid)
RETURNS TABLE (
  name               text,
  name_is_custom     boolean,
  weekday            smallint,
  local_time         time,
  tenant_name        text,
  my_role            text,
  other_admin        text,
  heir               text,
  counted            integer,
  next_code          text,
  pending_code       text,
  pending_starts_at  timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  v_role  text := rival_fijo_require_member(p_fijo);
BEGIN
  RETURN QUERY
  SELECT f.name, f.name_is_custom, f.weekday, f.local_time, t.name, v_role,
         (SELECT p.nickname FROM rival_fijo_people(p_fijo) p
            WHERE p.role = 'admin' AND p.player_id <> v_actor
            ORDER BY p.joined_at, p.player_id LIMIT 1),
         (SELECT pc.nickname FROM rival_fijo_members fm
            JOIN rival_player_cards pc ON pc.player_id = fm.player_id
            WHERE fm.fijo_id = p_fijo AND fm.left_at IS NULL AND fm.player_id <> v_actor
            ORDER BY fm.joined_at, fm.player_id LIMIT 1),
         (SELECT count(*)::int FROM rival_fijo_counted(p_fijo)),
         (SELECT m.invite_code FROM rival_matchdays m
            CROSS JOIN LATERAL rival_md_booking_state(m.id) s
            WHERE m.fijo_id = p_fijo AND m.status = 'open' AND s.starts_at > now()
            ORDER BY s.starts_at LIMIT 1),
         pend.invite_code, pend.starts_at
  FROM rival_fijos f
  JOIN tenants t ON t.id = f.tenant_id
  LEFT JOIN LATERAL (
    SELECT m.invite_code, s.starts_at FROM rival_matchdays m
    CROSS JOIN LATERAL rival_md_booking_state(m.id) s
    WHERE m.fijo_id = p_fijo AND m.status = 'open' AND s.booking_state = 'unlinked'
      AND s.starts_at <= now() AND s.starts_at > now() - interval '7 days'
      AND rival_md_can_manage(m.id, v_actor)
    ORDER BY s.starts_at DESC LIMIT 1
  ) pend ON true
  WHERE f.id = p_fijo;
END;
$$;

-- La tabla: 3 al que gana, 1 el empate (solo con equipos). "Solo el marcador" y
-- "sin marcador" suman PJ y racha. Racha = fechas seguidas que cuentan en las que
-- jugó, desde la última hacia atrás.
CREATE FUNCTION rival_fijo_table(p_fijo uuid)
RETURNS TABLE (
  nickname text,
  points   integer,
  played   integer,
  wins     integer,
  streak   integer,
  goals    integer,
  is_me    boolean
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
  PERFORM rival_fijo_require_member(p_fijo);
  RETURN QUERY
  WITH played AS (
    SELECT e.player_id, c.rn,
           row_number() OVER (PARTITION BY e.player_id ORDER BY c.rn) AS seq,
           e.goals,
           c.split IS TRUE AND (
             (e.team = 'white' AND c.white_score > c.bib_score)
             OR (e.team = 'bib' AND c.bib_score > c.white_score)) AS won,
           c.split IS TRUE AND e.team IS NOT NULL AND c.white_score = c.bib_score AS drew
    FROM rival_fijo_counted(p_fijo) c
    JOIN rival_matchday_entries e
      ON e.matchday_id = c.matchday_id AND e.status = 'starter' AND e.player_id IS NOT NULL
  ), totals AS (
    SELECT x.player_id,
           count(*)::int AS played,
           (count(*) FILTER (WHERE x.won))::int AS wins,
           (3 * count(*) FILTER (WHERE x.won) + count(*) FILTER (WHERE x.drew))::int AS points,
           (count(*) FILTER (WHERE x.rn = x.seq))::int AS streak,
           sum(x.goals)::int AS goals
    FROM played x
    GROUP BY x.player_id
  )
  SELECT p.nickname,
         COALESCE(s.points, 0), COALESCE(s.played, 0), COALESCE(s.wins, 0),
         COALESCE(s.streak, 0), COALESCE(s.goals, 0), p.player_id = v_actor
  FROM rival_fijo_people(p_fijo) p
  LEFT JOIN totals s ON s.player_id = p.player_id
  ORDER BY 2 DESC, 4 DESC, 3 DESC, 5 DESC, lower(p.nickname), p.member_id;
END;
$$;

-- Las fechas jugadas, de la más nueva a la más vieja, de a `p_limit`. Las
-- canceladas no aparecen; una sin turno vigente aparece solo si no se perdió.
CREATE FUNCTION rival_fijo_history(p_fijo uuid, p_before timestamptz, p_limit integer)
RETURNS TABLE (
  invite_code   text,
  starts_at     timestamptz,
  booking_state text,
  white_score   integer,
  bib_score     integer,
  split         boolean,
  figura        text,
  can_load      boolean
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
  PERFORM rival_fijo_require_member(p_fijo);
  RETURN QUERY
  SELECT m.invite_code, s.starts_at, s.booking_state,
         r.white_score::int, r.bib_score::int, r.split,
         (SELECT p.nickname FROM rival_matchday_entries e
            JOIN rival_fijo_people(p_fijo) p ON p.player_id = e.player_id
            WHERE e.id = r.figura_entry_id),
         r.matchday_id IS NULL AND s.booking_state <> 'lost'
           AND now() < s.starts_at + interval '7 days'
           AND rival_md_can_manage(m.id, v_actor)
  FROM rival_matchdays m
  CROSS JOIN LATERAL rival_md_booking_state(m.id) s
  LEFT JOIN rival_matchday_results r ON r.matchday_id = m.id
  WHERE m.fijo_id = p_fijo AND m.status = 'open'
    AND s.starts_at <= now() AND s.starts_at > now() - interval '12 months'
    AND (p_before IS NULL OR s.starts_at < p_before)
    AND (s.booking_state <> 'lost' OR r.matchday_id IS NOT NULL)
  ORDER BY s.starts_at DESC, m.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 60);
END;
$$;

CREATE FUNCTION rival_fijo_roster(p_fijo uuid)
RETURNS TABLE (
  member_id  uuid,
  nickname   text,
  avatar_url text,
  role       text,
  is_me      boolean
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
  PERFORM rival_fijo_require_member(p_fijo);
  RETURN QUERY
  SELECT p.member_id, p.nickname, p.avatar_url, p.role, p.player_id = v_actor
  FROM rival_fijo_people(p_fijo) p
  ORDER BY (p.player_id = v_actor) DESC, (p.role = 'admin') DESC, lower(p.nickname), p.member_id;
END;
$$;

-- Lo que La cancha muestra del Fijo a quien tiene cuenta: el nombre propio, y el
-- id (para el link a la tabla) solo si es miembro.
CREATE FUNCTION rival_md_fijo(p_code text)
RETURNS TABLE (fijo_id uuid, custom_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN fm.player_id IS NOT NULL THEN f.id END,
         CASE WHEN f.name_is_custom THEN f.name END
  FROM rival_matchdays m
  JOIN rival_fijos f ON f.id = m.fijo_id AND f.archived_at IS NULL
  LEFT JOIN rival_fijo_members fm
    ON fm.fijo_id = f.id AND fm.player_id = rival_actor() AND fm.left_at IS NULL
  WHERE m.invite_code = p_code AND rival_actor() IS NOT NULL
$$;

-- El apodo y la versión de las reglas que aceptó quien pregunta: las pantallas
-- piden aceptar la vigente antes de escribir.
CREATE FUNCTION rival_card_mine()
RETURNS TABLE (nickname text, terms_version text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT c.nickname, c.terms_version FROM rival_player_cards c WHERE c.player_id = rival_actor()
$$;

-- ─── Escrituras (con el Fijo tomado) ────────────────────────────────────────

-- NULL o vacío = vuelve al automático. El filtro de palabras lo aplica la app.
CREATE FUNCTION rival_fijo_rename(p_fijo uuid, p_name text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text := btrim(COALESCE(p_name, ''));
BEGIN
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF rival_fijo_lock_member(p_fijo) <> 'admin' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF v_name <> '' AND (char_length(v_name) NOT BETWEEN 3 AND 24 OR v_name ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  UPDATE rival_fijos f SET
      name_is_custom = v_name <> '',
      name = CASE WHEN v_name <> '' THEN v_name
                  ELSE rival_fijo_auto_name(f.weekday, f.local_time, t.name) END
    FROM tenants t
    WHERE f.id = p_fijo AND t.id = f.tenant_id;
END;
$$;

-- Cambiar día y hora no toca las fechas armadas ni la tabla. Si quien creó el
-- Fijo ya tiene otro ahí a esa hora, `slot_taken` sin excepción.
CREATE FUNCTION rival_fijo_set_slot(p_fijo uuid, p_weekday integer, p_time time)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_time time;
BEGIN
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF rival_fijo_lock_member(p_fijo) <> 'admin' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_weekday IS NULL OR p_weekday NOT BETWEEN 1 AND 7 OR p_time IS NULL THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  v_time := date_trunc('minute', DATE '2000-01-01' + p_time)::time;
  BEGIN
    UPDATE rival_fijos f SET
        weekday = p_weekday::smallint,
        local_time = v_time,
        name = CASE WHEN f.name_is_custom THEN f.name
                    ELSE rival_fijo_auto_name(p_weekday::smallint, v_time, t.name) END
      FROM tenants t
      WHERE f.id = p_fijo AND t.id = f.tenant_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN 'slot_taken';
  END;
  RETURN 'saved';
END;
$$;

CREATE FUNCTION rival_fijo_set_role(p_fijo uuid, p_member uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF rival_fijo_lock_member(p_fijo) <> 'admin' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_role IS NULL OR p_role NOT IN ('admin', 'member') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  UPDATE rival_fijo_members SET role = p_role
    WHERE fijo_id = p_fijo AND member_id = p_member AND left_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  -- Siempre queda al menos un admin.
  IF NOT EXISTS (SELECT 1 FROM rival_fijo_members
                 WHERE fijo_id = p_fijo AND left_at IS NULL AND role = 'admin') THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
END;
$$;

-- Sacar no es un bloqueo: vuelve si toca "Voy". No baja a nadie de una fecha.
CREATE FUNCTION rival_fijo_remove_member(p_fijo uuid, p_member uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target uuid;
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
  UPDATE rival_fijo_members SET left_at = now(), role = 'member'
    WHERE fijo_id = p_fijo AND player_id = v_target;
  UPDATE rival_fijos SET creator_left_at = now()
    WHERE id = p_fijo AND created_by_player_id = v_target AND creator_left_at IS NULL;
END;
$$;

-- Si sale el único admin hereda el miembro activo más antiguo; si no queda
-- nadie, el Fijo se archiva.
CREATE FUNCTION rival_fijo_leave(p_fijo uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
BEGIN
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_fijo_lock_member(p_fijo);
  UPDATE rival_fijo_members SET left_at = now(), role = 'member'
    WHERE fijo_id = p_fijo AND player_id = v_actor;
  UPDATE rival_fijos SET creator_left_at = now()
    WHERE id = p_fijo AND created_by_player_id = v_actor AND creator_left_at IS NULL;
  IF NOT EXISTS (SELECT 1 FROM rival_fijo_members WHERE fijo_id = p_fijo AND left_at IS NULL) THEN
    UPDATE rival_fijos SET archived_at = now() WHERE id = p_fijo;
  ELSIF NOT EXISTS (SELECT 1 FROM rival_fijo_members
                    WHERE fijo_id = p_fijo AND left_at IS NULL AND role = 'admin') THEN
    UPDATE rival_fijo_members SET role = 'admin'
      WHERE fijo_id = p_fijo AND player_id = (
        SELECT fm.player_id FROM rival_fijo_members fm
        WHERE fm.fijo_id = p_fijo AND fm.left_at IS NULL
        ORDER BY fm.joined_at, fm.player_id
        LIMIT 1
      );
  END IF;
END;
$$;

-- Moderación a mano hasta el Sprint 4: un nombre que no cumple vuelve al
-- automático. Solo el worker (docs/guias/runbook.md).
CREATE FUNCTION rival_name_reset(p_kind text, p_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_kind IS DISTINCT FROM 'fijo' THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  UPDATE rival_fijos f SET
      name_is_custom = false,
      name = rival_fijo_auto_name(f.weekday, f.local_time, t.name)
    FROM tenants t
    WHERE f.id = p_id AND t.id = f.tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
END;
$$;

-- ─── Armar partido (redefine la 130) ────────────────────────────────────────
-- Cambios, en la rama 'fijo':
--   (a) solo reusa el Fijo propio si quien lo creó sigue en él; si no, arma uno
--       nuevo (antes, alguien que habían sacado volvía como admin);
--   (b) toma el Fijo antes de mirar la membresía o escribir;
--   (c) al reusar no le cambia el rol.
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

-- ─── Lectura pública (redefine la 130) ──────────────────────────────────────
-- Misma firma. Único cambio: sin sesión, un nombre propio de Fijo sale como el
-- automático (también en la vista previa del link).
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

-- ─── Baja de cuenta (redefine la 134) ───────────────────────────────────────
-- Cambia el orden de candados: ahora toma PRIMERO los Fijos de la persona (en
-- orden de id) y después los partidos, igual que rival_md_create. Además marca
-- `creator_left_at` en los Fijos que creó y archiva los que quedan sin nadie.
-- El resto del cuerpo es el de la 134.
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
BEGIN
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
END;
$$;

-- ─── Grants de funciones ────────────────────────────────────────────────────
-- Mismo patrón que la 130: REVOKE de PUBLIC/anon/authenticated/app para todas;
-- la app recibe solo las de primer nivel; los helpers no tienen EXECUTE para
-- nadie. Las tres redefinidas conservan los permisos que ya tenían.
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_fijo_auto_name(smallint, time, text)',
    'rival_fijo_require_member(uuid)',
    'rival_fijo_lock_member(uuid)',
    'rival_fijo_people(uuid)',
    'rival_fijo_counted(uuid)',
    'rival_fijo_list()',
    'rival_fijo_summary(uuid)',
    'rival_fijo_table(uuid)',
    'rival_fijo_history(uuid, timestamptz, integer)',
    'rival_fijo_roster(uuid)',
    'rival_md_fijo(text)',
    'rival_card_mine()',
    'rival_fijo_rename(uuid, text)',
    'rival_fijo_set_slot(uuid, integer, time)',
    'rival_fijo_set_role(uuid, uuid, text)',
    'rival_fijo_remove_member(uuid, uuid)',
    'rival_fijo_leave(uuid)',
    'rival_name_reset(text, uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_fijo_list()',
    'rival_fijo_summary(uuid)',
    'rival_fijo_table(uuid)',
    'rival_fijo_history(uuid, timestamptz, integer)',
    'rival_fijo_roster(uuid)',
    'rival_md_fijo(text)',
    'rival_card_mine()',
    'rival_fijo_rename(uuid, text)',
    'rival_fijo_set_slot(uuid, integer, time)',
    'rival_fijo_set_role(uuid, uuid, text)',
    'rival_fijo_remove_member(uuid, uuid)',
    'rival_fijo_leave(uuid)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION rival_name_reset(text, uuid) TO turnogol_worker';
  END IF;
END $$;
