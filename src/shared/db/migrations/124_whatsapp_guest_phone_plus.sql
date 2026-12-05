-- ============================================================
-- 124_whatsapp_guest_phone_plus.sql
-- Teléfono de las reservas del bot: pasa a guardarse con `+` (internacional).
--
-- El bot guardaba `bookings.guest_phone` con los dígitos de WhatsApp pelados. El
-- panel arma los links con `buildWhatsappUrl` (src/lib/whatsapp.ts), que toma un
-- número sin `+` como argentino: el de otro país abría el chat de otra persona.
-- El código de este release ya guarda con `+`; esto corrige las filas viejas.
--
-- Qué filas: las que creó el bot (`whatsapp_chat_id`) con el teléfono en 8 a 15
-- dígitos pelados, que es como llega de Meta. Quedan afuera las que el staff
-- corrigió desde el panel (audit `booking.edited` con el teléfono cambiado): lo
-- que tipea una persona sin `+` es argentino y ponerle `+` lo rompería. En los
-- argentinos del bot (54…) el link es el mismo con o sin `+`, y los cruces por los
-- últimos 8 dígitos (bans, cancelación tardía, turnos del teléfono) no cambian.
--
-- Altas nuevas: el worker anterior sigue vivo un rato después de aplicada la
-- migración (o del todo, si su deploy falla) e inserta pelado. El trigger de INSERT
-- le pone el `+`: la corrección de abajo es de una sola vez y no vería esas filas.
--
-- Turnos terminados: `enforce_booking_invariants` bloquea todo UPDATE, y ahí están
-- links que importan (devoluciones, deudas). Se apagan ese trigger y
-- `set_updated_at` solo dentro del bloque DO de abajo: `updated_at` NO puede moverse
-- (de él cuelgan la corrección de 24 h y el cobro automático). Si algo falla ahí se
-- deshace todo, triggers incluidos.
--
-- Locks: el LOCK del bloque tiene que ser lo PRIMERO que bloquea `bookings`. Si antes
-- hay un lock más débil (un CREATE TRIGGER, un DROP TRIGGER), una transacción con una
-- reserva tomada `FOR UPDATE` y la migración se esperan una a la otra: deadlock.
-- Mientras dura, las escrituras de reservas esperan; las lecturas siguen.
--
-- Idempotente (una fila con `+` ya no entra) y compatible con el código anterior.
-- Rollback: DROP TRIGGER normalize_bot_guest_phone ON bookings;
--           DROP FUNCTION normalize_bot_guest_phone_fn();
-- Los datos no hace falta revertirlos: el de antes es el mismo sin el `+`.
-- ============================================================

CREATE OR REPLACE FUNCTION normalize_bot_guest_phone_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
BEGIN
  NEW.guest_phone := '+' || NEW.guest_phone;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  -- Las tablas tienen FORCE RLS: un rol que no la saltea no vería ni las reservas
  -- ni los audits que las excluyen. Mejor cortar que "aplicar" sin hacer nada.
  IF NOT (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION '124: el rol % no saltea RLS', current_user;
  END IF;

  LOCK TABLE bookings IN EXCLUSIVE MODE;

  -- `OR REPLACE`: repetible sin un DROP TRIGGER, que pide un lock más fuerte.
  CREATE OR REPLACE TRIGGER normalize_bot_guest_phone
    BEFORE INSERT ON bookings
    FOR EACH ROW
    WHEN (NEW.whatsapp_chat_id IS NOT NULL AND NEW.guest_phone ~ '^[0-9]{8,15}$')
    EXECUTE FUNCTION normalize_bot_guest_phone_fn();

  ALTER TABLE bookings DISABLE TRIGGER enforce_booking_invariants;
  ALTER TABLE bookings DISABLE TRIGGER set_updated_at;

  UPDATE bookings AS b
     SET guest_phone = '+' || b.guest_phone
   WHERE b.whatsapp_chat_id IS NOT NULL
     AND b.guest_phone ~ '^[0-9]{8,15}$'
     AND NOT EXISTS (
       SELECT 1
         FROM audit_logs AS a
        WHERE a.tenant_id = b.tenant_id
          AND a.resource_type = 'booking'
          AND a.resource_id = b.id
          AND a.action = 'booking.edited'
          AND a.metadata #>> '{before,guestPhone}'
              IS DISTINCT FROM a.metadata #>> '{after,guestPhone}'
     );

  ALTER TABLE bookings ENABLE TRIGGER enforce_booking_invariants;
  ALTER TABLE bookings ENABLE TRIGGER set_updated_at;
END $$;
