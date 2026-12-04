-- 126: alta en campo, parte 2 (docs/decisions/2026-11-30-vendedores.md).
--
-- Tres cosas, todas inertes hasta que el código las use:
--
-- 1. Candado del borrador. El rol web (`turnogol_app`) no puede crear un
--    complejo en `draft` ni sacarlo de `draft` (ni meterlo). El borrador lo
--    crea y lo entrega solo el pool worker, después de validar al super admin o
--    al dueño que reclama el link. Decide por `current_user` y no por un GUC:
--    `turnogol_app` tiene TEMP y puede fabricar GUCs (mismo motivo que RIVAL,
--    `.claude/rules/tablas-y-rls.md`). El trigger es SECURITY INVOKER a
--    propósito: `current_user` tiene que ser el rol de la sesión.
--
-- 2. `tenant_handoffs`: el link de un solo uso con el que el dueño reclama el
--    borrador. Guarda el hash del token, nunca el token. Del sistema, como
--    `player_reminder_sends` (114): RLS + FORCE sin policies y cero permisos
--    para la app; la lee y escribe solo el worker. Un solo link abierto por
--    complejo (índice único parcial): emitir uno nuevo revoca el anterior. El
--    vendedor (`seller_id`) se suma cuando exista la tabla de vendedores.
--
-- 3. `staff_users.terms_accepted_at` / `terms_version`: hoy no hay registro de
--    que el staff aceptó los términos. Lo llena el reclamo del link. Nulos para
--    el staff existente.
--
-- Rollback: DROP TRIGGER tenants_draft_guard ON tenants; DROP FUNCTION
-- tenants_draft_guard_fn(); DROP TABLE tenant_handoffs; ALTER TABLE staff_users
-- DROP COLUMN terms_accepted_at, DROP COLUMN terms_version.

-- ─── 1. Candado del borrador ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION tenants_draft_guard_fn()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user <> 'turnogol_app' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.status = 'draft' THEN
    RAISE EXCEPTION 'tenant_draft_forbidden' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND (OLD.status = 'draft') IS DISTINCT FROM (NEW.status = 'draft') THEN
    RAISE EXCEPTION 'tenant_draft_forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER tenants_draft_guard
  BEFORE INSERT OR UPDATE OF status ON tenants
  FOR EACH ROW EXECUTE FUNCTION tenants_draft_guard_fn();

-- ─── 2. Links de entrega ────────────────────────────────────────────────────
CREATE TABLE tenant_handoffs (
  id                         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                  uuid        NOT NULL REFERENCES tenants(id),
  created_by_system_admin_id uuid        REFERENCES system_admins(id),
  token_hash                 text        NOT NULL UNIQUE,
  owner_email                text        NOT NULL,
  expires_at                 timestamptz NOT NULL,
  consumed_at                timestamptz,
  revoked_at                 timestamptz,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  CHECK (consumed_at IS NULL OR revoked_at IS NULL)
);
CREATE UNIQUE INDEX tenant_handoffs_one_open_per_tenant
  ON tenant_handoffs (tenant_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

ALTER TABLE tenant_handoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_handoffs FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_handoffs TO turnogol_worker;
REVOKE ALL ON tenant_handoffs FROM PUBLIC;
-- 037 da CRUD por default a turnogol_app en toda tabla nueva: se le saca acá.
REVOKE ALL ON tenant_handoffs FROM turnogol_app;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON tenant_handoffs FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON tenant_handoffs FROM authenticated;
  END IF;
END $$;

-- ─── 3. Términos aceptados por el staff ─────────────────────────────────────
ALTER TABLE staff_users
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS terms_version text;
