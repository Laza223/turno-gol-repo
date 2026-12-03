-- ============================================================
-- 125_player_removal_guest_data.sql
-- La baja de cuenta de un jugador tiene que poder sacar nombre y teléfono de las
-- fechas ya cerradas (jugadas, ausentes, vencidas o canceladas) de sus turnos
-- fijos. Suma esa única excepción al candado de estados terminales; el resto de
-- la función es la de 121, sin cambios.
--
-- Solo relaja el candado: el código anterior sigue funcionando igual.
-- ============================================================

CREATE OR REPLACE FUNCTION enforce_booking_invariants_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
DECLARE
  v_old_stripped JSONB;
  v_new_stripped JSONB;
BEGIN
  IF NEW.price_snapshot IS DISTINCT FROM OLD.price_snapshot THEN
    IF NOT (
      (
        OLD.status IN ('confirmed', 'pending_payment')
        AND (
          NEW.starts_at IS DISTINCT FROM OLD.starts_at
          OR NEW.court_id IS DISTINCT FROM OLD.court_id
        )
      )
      OR (
        OLD.status = 'confirmed'
        AND COALESCE(current_setting('app.booking_edit', true), 'off') = 'on'
      )
    ) THEN
      RAISE EXCEPTION 'price_snapshot es inmutable (intento de modificar de % a %)',
        OLD.price_snapshot, NEW.price_snapshot
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF OLD.status IN (
       'completed',
       'no_show',
       'expired',
       'canceled_refunded',
       'canceled_no_refund'
     )
  THEN
    IF OLD.status = 'completed'
       AND NEW.status = 'no_show'
       AND NOW() - OLD.updated_at < INTERVAL '24 hours'
    THEN
      RETURN NEW;
    END IF;

    IF OLD.status = 'no_show'
       AND NEW.status = 'completed'
       AND NOW() - OLD.updated_at < INTERVAL '24 hours'
    THEN
      RETURN NEW;
    END IF;

    IF OLD.status = 'completed'
       AND COALESCE(current_setting('app.booking_settlement', true), 'off') = 'on'
       AND (to_jsonb(NEW) - 'settlement_id' - 'updated_at')
         = (to_jsonb(OLD) - 'settlement_id' - 'updated_at')
    THEN
      RETURN NEW;
    END IF;

    -- Baja de cuenta (Ley 25.326): las fechas de un turno fijo del jugador pueden
    -- perder su nombre y teléfono aunque estén cerradas. Solo con el GUC que setea
    -- la baja, y solo para vaciar esos datos (y desvincular la cuenta).
    IF COALESCE(current_setting('app.player_removal', true), 'off') = 'on'
       AND NEW.abonado_id IS NOT NULL
       AND NEW.guest_name = 'Jugador eliminado'
       AND NEW.guest_phone IS NULL
       AND (NEW.player_id IS NULL OR NEW.player_id IS NOT DISTINCT FROM OLD.player_id)
       AND (to_jsonb(NEW) - 'guest_name' - 'guest_phone' - 'player_id' - 'updated_at')
         = (to_jsonb(OLD) - 'guest_name' - 'guest_phone' - 'player_id' - 'updated_at')
    THEN
      RETURN NEW;
    END IF;

    v_old_stripped := to_jsonb(OLD) - 'player_id' - 'updated_at';
    v_new_stripped := to_jsonb(NEW) - 'player_id' - 'updated_at';

    IF NEW.player_id IS NULL AND v_new_stripped = v_old_stripped THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Booking en estado terminal (%) no puede modificarse', OLD.status
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION enforce_booking_invariants_fn() IS
  'Invariantes de bookings (089 + 121 + 125): terminal-state guard + price_snapshot inmutable, con excepciones P5/RI#1 (24h completed<->no_show), ARCO (player_id NULL; y con app.player_removal, guest_name/guest_phone de un turno fijo), reschedule, booking_edit (confirmed) y booking_settlement (solo settlement_id en completed).';
