-- 132: vendedores de TurnoGol, partes 1 y 2 (docs/decisions/2026-11-30-vendedores.md,
-- diseño en docs/planning/2026-11-30-vendedores-diseno.md §3 y §4.3).
--
-- Inerte: ningún código escribe estas tablas hasta el PR que las usa, y ese PR
-- queda detrás del flag `sellers`, que nace apagado acá.
--
-- 1. `sellers`: el vendedor. No es super admin ni staff de ningún complejo. Tiene
--    su cuenta de Auth (`auth_user_id`, claims `is_seller` + `seller_id`) y una
--    fila propia en `staff_users` con un mail sintético (`staff_user_id`), para
--    que la auditoría y las claves foráneas de lo que carga lleven su identidad.
--    Sin texto libre (nunca texto libre sobre personas).
--
-- 2. `tenant_sellers`: qué complejo armó cada vendedor. Una fila por complejo;
--    nace con el borrador y `handed_off_at` se llena cuando el dueño lo reclama.
--    Va aparte de `tenants` porque `tenants` es global y sin RLS: el rol web
--    podría reescribir la atribución. Acá el rol web no tiene ningún permiso.
--
-- 3. `tenant_handoffs.seller_id`: el link de entrega que armó un vendedor (el
--    que arma el super admin sigue en `created_by_system_admin_id`).
--
-- Las dos tablas son del sistema, como `tenant_handoffs` (128): RLS + FORCE sin
-- policies y cero permisos para la app; las lee y escribe solo el pool worker,
-- siempre con `WHERE seller_id` explícito.
--
-- El candado del borrador (`tenants_draft_guard`, 128) no cambia: el vendedor
-- crea su borrador por el pool worker, igual que el super admin.
--
-- Rollback: DELETE FROM feature_flags WHERE key = 'sellers' AND tenant_id IS NULL;
-- ALTER TABLE tenant_handoffs DROP COLUMN seller_id; DROP TABLE tenant_sellers;
-- DROP TABLE sellers; DROP TYPE seller_status.

CREATE TYPE seller_status AS ENUM ('active', 'inactive');

-- ─── 1. Vendedores ──────────────────────────────────────────────────────────
CREATE TABLE sellers (
  id                         uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  email                      text          NOT NULL UNIQUE CHECK (email = lower(email)),
  first_name                 text          NOT NULL,
  last_name                  text          NOT NULL,
  status                     seller_status NOT NULL DEFAULT 'active',
  auth_user_id               uuid          NOT NULL UNIQUE,
  staff_user_id              uuid          NOT NULL UNIQUE REFERENCES staff_users(id),
  created_by_system_admin_id uuid          REFERENCES system_admins(id),
  created_at                 timestamptz   NOT NULL DEFAULT now(),
  updated_at                 timestamptz   NOT NULL DEFAULT now()
);

-- ─── 2. Atribución de complejos ─────────────────────────────────────────────
CREATE TABLE tenant_sellers (
  tenant_id     uuid        PRIMARY KEY REFERENCES tenants(id),
  seller_id     uuid        NOT NULL REFERENCES sellers(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  handed_off_at timestamptz
);
CREATE INDEX idx_tenant_sellers_seller ON tenant_sellers(seller_id);

-- ─── 3. Link de entrega armado por un vendedor ──────────────────────────────
ALTER TABLE tenant_handoffs ADD COLUMN seller_id uuid REFERENCES sellers(id);

-- ─── Permisos: solo el worker ───────────────────────────────────────────────
ALTER TABLE sellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sellers FORCE ROW LEVEL SECURITY;
ALTER TABLE tenant_sellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_sellers FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON sellers, tenant_sellers TO turnogol_worker;
REVOKE ALL ON sellers, tenant_sellers FROM PUBLIC;
-- 037 da CRUD por default a turnogol_app en toda tabla nueva: se le saca acá.
REVOKE ALL ON sellers, tenant_sellers FROM turnogol_app;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON sellers, tenant_sellers FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON sellers, tenant_sellers FROM authenticated;
  END IF;
END $$;

-- ─── Flag ───────────────────────────────────────────────────────────────────
-- Apagado: corta el panel del vendedor y su alta desde el super admin. Solo la
-- fila global; no se lee override por complejo.
INSERT INTO feature_flags (key, value, tenant_id)
SELECT 'sellers', false, NULL
WHERE NOT EXISTS (
  SELECT 1 FROM feature_flags WHERE key = 'sellers' AND tenant_id IS NULL
);
