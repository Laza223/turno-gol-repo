-- ============================================================
-- 125_cash_flows_jugadores_y_anulacion.sql
-- Caja Rápida (docs/decisions/2026-12-04-caja-rapida.md).
--
-- 1. booking_player_count: cuántos jugadores pagó un cobro de mostrador de un
--    turno ("2 jugadores"). NULL en todo lo demás. Mismo patrón unidireccional
--    que booking_team (migr. 092): exige category='booking' y booking_id, pero
--    un cobro de turno sin cantidad sigue siendo válido. Sin exclusión con
--    booking_team: "2 jugadores del Equipo 1" es un caso real. Tope 22: fútbol
--    4 a 11 da capacity = format * 2 <= 22.
--
-- 2. reverses_cash_flow_id: anulación de un cobro de turno por ASIENTO EN
--    CONTRA. La fila original nunca se borra ni se edita; la anulación es otra
--    fila con el monto en negativo que apunta a la original. Así toda suma
--    existente (saldo del turno, equipos pagados, acreditación automática,
--    caja, métricas, reportes) se netea sola, y un lector olvidado no inventa
--    plata. Los que LISTAN o CUENTAN filas usan `activeCashFlowSql`
--    (cashflow.service.ts). Un pago se anula una sola vez (índice único).
--    FK sin ON DELETE: el borrado por tenant del worker de retención borra las
--    dos filas en la misma sentencia; CASCADE borraría un asiento sin aviso.
--
-- 3. chk_cashflow_amount_positive pasa a chk_cashflow_amount_sign: positivo
--    salvo en una anulación, que es negativa y solo de un cobro de turno.
--    Aditiva: el código viejo inserta amount > 0 sin anulación, que cumple.
--
-- 4. Trigger de guarda: la anulación tiene que ser el espejo exacto de la
--    original (mismo complejo, turno, método, equipo, jugadores y momento, monto
--    opuesto). Con el mismo occurred_at el par cae siempre en la misma noche,
--    hora y día, y cada agrupación por tiempo se netea exacta.
-- ============================================================

ALTER TABLE cash_flows ADD COLUMN IF NOT EXISTS booking_player_count smallint;
ALTER TABLE cash_flows ADD COLUMN IF NOT EXISTS reverses_cash_flow_id uuid REFERENCES cash_flows(id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_flows_reverses
  ON cash_flows (reverses_cash_flow_id)
  WHERE reverses_cash_flow_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_cashflow_booking_player_count'
  ) THEN
    ALTER TABLE cash_flows ADD CONSTRAINT chk_cashflow_booking_player_count CHECK (
      booking_player_count IS NULL
      OR (booking_player_count BETWEEN 1 AND 22 AND booking_id IS NOT NULL AND category = 'booking')
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_cashflow_amount_sign'
  ) THEN
    ALTER TABLE cash_flows ADD CONSTRAINT chk_cashflow_amount_sign CHECK (
      (reverses_cash_flow_id IS NULL AND amount > 0)
      OR (
        reverses_cash_flow_id IS NOT NULL
        AND amount < 0
        AND type = 'income'
        AND category = 'booking'
        AND booking_id IS NOT NULL
        AND settlement_id IS NULL
      )
    );
  END IF;
END $$;

ALTER TABLE cash_flows DROP CONSTRAINT IF EXISTS chk_cashflow_amount_positive;

CREATE OR REPLACE FUNCTION cash_flows_reversal_guard_fn()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
DECLARE
  o cash_flows%ROWTYPE;
BEGIN
  SELECT * INTO o FROM cash_flows WHERE id = NEW.reverses_cash_flow_id;
  IF NOT FOUND
     OR o.tenant_id <> NEW.tenant_id
     OR o.reverses_cash_flow_id IS NOT NULL
     OR o.type <> 'income'
     OR o.category <> 'booking'
     OR o.settlement_id IS NOT NULL
     OR o.amount <> -NEW.amount
     OR o.method <> NEW.method
     OR o.booking_id IS DISTINCT FROM NEW.booking_id
     OR o.booking_team IS DISTINCT FROM NEW.booking_team
     OR o.booking_player_count IS DISTINCT FROM NEW.booking_player_count
     OR o.occurred_at <> NEW.occurred_at THEN
    RAISE EXCEPTION 'cash_flow_reversal_mismatch' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cash_flows_reversal_guard ON cash_flows;
CREATE TRIGGER cash_flows_reversal_guard
  BEFORE INSERT OR UPDATE ON cash_flows
  FOR EACH ROW
  WHEN (NEW.reverses_cash_flow_id IS NOT NULL)
  EXECUTE FUNCTION cash_flows_reversal_guard_fn();

COMMENT ON COLUMN cash_flows.booking_player_count IS
  'Cuántos jugadores pagó este cobro de mostrador de un turno. NULL en todo lo que no sea un cobro por jugador. Caja Rápida, 2026-12-04.';
COMMENT ON COLUMN cash_flows.reverses_cash_flow_id IS
  'Si no es NULL, esta fila ANULA (asiento en contra, monto negativo) el cobro de turno indicado. La original nunca se borra ni se edita. Caja Rápida, 2026-12-04.';
