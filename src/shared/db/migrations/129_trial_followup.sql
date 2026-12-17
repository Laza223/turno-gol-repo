-- ============================================================
-- 129_trial_followup.sql
-- Seguimiento de la prueba de 30 días
-- (docs/decisions/2026-12-09-seguimiento-de-la-prueba-y-asistente.md).
--
-- `trial_started_at`: instante en que arrancó la prueba. El "día N" de los
-- mensajes de seguimiento se cuenta desde acá y no desde `created_at`: un
-- complejo armado por un vendedor nace como borrador y la prueba arranca
-- recién cuando el dueño lo reclama. Sin backfill a propósito: NULL = fuera
-- del seguimiento, así los complejos que ya estaban en prueba no reciben una
-- ráfaga de mensajes atrasados.
--
-- `alerts_whatsapp` + `alerts_whatsapp_opt_in_at`: celular al que TurnoGol le
-- escribe por WhatsApp y cuándo el complejo lo aceptó. Meta exige ese permiso.
-- Van juntos: o están los dos o ninguno. Mismo formato que
-- `whatsapp_connections.owner_alert_phone` (migr. 122).
--
-- Aditiva y nullable: el código anterior las ignora.
-- ============================================================

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS alerts_whatsapp text,
  ADD COLUMN IF NOT EXISTS alerts_whatsapp_opt_in_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tenants_alerts_whatsapp_valid'
  ) THEN
    ALTER TABLE tenants
      ADD CONSTRAINT tenants_alerts_whatsapp_valid
      CHECK (alerts_whatsapp IS NULL OR alerts_whatsapp ~ '^\+[0-9]{8,15}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tenants_alerts_whatsapp_opt_in_pair'
  ) THEN
    ALTER TABLE tenants
      ADD CONSTRAINT tenants_alerts_whatsapp_opt_in_pair
      CHECK ((alerts_whatsapp IS NULL) = (alerts_whatsapp_opt_in_at IS NULL));
  END IF;
END $$;

COMMENT ON COLUMN tenants.trial_started_at IS
  'Instante en que arrancó la prueba. NULL = complejo anterior al seguimiento o borrador sin reclamar.';
COMMENT ON COLUMN tenants.alerts_whatsapp IS
  'Celular al que TurnoGol le escribe por WhatsApp. Formato +<dígitos>. NULL = sin permiso.';
COMMENT ON COLUMN tenants.alerts_whatsapp_opt_in_at IS
  'Cuándo el complejo aceptó recibir mensajes de TurnoGol por WhatsApp.';

-- ─── Feature flag ────────────────────────────────────────────
-- Global en false. Se prende primero para un complejo de prueba con un
-- override por SQL, igual que `whatsapp_bot` (migr. 096).

INSERT INTO feature_flags (key, value, tenant_id)
SELECT 'trial_followup', false, NULL
WHERE NOT EXISTS (
  SELECT 1 FROM feature_flags WHERE key = 'trial_followup' AND tenant_id IS NULL
);
