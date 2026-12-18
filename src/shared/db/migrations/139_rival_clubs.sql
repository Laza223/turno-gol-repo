-- 139: RIVAL Fase 1, Sprint 3, entrega 4 — Mi Club: fundar, fichar y manejar
-- el club. Decisión del dueño del 2026-12-15: docs/producto/rival.md.
--
-- Aditiva sobre la 130 a la 138: dos tablas nuevas (`rival_clubs`,
-- `rival_club_members`), funciones `rival_club_*` nuevas y dos redefinidas con
-- la misma firma (`rival_md_release_player` y `rival_name_reset`).
--
-- Mismo régimen que la 130: las tablas sin permisos para `turnogol_app`; todo
-- pasa por funciones SECURITY DEFINER con `SET search_path`. Nunca se escribe ni
-- se lockea `bookings` ni `players`, y no hay triggers sobre `bookings`.
--
-- Plazos sin jobs: el estado del club (formación, oficial, vencido, archivado)
-- se deriva al leer (`rival_club_state`) y lo vencido se asienta cuando alguien
-- escribe (`rival_club_settle`), con la fecha en que venció.
--
-- Orden de candados, siempre el mismo:
--   baja de cuenta (compartido) → nombre de club (advisory, uno por vez) →
--   clubes, en orden de id → Fijos, en orden de id → partidos, en orden de id.
-- Los clubes se toman con FOR NO KEY UPDATE: sumar un miembro toma un candado
-- de clave sobre esa fila por la FK, y FOR UPDATE chocaría con él.
--
-- Ninguna lectura devuelve `player_id`. Quien no está en el plantel recibe
-- `rival_not_found`, igual que si el club no existiera.
--
-- Rollback manual (nada lo usa fuera de RIVAL Fase 1):
--   -- volver a crear rival_md_release_player con el cuerpo de la 137 y
--   -- rival_name_reset con el de la 136; después:
--   DROP FUNCTION rival_club_mine(), rival_club_roster(uuid), rival_club_invite_info(text),
--     rival_club_name_free(text, uuid),
--     rival_club_create(text, text, text, text, text, text, uuid, integer),
--     rival_club_join(text, integer), rival_club_set_number(uuid, integer),
--     rival_club_rename(uuid, text, text),
--     rival_club_set_visual(uuid, text, text, text, text, uuid),
--     rival_club_set_role(uuid, uuid, text), rival_club_remove(uuid, uuid),
--     rival_club_leave(uuid, uuid), rival_club_rotate_invite(uuid),
--     rival_club_pause_invite(uuid, boolean), rival_club_lock(uuid, boolean),
--     rival_club_fix_roles(uuid), rival_club_settle(uuid), rival_club_waits(uuid),
--     rival_club_state(uuid), rival_club_name_key(text), rival_club_new_token();
--   DROP TABLE rival_club_members, rival_clubs;

-- ─── Tablas ─────────────────────────────────────────────────────────────────

-- Sin `tenant_id`: el club es de los jugadores. El complejo de local es opcional
-- y se anula si el complejo deja TurnoGol.
CREATE TABLE rival_clubs (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text        NOT NULL,
  name_key          text        NOT NULL,
  initials          text        NOT NULL,
  shield            text        NOT NULL,
  pattern           text        NOT NULL,
  color_a           text        NOT NULL,
  color_b           text        NOT NULL,
  home_tenant_id    uuid        REFERENCES tenants(id) ON DELETE SET NULL,
  invite_token      text        NOT NULL,
  invite_paused     boolean     NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  activated_at      timestamptz,
  name_changed_at   timestamptz,
  visual_changed_at timestamptz,
  archived_at       timestamptz,
  name_released_at  timestamptz,
  CONSTRAINT rival_clubs_name_check CHECK (
    char_length(name) BETWEEN 3 AND 24 AND name = btrim(name)
    AND name !~ '[[:cntrl:]]' AND name !~ '\s\s'),
  CONSTRAINT rival_clubs_name_key_check CHECK (name_key ~ '^[a-z0-9]{3,24}$'),
  CONSTRAINT rival_clubs_initials_check CHECK (initials ~ '^[A-ZÑ0-9]{2,3}$'),
  CONSTRAINT rival_clubs_shield_check CHECK (
    shield IN ('swiss', 'french', 'round', 'english', 'banner', 'modern')),
  CONSTRAINT rival_clubs_pattern_check CHECK (
    pattern IN ('solid', 'sash', 'stripes', 'halves', 'hoop', 'checker', 'pin', 'chevron')),
  CONSTRAINT rival_clubs_color_a_check CHECK (color_a IN (
    'white', 'black', 'red', 'blue', 'sky', 'yellow',
    'green', 'orange', 'purple', 'maroon', 'navy', 'grey')),
  CONSTRAINT rival_clubs_color_b_check CHECK (color_b IN (
    'white', 'black', 'red', 'blue', 'sky', 'yellow',
    'green', 'orange', 'purple', 'maroon', 'navy', 'grey')),
  CONSTRAINT rival_clubs_colors_check CHECK (color_a <> color_b),
  CONSTRAINT rival_clubs_token_check CHECK (invite_token ~ '^[A-Z2-9]{32}$'),
  CONSTRAINT rival_clubs_released_check CHECK (
    name_released_at IS NULL OR archived_at IS NOT NULL)
);
-- Un nombre lo tiene un solo club mientras no se libera (también 90 días
-- después de archivar un club oficial).
CREATE UNIQUE INDEX uq_rival_clubs_name ON rival_clubs (name_key) WHERE name_released_at IS NULL;
CREATE UNIQUE INDEX uq_rival_clubs_invite ON rival_clubs (invite_token);
CREATE INDEX idx_rival_clubs_home_tenant ON rival_clubs (home_tenant_id)
  WHERE home_tenant_id IS NOT NULL;

COMMENT ON TABLE rival_clubs IS
  'Clubes de RIVAL (Mi Club). Nombre moderado: única excepción de texto libre de un club.';
COMMENT ON COLUMN rival_clubs.activated_at IS
  'Cuándo llegó a 5 fichados y pasó a oficial. NULL = en formación (14 días).';
COMMENT ON COLUMN rival_clubs.name_released_at IS
  'Desde cuándo el nombre queda libre para otro club. Un oficial sin nadie lo guarda 90 días.';

-- `id` es el identificador que sí viaja al navegador (nunca `player_id`).
CREATE TABLE rival_club_members (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id       uuid        NOT NULL REFERENCES rival_clubs(id) ON DELETE CASCADE,
  player_id     uuid        NOT NULL REFERENCES players(id),
  role          text        NOT NULL DEFAULT 'player',
  number        smallint    NOT NULL,
  is_founder    boolean     NOT NULL DEFAULT false,
  joined_at     timestamptz NOT NULL DEFAULT now(),
  left_at       timestamptz,
  left_official boolean,
  CONSTRAINT rival_club_members_role_check CHECK (role IN ('captain', 'vice', 'player')),
  CONSTRAINT rival_club_members_number_check CHECK (number BETWEEN 1 AND 99),
  CONSTRAINT rival_club_members_left_check CHECK ((left_at IS NULL) = (left_official IS NULL))
);
-- Un club por jugador, un número por club, un capitán y un subcapitán por club.
CREATE UNIQUE INDEX uq_rival_club_members_player ON rival_club_members (player_id)
  WHERE left_at IS NULL;
CREATE UNIQUE INDEX uq_rival_club_members_number ON rival_club_members (club_id, number)
  WHERE left_at IS NULL;
CREATE UNIQUE INDEX uq_rival_club_members_captain ON rival_club_members (club_id)
  WHERE left_at IS NULL AND role = 'captain';
CREATE UNIQUE INDEX uq_rival_club_members_vice ON rival_club_members (club_id)
  WHERE left_at IS NULL AND role = 'vice';
CREATE INDEX idx_rival_club_members_club ON rival_club_members (club_id) WHERE left_at IS NULL;
CREATE INDEX idx_rival_club_members_history ON rival_club_members (player_id, left_at)
  WHERE left_at IS NOT NULL;

COMMENT ON TABLE rival_club_members IS
  'Plantel de cada club. Las membresías cerradas se guardan 60 días (las esperas de 7 y 30 días salen de ahí).';
COMMENT ON COLUMN rival_club_members.left_official IS
  'Si el club era oficial cuando se fue: solo ahí corre la espera de 7 días para fichar en otro.';

ALTER TABLE rival_clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE rival_clubs FORCE ROW LEVEL SECURITY;
ALTER TABLE rival_club_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE rival_club_members FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rival_clubs', 'rival_club_members'] LOOP
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app', 'turnogol_worker'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
    -- El worker exporta, asienta lo vencido y purga.
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
      EXECUTE format('GRANT SELECT, UPDATE, DELETE ON %I TO turnogol_worker', t);
    END IF;
  END LOOP;
END $$;

-- ─── Helpers internos (sin EXECUTE para nadie) ──────────────────────────────

-- "Deportivo Potrero" y "deportivo-potrero." son el mismo nombre: sin tildes,
-- sin mayúsculas y solo letras y números (como la 131, sin `unaccent`).
CREATE FUNCTION rival_club_name_key(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT regexp_replace(
    lower(translate(
      COALESCE(p_name, ''),
      'ÁÀÄÂÃÅáàäâãåÉÈËÊéèëêÍÌÏÎíìïîÓÒÖÔÕóòöôõÚÙÜÛúùüûÑñÇçÝýÿ',
      'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuNnCcYyy'
    )),
    '[^a-z0-9]+', '', 'g')
$$;

-- 32 símbolos del alfabeto de los códigos (sin I, L, O, 0 ni 1): ~158 bits.
CREATE FUNCTION rival_club_new_token()
RETURNS text
LANGUAGE sql
VOLATILE
SET search_path = public, pg_temp
AS $$
  SELECT substr(
    rival_generate_invite_code() || rival_generate_invite_code()
      || rival_generate_invite_code() || rival_generate_invite_code(),
    1, 32)
$$;

-- El estado derivado al leer:
--   archived = se quedó sin nadie (o venció y ya se asentó);
--   official = llegó a 5 alguna vez (aunque haya bajado de 5);
--   forming  = dentro de los 14 días;
--   expired  = pasaron los 14 días sin llegar a 5 (todavía sin asentar).
CREATE FUNCTION rival_club_state(p_club uuid)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN c.archived_at IS NOT NULL THEN 'archived'
    WHEN c.activated_at IS NOT NULL THEN 'official'
    WHEN now() < c.created_at + interval '14 days' THEN 'forming'
    ELSE 'expired'
  END
  FROM rival_clubs c
  WHERE c.id = p_club
$$;

-- Asienta lo vencido de un club YA TOMADO por quien llama, con la fecha en que
-- venció (así la espera de 30 días del fundador no se estira):
--   un club en formación que pasó los 14 días cierra sus membresías y libera el
--   nombre; un oficial archivado libera el nombre a los 90 días.
CREATE FUNCTION rival_club_settle(p_club uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  c rival_clubs;
  v_at timestamptz;
BEGIN
  SELECT * INTO c FROM rival_clubs WHERE id = p_club;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF c.archived_at IS NULL AND c.activated_at IS NULL
     AND now() >= c.created_at + interval '14 days' THEN
    v_at := c.created_at + interval '14 days';
    UPDATE rival_club_members SET left_at = v_at, left_official = false, role = 'player'
      WHERE club_id = p_club AND left_at IS NULL;
    UPDATE rival_clubs SET archived_at = v_at, name_released_at = v_at WHERE id = p_club;
  ELSIF c.archived_at IS NOT NULL AND c.name_released_at IS NULL
        AND now() >= c.archived_at + interval '90 days' THEN
    UPDATE rival_clubs SET name_released_at = c.archived_at + interval '90 days'
      WHERE id = p_club;
  END IF;
END;
$$;

-- Hasta cuándo espera una persona para fichar (7 días después de irse de un
-- club oficial) y para fundar (30 días después de irse de un club que fundó, o
-- de que venciera). Mira también lo vencido sin asentar.
CREATE FUNCTION rival_club_waits(p_player uuid)
RETURNS TABLE (transfer_until timestamptz, found_until timestamptz)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH ends AS (
    SELECT cm.is_founder,
           COALESCE(cm.left_official, false) AS official,
           COALESCE(cm.left_at,
             CASE WHEN c.archived_at IS NULL AND c.activated_at IS NULL
                   AND now() >= c.created_at + interval '14 days'
                  THEN c.created_at + interval '14 days' END) AS ended_at
    FROM rival_club_members cm
    JOIN rival_clubs c ON c.id = cm.club_id
    WHERE cm.player_id = p_player
  )
  SELECT
    (SELECT max(e.ended_at + interval '7 days') FROM ends e
       WHERE e.official AND e.ended_at + interval '7 days' > now()),
    (SELECT max(e.ended_at + interval '30 days') FROM ends e
       WHERE e.is_founder AND e.ended_at + interval '30 days' > now())
$$;

-- Escritura sobre un club: sesión, candado de baja, carta (si se pide), el club
-- tomado y asentado, y recién después el rol (así dos capitanes no se cruzan).
CREATE FUNCTION rival_club_lock(p_club uuid, p_needs_card boolean)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_role  text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  IF p_needs_card THEN
    PERFORM rival_md_require_card(v_actor);
  END IF;
  PERFORM 1 FROM rival_clubs WHERE id = p_club FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  PERFORM rival_club_settle(p_club);
  SELECT cm.role INTO v_role FROM rival_club_members cm
    JOIN rival_clubs c ON c.id = cm.club_id
    WHERE cm.club_id = p_club AND cm.player_id = v_actor AND cm.left_at IS NULL
      AND c.archived_at IS NULL;
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  RETURN v_role;
END;
$$;

-- Después de que alguien se va (club ya tomado): siempre queda un capitán (el
-- subcapitán, si no el más antiguo); el subcapitán existe solo con 6 o más; un
-- club sin nadie se archiva (el de formación libera el nombre en el acto, el
-- oficial lo guarda 90 días).
CREATE FUNCTION rival_club_fix_roles(p_club uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM rival_club_members WHERE club_id = p_club AND left_at IS NULL;
  IF v_count = 0 THEN
    UPDATE rival_clubs
      SET archived_at = now(),
          name_released_at = CASE WHEN activated_at IS NULL THEN now() END
      WHERE id = p_club AND archived_at IS NULL;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM rival_club_members
                 WHERE club_id = p_club AND left_at IS NULL AND role = 'captain') THEN
    UPDATE rival_club_members SET role = 'captain'
      WHERE id = (
        SELECT cm.id FROM rival_club_members cm
        WHERE cm.club_id = p_club AND cm.left_at IS NULL
        ORDER BY (cm.role = 'vice') DESC, cm.joined_at, cm.id
        LIMIT 1
      );
  END IF;
  IF v_count < 6 THEN
    UPDATE rival_club_members SET role = 'player'
      WHERE club_id = p_club AND left_at IS NULL AND role = 'vice';
  END IF;
END;
$$;

-- ─── Lecturas ───────────────────────────────────────────────────────────────

-- Mi club (si tengo uno vigente) y mis esperas. Siempre una fila: sin club, las
-- columnas del club van en NULL. El link y sus plazos, solo al capitán.
CREATE FUNCTION rival_club_mine()
RETURNS TABLE (
  club_id            uuid,
  name               text,
  initials           text,
  shield             text,
  pattern            text,
  color_a            text,
  color_b            text,
  state              text,
  members            integer,
  created_at         timestamptz,
  activated_at       timestamptz,
  home_tenant_id     uuid,
  home_tenant_name   text,
  my_member_id       uuid,
  my_role            text,
  my_number          integer,
  invite_token       text,
  invite_paused      boolean,
  name_change_from   timestamptz,
  visual_change_from timestamptz,
  transfer_until     timestamptz,
  found_until        timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  w record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  SELECT * INTO w FROM rival_club_waits(v_actor);
  RETURN QUERY
  SELECT c.id, c.name, c.initials, c.shield, c.pattern, c.color_a, c.color_b, k.st,
         (SELECT count(*)::int FROM rival_club_members x
            WHERE x.club_id = c.id AND x.left_at IS NULL),
         c.created_at, c.activated_at, c.home_tenant_id, t.name,
         cm.id, cm.role, cm.number::int,
         CASE WHEN cm.role = 'captain' THEN c.invite_token END,
         CASE WHEN cm.role = 'captain' THEN c.invite_paused END,
         CASE WHEN cm.role <> 'captain' THEN NULL
              WHEN c.activated_at IS NULL OR now() < c.activated_at + interval '48 hours' THEN NULL
              WHEN c.name_changed_at IS NOT NULL
                   AND now() < c.name_changed_at + interval '180 days'
                THEN c.name_changed_at + interval '180 days'
              ELSE NULL END,
         CASE WHEN cm.role <> 'captain' OR c.activated_at IS NULL THEN NULL
              WHEN c.visual_changed_at IS NOT NULL
                   AND now() < c.visual_changed_at + interval '30 days'
                THEN c.visual_changed_at + interval '30 days'
              ELSE NULL END,
         w.transfer_until, w.found_until
  FROM (SELECT 1) one
  LEFT JOIN (rival_club_members cm JOIN rival_clubs c ON c.id = cm.club_id)
    ON cm.player_id = v_actor AND cm.left_at IS NULL
      AND rival_club_state(c.id) IN ('forming', 'official')
  LEFT JOIN LATERAL (SELECT rival_club_state(c.id) AS st) k ON c.id IS NOT NULL
  LEFT JOIN tenants t ON t.id = c.home_tenant_id;
END;
$$;

-- El plantel, solo para el plantel. Ninguna fila lleva `player_id`.
CREATE FUNCTION rival_club_roster(p_club uuid)
RETURNS TABLE (
  member_id  uuid,
  nickname   text,
  number     integer,
  role       text,
  is_founder boolean,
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
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF rival_club_state(p_club) IS DISTINCT FROM 'forming'
     AND rival_club_state(p_club) IS DISTINCT FROM 'official' THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM rival_club_members
                 WHERE club_id = p_club AND player_id = v_actor AND left_at IS NULL) THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  RETURN QUERY
  SELECT cm.id, COALESCE(pc.nickname, 'Jugador'), cm.number::int, cm.role, cm.is_founder,
         cm.player_id = v_actor
  FROM rival_club_members cm
  LEFT JOIN rival_player_cards pc ON pc.player_id = cm.player_id
  WHERE cm.club_id = p_club AND cm.left_at IS NULL
  ORDER BY (cm.role = 'captain') DESC, (cm.role = 'vice') DESC, cm.number, cm.id;
END;
$$;

-- Lo que ve quien abre el link para fichar, con sesión: nombre, escudo,
-- camiseta, cuántos son y qué números están tomados. Ningún dato de personas.
-- Link que no existe, pausado o de un club que ya no está: ninguna fila.
CREATE FUNCTION rival_club_invite_info(p_token text)
RETURNS TABLE (
  club_id        uuid,
  name           text,
  initials       text,
  shield         text,
  pattern        text,
  color_a        text,
  color_b        text,
  state          text,
  members        integer,
  taken_numbers  integer[],
  my_status      text,
  wait_until     timestamptz,
  other_name     text,
  other_initials text,
  other_shield   text,
  other_pattern  text,
  other_color_a  text,
  other_color_b  text,
  other_official boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  c       rival_clubs;
  v_state text;
  v_count integer;
  o       record;
  w       record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF p_token IS NULL OR p_token !~ '^[A-Z2-9]{32}$' THEN
    RETURN;
  END IF;
  SELECT * INTO c FROM rival_clubs x WHERE x.invite_token = p_token;
  IF NOT FOUND OR c.invite_paused THEN
    RETURN;
  END IF;
  v_state := rival_club_state(c.id);
  IF v_state NOT IN ('forming', 'official') THEN
    RETURN;
  END IF;
  SELECT count(*)::int INTO v_count FROM rival_club_members x
    WHERE x.club_id = c.id AND x.left_at IS NULL;
  -- Mi club vigente, si tengo (para "Ya jugás en …").
  SELECT oc.id, oc.name, oc.initials, oc.shield, oc.pattern, oc.color_a, oc.color_b,
         oc.activated_at IS NOT NULL AS official
    INTO o
    FROM rival_club_members cm
    JOIN rival_clubs oc ON oc.id = cm.club_id
    WHERE cm.player_id = v_actor AND cm.left_at IS NULL
      AND rival_club_state(oc.id) IN ('forming', 'official');
  SELECT * INTO w FROM rival_club_waits(v_actor);
  RETURN QUERY SELECT
    c.id, c.name, c.initials, c.shield, c.pattern, c.color_a, c.color_b, v_state, v_count,
    COALESCE((SELECT array_agg(x.number::int ORDER BY x.number) FROM rival_club_members x
               WHERE x.club_id = c.id AND x.left_at IS NULL), '{}'::int[]),
    CASE
      WHEN o.id = c.id THEN 'member'
      WHEN o.id IS NOT NULL THEN 'other_club'
      WHEN w.transfer_until IS NOT NULL THEN 'wait'
      WHEN v_count >= 25 THEN 'full'
      ELSE 'ok'
    END,
    CASE WHEN o.id IS NULL THEN w.transfer_until END,
    CASE WHEN o.id <> c.id THEN o.name END,
    CASE WHEN o.id <> c.id THEN o.initials END,
    CASE WHEN o.id <> c.id THEN o.shield END,
    CASE WHEN o.id <> c.id THEN o.pattern END,
    CASE WHEN o.id <> c.id THEN o.color_a END,
    CASE WHEN o.id <> c.id THEN o.color_b END,
    CASE WHEN o.id <> c.id THEN o.official END;
END;
$$;

-- ¿Está libre este nombre? Para avisar mientras se escribe; la que decide es la
-- escritura, con el candado del nombre. Un club en formación vencido sin
-- asentar ya no lo ocupa. `p_except`: el club propio, al renombrarlo.
CREATE FUNCTION rival_club_name_free(p_name text, p_except uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key text := rival_club_name_key(p_name);
BEGIN
  IF rival_actor() IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF v_key !~ '^[a-z0-9]{3,24}$' THEN
    RETURN false;
  END IF;
  RETURN NOT EXISTS (
    SELECT 1 FROM rival_clubs c
    WHERE c.name_key = v_key AND c.name_released_at IS NULL
      AND c.id IS DISTINCT FROM p_except
      AND rival_club_state(c.id) <> 'expired'
      AND NOT (c.archived_at IS NOT NULL AND now() >= c.archived_at + interval '90 days')
  );
END;
$$;

-- ─── Escrituras ─────────────────────────────────────────────────────────────

-- Fundar. El filtro de palabras del nombre lo aplica la app (name-filter.ts).
-- Orden: baja → nombre → clubes (el que tiene ese nombre y el mío) por id.
CREATE FUNCTION rival_club_create(
  p_name        text,
  p_initials    text,
  p_shield      text,
  p_pattern     text,
  p_color_a     text,
  p_color_b     text,
  p_home_tenant uuid,
  p_number      integer
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor  uuid := rival_actor();
  v_name   text := regexp_replace(btrim(COALESCE(p_name, '')), '\s+', ' ', 'g');
  v_key    text;
  v_holder uuid;
  v_mine   uuid;
  v_id     uuid;
  v_cons   text;
  w        record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  v_key := rival_club_name_key(v_name);
  IF char_length(v_name) NOT BETWEEN 3 AND 24 OR v_name ~ '[[:cntrl:]]'
     OR v_key !~ '^[a-z0-9]{3,24}$'
     OR p_number IS NULL OR p_number NOT BETWEEN 1 AND 99 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  IF p_home_tenant IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tenants WHERE id = p_home_tenant) THEN
    RAISE EXCEPTION 'rival_tenant_unavailable';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('rival_club_name:' || v_key, 0));
  SELECT id INTO v_holder FROM rival_clubs WHERE name_key = v_key AND name_released_at IS NULL;
  SELECT club_id INTO v_mine FROM rival_club_members WHERE player_id = v_actor AND left_at IS NULL;
  PERFORM 1 FROM rival_clubs WHERE id IN (v_holder, v_mine) ORDER BY id FOR NO KEY UPDATE;
  IF v_holder IS NOT NULL THEN
    PERFORM rival_club_settle(v_holder);
  END IF;
  IF v_mine IS NOT NULL AND v_mine IS DISTINCT FROM v_holder THEN
    PERFORM rival_club_settle(v_mine);
  END IF;

  IF EXISTS (SELECT 1 FROM rival_club_members WHERE player_id = v_actor AND left_at IS NULL) THEN
    RAISE EXCEPTION 'rival_club_already';
  END IF;
  SELECT * INTO w FROM rival_club_waits(v_actor);
  IF w.transfer_until IS NOT NULL OR w.found_until IS NOT NULL THEN
    RAISE EXCEPTION 'rival_club_wait';
  END IF;
  IF EXISTS (SELECT 1 FROM rival_clubs WHERE name_key = v_key AND name_released_at IS NULL) THEN
    RAISE EXCEPTION 'rival_club_name_taken';
  END IF;

  BEGIN
    INSERT INTO rival_clubs (
      name, name_key, initials, shield, pattern, color_a, color_b, home_tenant_id, invite_token
    ) VALUES (
      v_name, v_key, upper(btrim(COALESCE(p_initials, ''))), p_shield, p_pattern,
      p_color_a, p_color_b, p_home_tenant, rival_club_new_token()
    )
    RETURNING id INTO v_id;
    INSERT INTO rival_club_members (club_id, player_id, role, number, is_founder)
    VALUES (v_id, v_actor, 'captain', p_number, true);
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_cons = CONSTRAINT_NAME;
      IF v_cons = 'uq_rival_clubs_name' THEN
        RAISE EXCEPTION 'rival_club_name_taken';
      ELSIF v_cons = 'uq_rival_club_members_player' THEN
        RAISE EXCEPTION 'rival_club_already';
      END IF;
      RAISE;
    WHEN check_violation THEN
      RAISE EXCEPTION 'rival_invalid_input';
  END;
  RETURN v_id;
END;
$$;

-- Fichar por el link. La quinta cuenta activa el club acá mismo, con el club
-- tomado: dos altas a la vez no pasan el tope de 25 ni repiten número.
CREATE FUNCTION rival_club_join(p_token text, p_number integer)
RETURNS TABLE (club_id uuid, activated boolean, members integer)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := rival_actor();
  v_club  uuid;
  v_mine  uuid;
  c       rival_clubs;
  v_count integer;
  v_cons  text;
  w       record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_number IS NULL OR p_number NOT BETWEEN 1 AND 99 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF p_token IS NULL OR p_token !~ '^[A-Z2-9]{32}$' THEN
    RAISE EXCEPTION 'rival_club_link_invalid';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);

  SELECT x.id INTO v_club FROM rival_clubs x WHERE x.invite_token = p_token;
  IF v_club IS NULL THEN
    RAISE EXCEPTION 'rival_club_link_invalid';
  END IF;
  SELECT x.club_id INTO v_mine FROM rival_club_members x
    WHERE x.player_id = v_actor AND x.left_at IS NULL;
  PERFORM 1 FROM rival_clubs x WHERE x.id IN (v_club, v_mine) ORDER BY x.id FOR NO KEY UPDATE;
  PERFORM rival_club_settle(v_club);
  IF v_mine IS NOT NULL AND v_mine <> v_club THEN
    PERFORM rival_club_settle(v_mine);
  END IF;

  -- Releído con el club tomado: el link pudo cambiar o pausarse en el medio.
  SELECT * INTO c FROM rival_clubs x WHERE x.id = v_club;
  IF c.invite_token <> p_token OR c.invite_paused OR c.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'rival_club_link_invalid';
  END IF;
  SELECT count(*)::int INTO v_count FROM rival_club_members x
    WHERE x.club_id = v_club AND x.left_at IS NULL;

  SELECT x.club_id INTO v_mine FROM rival_club_members x
    WHERE x.player_id = v_actor AND x.left_at IS NULL;
  IF v_mine = v_club THEN
    -- Ya estaba: no es un error (doble toque).
    RETURN QUERY SELECT v_club, false, v_count;
    RETURN;
  ELSIF v_mine IS NOT NULL THEN
    RAISE EXCEPTION 'rival_club_already';
  END IF;
  SELECT * INTO w FROM rival_club_waits(v_actor);
  IF w.transfer_until IS NOT NULL THEN
    RAISE EXCEPTION 'rival_club_wait';
  END IF;
  IF v_count >= 25 THEN
    RAISE EXCEPTION 'rival_club_full';
  END IF;
  IF EXISTS (SELECT 1 FROM rival_club_members x
             WHERE x.club_id = v_club AND x.left_at IS NULL AND x.number = p_number) THEN
    RAISE EXCEPTION 'rival_club_number_taken';
  END IF;

  -- Dos fichajes de la misma persona en dos clubes a la vez: cada uno toma su
  -- club, así que el que pierde choca con el único por persona.
  BEGIN
    INSERT INTO rival_club_members (club_id, player_id, role, number)
    VALUES (v_club, v_actor, 'player', p_number);
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_cons = CONSTRAINT_NAME;
      IF v_cons = 'uq_rival_club_members_player' THEN
        RAISE EXCEPTION 'rival_club_already';
      ELSIF v_cons = 'uq_rival_club_members_number' THEN
        RAISE EXCEPTION 'rival_club_number_taken';
      END IF;
      RAISE;
  END;
  v_count := v_count + 1;
  IF c.activated_at IS NULL AND v_count >= 5 THEN
    UPDATE rival_clubs SET activated_at = now() WHERE id = v_club;
    RETURN QUERY SELECT v_club, true, v_count;
    RETURN;
  END IF;
  RETURN QUERY SELECT v_club, false, v_count;
END;
$$;

-- Mi número.
CREATE FUNCTION rival_club_set_number(p_club uuid, p_number integer)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_number IS NULL OR p_number NOT BETWEEN 1 AND 99 THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_club_lock(p_club, true);
  IF EXISTS (SELECT 1 FROM rival_club_members
             WHERE club_id = p_club AND left_at IS NULL AND number = p_number
               AND player_id <> rival_actor()) THEN
    RAISE EXCEPTION 'rival_club_number_taken';
  END IF;
  UPDATE rival_club_members SET number = p_number
    WHERE club_id = p_club AND player_id = rival_actor() AND left_at IS NULL;
END;
$$;

-- Nombre y siglas, solo el capitán. Libre mientras se forma y las primeras 48 h
-- de oficial; después, una vez cada 180 días. Orden: baja → nombre nuevo →
-- clubes (el mío y el que tenga ese nombre) por id.
CREATE FUNCTION rival_club_rename(p_club uuid, p_name text, p_initials text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor  uuid := rival_actor();
  v_name   text := regexp_replace(btrim(COALESCE(p_name, '')), '\s+', ' ', 'g');
  v_key    text;
  v_holder uuid;
  c        rival_clubs;
  v_free   boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'rival_no_session';
  END IF;
  IF pg_trigger_depth() > 0 THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  v_key := rival_club_name_key(v_name);
  IF char_length(v_name) NOT BETWEEN 3 AND 24 OR v_name ~ '[[:cntrl:]]'
     OR v_key !~ '^[a-z0-9]{3,24}$' THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM rival_md_require_card(v_actor);
  PERFORM pg_advisory_xact_lock(hashtextextended('rival_club_name:' || v_key, 0));
  SELECT id INTO v_holder FROM rival_clubs
    WHERE name_key = v_key AND name_released_at IS NULL AND id <> p_club;
  PERFORM 1 FROM rival_clubs WHERE id IN (p_club, v_holder) ORDER BY id FOR NO KEY UPDATE;
  IF v_holder IS NOT NULL THEN
    PERFORM rival_club_settle(v_holder);
  END IF;
  IF rival_club_lock(p_club, true) <> 'captain' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  SELECT * INTO c FROM rival_clubs WHERE id = p_club;
  v_free := c.activated_at IS NULL OR now() < c.activated_at + interval '48 hours';
  IF NOT v_free AND c.name_changed_at IS NOT NULL
     AND now() < c.name_changed_at + interval '180 days' THEN
    RAISE EXCEPTION 'rival_club_too_soon';
  END IF;
  IF v_key <> c.name_key AND EXISTS (
    SELECT 1 FROM rival_clubs WHERE name_key = v_key AND name_released_at IS NULL AND id <> p_club
  ) THEN
    RAISE EXCEPTION 'rival_club_name_taken';
  END IF;
  BEGIN
    UPDATE rival_clubs SET
        name = v_name,
        name_key = v_key,
        initials = upper(btrim(COALESCE(p_initials, ''))),
        name_changed_at = CASE WHEN v_free THEN name_changed_at ELSE now() END
      WHERE id = p_club;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'rival_club_name_taken';
    WHEN check_violation THEN
      RAISE EXCEPTION 'rival_invalid_input';
  END;
END;
$$;

-- Escudo, camiseta y complejo de local, solo el capitán. Libre mientras se
-- forma; de oficial, una vez cada 30 días.
CREATE FUNCTION rival_club_set_visual(
  p_club        uuid,
  p_shield      text,
  p_pattern     text,
  p_color_a     text,
  p_color_b     text,
  p_home_tenant uuid
)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c rival_clubs;
BEGIN
  IF rival_club_lock(p_club, true) <> 'captain' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_home_tenant IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tenants WHERE id = p_home_tenant) THEN
    RAISE EXCEPTION 'rival_tenant_unavailable';
  END IF;
  SELECT * INTO c FROM rival_clubs WHERE id = p_club;
  IF c.activated_at IS NOT NULL AND c.visual_changed_at IS NOT NULL
     AND now() < c.visual_changed_at + interval '30 days' THEN
    RAISE EXCEPTION 'rival_club_too_soon';
  END IF;
  BEGIN
    UPDATE rival_clubs SET
        shield = p_shield, pattern = p_pattern, color_a = p_color_a, color_b = p_color_b,
        home_tenant_id = p_home_tenant,
        visual_changed_at = CASE WHEN activated_at IS NULL THEN visual_changed_at ELSE now() END
      WHERE id = p_club;
  EXCEPTION
    WHEN check_violation OR not_null_violation THEN
      RAISE EXCEPTION 'rival_invalid_input';
  END;
END;
$$;

-- Roles, solo el capitán: 'vice' (con 6 o más; reemplaza al que había),
-- 'player' (le saca el subcapitán) o 'captain' (le pasa la capitanía y queda de
-- jugador).
CREATE FUNCTION rival_club_set_role(p_club uuid, p_member uuid, p_role text)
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
  IF p_role IS NULL OR p_role NOT IN ('vice', 'player', 'captain') THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF rival_club_lock(p_club, true) <> 'captain' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  SELECT player_id INTO v_target FROM rival_club_members
    WHERE club_id = p_club AND id = p_member AND left_at IS NULL;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'rival_not_found';
  END IF;
  IF v_target = v_actor THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  IF p_role = 'vice' THEN
    IF (SELECT count(*) FROM rival_club_members WHERE club_id = p_club AND left_at IS NULL) < 6 THEN
      RAISE EXCEPTION 'rival_club_too_few';
    END IF;
    UPDATE rival_club_members SET role = 'player'
      WHERE club_id = p_club AND left_at IS NULL AND role = 'vice' AND id <> p_member;
    UPDATE rival_club_members SET role = 'vice' WHERE id = p_member;
  ELSIF p_role = 'player' THEN
    UPDATE rival_club_members SET role = 'player' WHERE id = p_member AND role = 'vice';
  ELSE
    UPDATE rival_club_members SET role = 'player'
      WHERE club_id = p_club AND player_id = v_actor AND left_at IS NULL;
    UPDATE rival_club_members SET role = 'captain' WHERE id = p_member;
  END IF;
END;
$$;

-- Sacar a alguien, solo el capitán. Si el club es oficial, espera 7 días para
-- fichar en otro.
CREATE FUNCTION rival_club_remove(p_club uuid, p_member uuid)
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
END;
$$;

-- Irse. Si el capitán se va y quedan otros, elige quién queda (si no elige o
-- elige mal: el subcapitán, si no el más antiguo). No pide aceptar las reglas
-- nuevas: es irse.
CREATE FUNCTION rival_club_leave(p_club uuid, p_successor uuid)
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
END;
$$;

-- El link para fichar, solo el capitán: uno nuevo (el anterior deja de andar)
-- o pausarlo.
CREATE FUNCTION rival_club_rotate_invite(p_club uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token text := rival_club_new_token();
BEGIN
  IF rival_club_lock(p_club, true) <> 'captain' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  UPDATE rival_clubs SET invite_token = v_token, invite_paused = false WHERE id = p_club;
  RETURN v_token;
END;
$$;

CREATE FUNCTION rival_club_pause_invite(p_club uuid, p_paused boolean)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_paused IS NULL THEN
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
  IF rival_club_lock(p_club, true) <> 'captain' THEN
    RAISE EXCEPTION 'rival_forbidden_transition';
  END IF;
  UPDATE rival_clubs SET invite_paused = p_paused WHERE id = p_club;
END;
$$;

-- ─── Moderación (redefine la 136) ───────────────────────────────────────────
-- Misma firma y mismos permisos (solo el worker). Suma 'club': un nombre que no
-- cumple pasa a "Club" más 6 símbolos del id, con siglas "CL", y el capitán
-- puede ponerle otro en el acto. El paso a mano está en docs/guias/runbook.md.
CREATE OR REPLACE FUNCTION rival_name_reset(p_kind text, p_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text;
BEGIN
  IF p_kind = 'fijo' THEN
    UPDATE rival_fijos f SET
        name_is_custom = false,
        name = rival_fijo_auto_name(f.weekday, f.local_time, t.name)
      FROM tenants t
      WHERE f.id = p_id AND t.id = f.tenant_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'rival_not_found';
    END IF;
  ELSIF p_kind = 'club' THEN
    v_name := 'Club ' || upper(substr(replace(p_id::text, '-', ''), 1, 6));
    UPDATE rival_clubs SET
        name = v_name,
        name_key = rival_club_name_key(v_name),
        initials = 'CL',
        name_changed_at = NULL
      WHERE id = p_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'rival_not_found';
    END IF;
  ELSE
    RAISE EXCEPTION 'rival_invalid_input';
  END IF;
END;
$$;

-- ─── Baja de cuenta (redefine la 137) ───────────────────────────────────────
-- Cambia el orden de candados: ahora toma PRIMERO sus clubes (en orden de id),
-- después sus Fijos y al final los partidos. De cada club pasa la capitanía
-- (subcapitán, si no el más antiguo), borra TODAS sus membresías (también las
-- cerradas) y archiva el club que queda sin nadie. El resto del cuerpo es el de
-- la 137.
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
                   WHERE cm.player_id = p_player AND cm.left_at IS NULL)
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
-- Mismo patrón que la 137. Las dos redefinidas conservan los permisos que ya
-- tenían (rival_name_reset: solo el worker; rival_md_release_player: nadie).
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'rival_club_name_key(text)',
    'rival_club_new_token()',
    'rival_club_state(uuid)',
    'rival_club_settle(uuid)',
    'rival_club_waits(uuid)',
    'rival_club_lock(uuid, boolean)',
    'rival_club_fix_roles(uuid)',
    'rival_club_mine()',
    'rival_club_roster(uuid)',
    'rival_club_invite_info(text)',
    'rival_club_name_free(text, uuid)',
    'rival_club_create(text, text, text, text, text, text, uuid, integer)',
    'rival_club_join(text, integer)',
    'rival_club_set_number(uuid, integer)',
    'rival_club_rename(uuid, text, text)',
    'rival_club_set_visual(uuid, text, text, text, text, uuid)',
    'rival_club_set_role(uuid, uuid, text)',
    'rival_club_remove(uuid, uuid)',
    'rival_club_leave(uuid, uuid)',
    'rival_club_rotate_invite(uuid)',
    'rival_club_pause_invite(uuid, boolean)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  FOREACH f IN ARRAY ARRAY[
    'rival_club_mine()',
    'rival_club_roster(uuid)',
    'rival_club_invite_info(text)',
    'rival_club_name_free(text, uuid)',
    'rival_club_create(text, text, text, text, text, text, uuid, integer)',
    'rival_club_join(text, integer)',
    'rival_club_set_number(uuid, integer)',
    'rival_club_rename(uuid, text, text)',
    'rival_club_set_visual(uuid, text, text, text, text, uuid)',
    'rival_club_set_role(uuid, uuid, text)',
    'rival_club_remove(uuid, uuid)',
    'rival_club_leave(uuid, uuid)',
    'rival_club_rotate_invite(uuid)',
    'rival_club_pause_invite(uuid, boolean)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;
END $$;
