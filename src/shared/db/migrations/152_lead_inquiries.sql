-- 152: interesados del modal de alta asistida por WhatsApp (docs/producto/alta-y-onboarding.md).
--
-- Guarda cada complejo que empieza a completar el modal de /para-complejos (o /precios)
-- antes de saltar a WhatsApp, para medir en SuperAdmin cuántos empezaron sin enviar el
-- mensaje y hacer seguimiento.
--
-- Del sistema (mismo régimen que `tenant_handoffs`, migr. 128, y `sellers`, migr. 132):
--   - Sin `tenant_id`: son interesados que todavía no tienen complejo en TurnoGol.
--   - RLS + FORCE sin policies y cero permisos para `turnogol_app`, `anon`, `authenticated`
--     y `PUBLIC`. Solo el pool worker (`turnogol_worker`) lee y escribe, después de validar
--     rate-limit y sesión de SuperAdmin en el server.
--   - `session_token_hash` guarda el SHA-256 del token del navegador (nunca el token crudo)
--     para actualizar el mismo borrador al elegir canchas, sistema, nombre o tocar WhatsApp
--     sin crear filas duplicadas ni permitir pisar el borrador de otro visitante.
--
-- Rollback: DROP TABLE lead_inquiries;

CREATE TABLE lead_inquiries (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_token_hash  text        NOT NULL UNIQUE,
  courts              text        CHECK (courts IS NULL OR courts IN ('1', '2', '3', '4', '5', '6', '7', '8+')),
  current_system      text        CHECK (current_system IS NULL OR current_system IN ('cuaderno', 'excel_whatsapp', 'otro_sistema')),
  complex_name        text        CHECK (complex_name IS NULL OR char_length(complex_name) <= 120),
  origin              text        CHECK (origin IS NULL OR origin = 'ig'),
  entry_source        text        CHECK (entry_source IS NULL OR entry_source IN ('hero', 'demo', 'precio', 'sticky', 'cierre', 'header', 'footer', 'precios', 'armar', 'otro')),
  referral_code       text        CHECK (referral_code IS NULL OR char_length(referral_code) <= 32),
  demo_interacted     boolean     NOT NULL DEFAULT false,
  whatsapp_clicked_at timestamptz,
  admin_status        text        NOT NULL DEFAULT 'new'
                      CHECK (admin_status IN ('new', 'contacted', 'converted', 'discarded')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

-- Listado del SuperAdmin ordenado por actividad más reciente.
CREATE INDEX idx_lead_inquiries_created_at
  ON lead_inquiries (created_at DESC);

-- Filtro principal del SuperAdmin: interesados que empezaron y todavía no enviaron el WhatsApp.
CREATE INDEX idx_lead_inquiries_abandoned
  ON lead_inquiries (created_at DESC)
  WHERE whatsapp_clicked_at IS NULL AND admin_status = 'new';

ALTER TABLE lead_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_inquiries FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON lead_inquiries TO turnogol_worker;
REVOKE ALL ON lead_inquiries FROM PUBLIC;
-- 037 da CRUD por default a turnogol_app en toda tabla nueva: se le saca acá.
REVOKE ALL ON lead_inquiries FROM turnogol_app;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON lead_inquiries FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON lead_inquiries FROM authenticated;
  END IF;
END $$;
