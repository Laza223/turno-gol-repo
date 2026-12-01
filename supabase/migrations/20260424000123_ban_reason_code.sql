-- ============================================================
-- 123_ban_reason_code.sql
-- Motivo del bloqueo manual como lista CERRADA (decisión del dueño, 2026-12-01).
--
-- Reemplaza el texto libre que el staff escribía en `tenant_player_bans.reason`.
-- Texto libre sobre personas está vetado (Ley 25.326): ver CLAUDE.md, "Vetos de
-- producto", y docs/decisions/2026-12-01-motivos-lista-cerrada.md.
--
-- Aditiva e inerte: columna NULL, ningún código viejo la lee ni la escribe, así
-- que la ventana de deploy no rompe nada. `reason` NO se toca ni se dropea en
-- este release: el código nuevo lo sigue escribiendo, ahora con el texto fijo
-- del código elegido. Sin backfill: los bloqueos automáticos (ausencias y
-- cancelaciones tardías) y los manuales anteriores quedan con NULL. Los textos
-- viejos se limpian en el paso de contract.
--
-- Agregar un motivo nuevo es aditivo: ALTER TYPE ban_reason ADD VALUE + la lista
-- y el label en src/shared/ban-reasons.ts.
--
-- Rollback (el código nuevo deja de correr antes, sino rompe):
--   ALTER TABLE tenant_player_bans DROP COLUMN reason_code;
--   DROP TYPE ban_reason;
-- ============================================================

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ban_reason') THEN
    CREATE TYPE ban_reason AS ENUM (
      'no_show',
      'late_cancel',
      'unpaid',
      'misconduct',
      'property_damage',
      'other'
    );
  END IF;
END $$;

ALTER TABLE tenant_player_bans
  ADD COLUMN IF NOT EXISTS reason_code ban_reason;
