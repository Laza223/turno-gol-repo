-- 153_public_venue_requests.sql
-- Permite guardar pedidos de "¿Tu complejo favorito no está?" hechos sin cuenta
-- desde /para-jugadores en la misma tabla `rival_venue_requests` (sin datos de
-- personas, 12 meses de retención ya cubiertos por el barrido semanal).
--
-- Rollback manual:
--   DROP INDEX IF EXISTS idx_rival_venue_requests_created;
--   REVOKE INSERT ON rival_venue_requests FROM turnogol_worker;
--   ALTER TABLE rival_venue_requests DROP CONSTRAINT IF EXISTS rival_venue_requests_source_check;
--   ALTER TABLE rival_venue_requests DROP COLUMN IF EXISTS source;

ALTER TABLE rival_venue_requests
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'rival';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rival_venue_requests_source_check'
  ) THEN
    ALTER TABLE rival_venue_requests
      ADD CONSTRAINT rival_venue_requests_source_check
      CHECK (source IN ('rival', 'public'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_rival_venue_requests_created
  ON rival_venue_requests (created_at DESC);

-- La tabla sigue deny-all para la app (`turnogol_app`, `anon`, `authenticated`).
-- Solo el pool de servicio (`turnogol_worker`) inserta pedidos públicos validados
-- y los lee en el panel de SuperAdmin.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'turnogol_worker') THEN
    GRANT INSERT ON rival_venue_requests TO turnogol_worker;
  END IF;
END $$;
