-- 150: "Se busca" desde el panel — el complejo publica que a un turno ya reservado le falta
-- rival, arquero o jugadores. docs/producto/reservas-y-grilla.md.
--
-- Aditiva: tres tablas nuevas (`match_calls`, `match_call_contacts`, `match_call_signups`),
-- funciones `match_call_*` y la fila global del flag `match_calls`. No toca `bookings` ni las
-- tablas de RIVAL: solo las lee.
--
-- Régimen: RLS + FORCE por complejo. El staff publica y cierra con la policy; quien se anota (y
-- quien mira sin sesión) llega solo por funciones SECURITY DEFINER.
--
-- El número de quien lo pidió (Ley 25.326): tabla aparte, para borrarlo sin tocar el aviso. Lo
-- entrega solo `match_call_contact`, a quien se anotó con su cuenta y mientras el aviso está
-- abierto. Se borra al cerrar el aviso o en la limpieza diaria. Como mucho 10 cuentas por aviso
-- lo llegan a ver: las que se bajaron siguen contando.
--
-- `match_call_signups.player_id` NO es legible para el rol web (permiso por columna, como
-- `reviews`, migr. 084): el complejo ve cuántos se anotaron, no quiénes.
--
-- Si un aviso está abierto se DERIVA al leer (`match_call_is_open`): sin jobs que lo cierren.
--
-- Orden de candados: baja de cuenta → anotarse (por jugador) → aviso.
--
-- Rollback manual: DROP de las funciones match_call_*; DROP TABLE match_call_signups,
-- match_call_contacts, match_calls; DELETE FROM feature_flags WHERE key = 'match_calls'.

-- ─── Tablas ─────────────────────────────────────────────────────────────────

-- `starts_at` es una foto de la hora del turno al publicar: si el turno se mueve, el aviso deja
-- de valer (la gente se anotó para otra hora) y se publica de nuevo.
CREATE TABLE match_calls (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid        NOT NULL REFERENCES tenants(id),
  booking_id       uuid        NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  starts_at        timestamptz NOT NULL,
  kind             text        NOT NULL,
  players_wanted   smallint,
  created_by_staff uuid        NOT NULL REFERENCES staff_users(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  closed_at        timestamptz,
  -- `found` = "Ya conseguí"; `replaced` = se publicó otro para el mismo turno.
  closed_reason    text,
  CONSTRAINT match_calls_kind_check CHECK (kind IN ('rival', 'goalkeeper', 'players')),
  CONSTRAINT match_calls_wanted_check CHECK (
    CASE WHEN kind = 'players' THEN players_wanted IS NOT NULL AND players_wanted BETWEEN 1 AND 21
         ELSE players_wanted IS NULL END),
  CONSTRAINT match_calls_closed_check CHECK (
    (closed_at IS NULL) = (closed_reason IS NULL)
    AND (closed_reason IS NULL OR closed_reason IN ('found', 'replaced')))
);
CREATE UNIQUE INDEX uq_match_calls_open ON match_calls (booking_id) WHERE closed_at IS NULL;
CREATE INDEX idx_match_calls_tenant_starts ON match_calls (tenant_id, starts_at);
CREATE INDEX idx_match_calls_booking ON match_calls (booking_id);

CREATE TABLE match_call_contacts (
  call_id         uuid        PRIMARY KEY REFERENCES match_calls(id) ON DELETE CASCADE,
  tenant_id       uuid        NOT NULL REFERENCES tenants(id),
  whatsapp_digits text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT match_call_contacts_digits_check CHECK (whatsapp_digits ~ '^[0-9]{8,15}$')
);
CREATE INDEX idx_match_call_contacts_tenant ON match_call_contacts (tenant_id);

CREATE TABLE match_call_signups (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid        NOT NULL REFERENCES tenants(id),
  call_id    uuid        NOT NULL REFERENCES match_calls(id) ON DELETE CASCADE,
  player_id  uuid        NOT NULL REFERENCES players(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  left_at    timestamptz,
  CONSTRAINT uq_match_call_signups UNIQUE (call_id, player_id)
);
CREATE INDEX idx_match_call_signups_player ON match_call_signups (player_id);
CREATE INDEX idx_match_call_signups_tenant ON match_call_signups (tenant_id);

COMMENT ON TABLE match_calls IS
  'Aviso "Se busca" que publica el complejo para un turno reservado. Abierto o cerrado se deriva con match_call_is_open.';
COMMENT ON TABLE match_call_contacts IS
  'WhatsApp de quien le pidió el aviso al complejo. Lo lee solo quien se anotó (match_call_contact). Se borra al cerrar.';
COMMENT ON TABLE match_call_signups IS
  'Quién se anotó. player_id no es legible para turnogol_app: el complejo ve cuántos, no quiénes.';

DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['match_calls', 'match_call_contacts', 'match_call_signups'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_app', 'turnogol_worker'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
    -- El worker exporta, borra y purga.
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
      EXECUTE format('GRANT SELECT, DELETE ON %I TO turnogol_worker', t);
    END IF;
  END LOOP;
END $$;

CREATE POLICY match_calls_tenant ON match_calls FOR ALL TO turnogol_app
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
CREATE POLICY match_call_contacts_tenant ON match_call_contacts FOR ALL TO turnogol_app
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
CREATE POLICY match_call_signups_tenant ON match_call_signups FOR SELECT TO turnogol_app
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Un aviso se cierra, no se borra.
GRANT SELECT, INSERT ON match_calls TO turnogol_app;
GRANT UPDATE (closed_at, closed_reason) ON match_calls TO turnogol_app;
GRANT SELECT, INSERT, DELETE ON match_call_contacts TO turnogol_app;
GRANT SELECT (id, tenant_id, call_id, created_at, left_at) ON match_call_signups TO turnogol_app;

-- ─── ¿Sigue abierto? ────────────────────────────────────────────────────────

-- Sin SECURITY DEFINER: el staff la usa bajo su RLS, y las funciones de abajo con la suya.
CREATE FUNCTION match_call_is_open(p_call uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM match_calls c
    JOIN bookings b ON b.id = c.booking_id AND b.tenant_id = c.tenant_id
    JOIN tenants tn ON tn.id = c.tenant_id
    WHERE c.id = p_call
      AND c.closed_at IS NULL
      AND b.status = 'confirmed'
      AND b.type IN ('spontaneous', 'fixed')
      AND b.starts_at = c.starts_at
      AND b.starts_at > now()
      AND tn.status::text IN ('active', 'trialing', 'past_due', 'canceled', 'trial_expired', 'free')
  )
$$;

-- ─── Lecturas públicas ──────────────────────────────────────────────────────

-- La página del link, con o sin sesión. Sin personas ni números. Sin fila = no existe.
-- `viewer`: 'joined' = ya se anotó; 'own' = el turno es suyo; 'left' = se bajó
-- y su lugar sigue contado, así que puede volver aunque esté completo; NULL = nadie en particular.
CREATE FUNCTION match_call_public(p_call uuid)
RETURNS TABLE (
  id             uuid,
  tenant_id      uuid,
  tenant_slug    text,
  tenant_name    text,
  tenant_address text,
  tenant_city    text,
  court_name     text,
  format         integer,
  starts_at      timestamptz,
  kind           text,
  players_wanted integer,
  is_open        boolean,
  is_full        boolean,
  viewer         text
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
  RETURN QUERY
  SELECT c.id, tn.id, tn.slug::text, tn.name::text, tn.address::text, tn.city::text,
         ct.name::text, ct.format::integer, c.starts_at, c.kind, c.players_wanted::integer,
         match_call_is_open(c.id)
           -- A quien tiene un bloqueo con el dueño del turno se le dice lo mismo que a quien
           -- llega tarde.
           AND NOT (v_actor IS NOT NULL AND b.player_id IS NOT NULL
                    AND rival_blocked_pair(v_actor, b.player_id)),
         (SELECT count(*) FROM match_call_signups s WHERE s.call_id = c.id) >= 10,
         CASE
           WHEN v_actor IS NULL THEN NULL
           WHEN b.player_id = v_actor THEN 'own'
           WHEN EXISTS (SELECT 1 FROM match_call_signups s
                        WHERE s.call_id = c.id AND s.player_id = v_actor AND s.left_at IS NULL)
             THEN 'joined'
           WHEN EXISTS (SELECT 1 FROM match_call_signups s
                        WHERE s.call_id = c.id AND s.player_id = v_actor)
             THEN 'left'
         END
  FROM match_calls c
  JOIN bookings b ON b.id = c.booking_id
  JOIN courts ct ON ct.id = b.court_id
  JOIN tenants tn ON tn.id = c.tenant_id
  WHERE c.id = p_call
    AND tn.status::text IN ('active', 'trialing', 'past_due', 'canceled', 'trial_expired', 'free');
END;
$$;

-- Los avisos abiertos de un complejo, para su página. Sin personas. Si el partido ya tiene su
-- propio aviso de RIVAL abierto, sale solo ese.
CREATE FUNCTION match_call_feed(p_tenant uuid, p_limit integer DEFAULT 20)
RETURNS TABLE (
  id             uuid,
  starts_at      timestamptz,
  format         integer,
  kind           text,
  players_wanted integer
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
  RETURN QUERY
  SELECT c.id, c.starts_at, ct.format::integer, c.kind, c.players_wanted::integer
  FROM match_calls c
  JOIN bookings b ON b.id = c.booking_id
  JOIN courts ct ON ct.id = b.court_id
  WHERE c.tenant_id = p_tenant
    AND c.closed_at IS NULL
    AND c.starts_at > now()
    AND match_call_is_open(c.id)
    AND (SELECT count(*) FROM match_call_signups s WHERE s.call_id = c.id) < 10
    AND (v_actor IS NULL OR b.player_id IS NULL OR (
      b.player_id <> v_actor AND NOT rival_blocked_pair(v_actor, b.player_id)))
    AND NOT EXISTS (
      SELECT 1 FROM rival_matchdays m
      JOIN rival_searches q ON q.matchday_id = m.id AND q.closed_at IS NULL AND q.hidden_at IS NULL
      CROSS JOIN LATERAL rival_search_state(q.id) st
      WHERE m.booking_id = b.id AND m.status = 'open' AND st.is_open)
  ORDER BY c.starts_at, c.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
END;
$$;

-- ─── Anotarse ───────────────────────────────────────────────────────────────

-- Hasta 10 cuentas por aviso y 5 avisos abiertos por cuenta. En los dos casos cuentan también las
-- bajas: si no, bajándose y anotándose de nuevo se juntaban números sin límite.
CREATE FUNCTION match_call_join(p_call uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := rival_actor();
  v_owner uuid;
  c       match_calls;
  s       match_call_signups;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'match_call_no_session';
  END IF;
  -- El candado de la baja, compartido: nadie queda anotado con la cuenta borrada.
  PERFORM rival_md_guard_removal(v_actor);
  PERFORM pg_advisory_xact_lock(hashtextextended('match_call_join:' || v_actor::text, 0));

  SELECT * INTO c FROM match_calls WHERE id = p_call FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'match_call_not_found';
  END IF;
  SELECT b.player_id INTO v_owner FROM bookings b WHERE b.id = c.booking_id;
  IF v_owner = v_actor THEN
    RAISE EXCEPTION 'match_call_own';
  END IF;
  IF NOT match_call_is_open(c.id)
     OR (v_owner IS NOT NULL AND rival_blocked_pair(v_actor, v_owner)) THEN
    RAISE EXCEPTION 'match_call_closed';
  END IF;
  IF rival_is_banned(v_actor, c.tenant_id)
     OR NOT EXISTS (SELECT 1 FROM players p WHERE p.id = v_actor AND p.status = 'active') THEN
    RAISE EXCEPTION 'match_call_banned';
  END IF;
  IF rival_is_suspended(v_actor) THEN
    RAISE EXCEPTION 'match_call_suspended';
  END IF;

  SELECT * INTO s FROM match_call_signups WHERE call_id = c.id AND player_id = v_actor;
  IF FOUND THEN
    -- Doble toque, o vuelve quien se había bajado: su lugar ya estaba contado.
    UPDATE match_call_signups SET left_at = NULL WHERE id = s.id AND left_at IS NOT NULL;
    RETURN;
  END IF;

  IF (SELECT count(*) FROM match_call_signups x WHERE x.call_id = c.id) >= 10 THEN
    RAISE EXCEPTION 'match_call_full';
  END IF;
  IF (SELECT count(*) FROM match_call_signups x
        WHERE x.player_id = v_actor AND match_call_is_open(x.call_id)) >= 5 THEN
    RAISE EXCEPTION 'match_call_limit';
  END IF;

  INSERT INTO match_call_signups (tenant_id, call_id, player_id)
    VALUES (c.tenant_id, c.id, v_actor);
END;
$$;

-- "Ya no puedo ir". Idempotente.
CREATE FUNCTION match_call_leave(p_call uuid)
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
    RAISE EXCEPTION 'match_call_no_session';
  END IF;
  UPDATE match_call_signups SET left_at = now()
    WHERE call_id = p_call AND player_id = v_actor AND left_at IS NULL;
END;
$$;

-- A quién escribirle: el número de quien lo pidió o, sin él (`requester_digits` NULL), los del
-- complejo. Sin fila = no está anotado, el aviso no está abierto o ya no puede (suspendido,
-- bloqueado): los mismos filtros que al anotarse, releídos en cada visita.
CREATE FUNCTION match_call_contact(p_call uuid)
RETURNS TABLE (requester_digits text, tenant_whatsapp text, tenant_phone text)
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
    RETURN;
  END IF;
  RETURN QUERY
  SELECT k.whatsapp_digits, tn.whatsapp::text, tn.phone::text
  FROM match_calls c
  JOIN bookings b ON b.id = c.booking_id
  JOIN tenants tn ON tn.id = c.tenant_id
  JOIN match_call_signups s
    ON s.call_id = c.id AND s.player_id = v_actor AND s.left_at IS NULL
  JOIN players p ON p.id = v_actor AND p.status = 'active'
  LEFT JOIN match_call_contacts k ON k.call_id = c.id
  WHERE c.id = p_call
    AND match_call_is_open(c.id)
    AND NOT rival_is_banned(v_actor, c.tenant_id)
    AND NOT rival_is_suspended(v_actor)
    AND (b.player_id IS NULL OR NOT rival_blocked_pair(v_actor, b.player_id));
END;
$$;

DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'match_call_is_open(uuid)',
    'match_call_public(uuid)',
    'match_call_feed(uuid, integer)',
    'match_call_join(uuid)',
    'match_call_leave(uuid)',
    'match_call_contact(uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'turnogol_worker'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO turnogol_app', f);
  END LOOP;
END $$;

-- ─── Feature flag ───────────────────────────────────────────────────────────

-- Prendido para todos (decisión del dueño, 2026-12-26). Apagarlo esconde la opción del panel y
-- apaga los links sin volver a publicar.
INSERT INTO feature_flags (key, value, tenant_id)
SELECT 'match_calls', true, NULL
WHERE NOT EXISTS (
  SELECT 1 FROM feature_flags WHERE key = 'match_calls' AND tenant_id IS NULL
);
