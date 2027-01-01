-- ============================================================
-- 154_perf_indexes_and_rls_initplan.sql
-- Ola 2 (Auditoría de performance):
--   1. 8 índices compuestos/parciales sobre bookings, abonados y payments
--      verificados contra las queries de /reservas, /jugadores, /dashboard y
--      /mis-reservas (CREATE INDEX normal, igual que 081_perf_indexes.sql).
--   2. InitPlan wrap en 6 políticas RLS agregadas post-052 (migraciones 107,
--      108, 121 y 150) que habían reintroducido current_setting() desnudo.
--
-- Nota: no se indexa bookings(created_by_staff) respetando la decisión
-- documentada en 081_perf_indexes.sql.
-- ============================================================

-- ── 1. Índices compuestos y parciales ───────────────────────────────────────

-- /reservas Agenda (WHERE tenant_id = $1 AND ends_at > / <= $2)
CREATE INDEX IF NOT EXISTS idx_bookings_tenant_ends_at
  ON public.bookings (tenant_id, ends_at);

-- /reservas (ORDER BY starts_at) y listUnpaidGridBookingsBefore
CREATE INDEX IF NOT EXISTS idx_bookings_tenant_starts_at
  ON public.bookings (tenant_id, starts_at);

-- /jugadores (COUNT(*) por jugador dentro del complejo)
CREATE INDEX IF NOT EXISTS idx_bookings_tenant_player
  ON public.bookings (tenant_id, player_id)
  WHERE player_id IS NOT NULL;

-- /jugadores (fixedCount y NOT EXISTS por jugador dentro del complejo)
CREATE INDEX IF NOT EXISTS idx_abonados_tenant_player
  ON public.abonados (tenant_id, player_id)
  WHERE player_id IS NOT NULL;

-- /dashboard (getOnlineBookingsToday: tenant_id + created_at)
CREATE INDEX IF NOT EXISTS idx_bookings_tenant_created_at
  ON public.bookings (tenant_id, created_at);

-- /mis-reservas (paginación y orden por jugador)
CREATE INDEX IF NOT EXISTS idx_bookings_player_date_starts
  ON public.bookings (player_id, date DESC, starts_at DESC)
  WHERE player_id IS NOT NULL;

-- /mis-reservas (conteo de cancelaciones tardías por complejo y jugador)
CREATE INDEX IF NOT EXISTS idx_bookings_tenant_player_late_cancel
  ON public.bookings (tenant_id, player_id, canceled_at)
  WHERE canceled_late;

-- /reservas y /mis-reservas (LEFT JOIN LATERAL de devoluciones activas)
CREATE INDEX IF NOT EXISTS idx_payments_booking_refund_active
  ON public.payments (booking_id, status, created_at)
  WHERE type = 'refund' AND status IN ('approved', 'pending');

-- ── 2. RLS InitPlan wrap (regresiones post-052) ─────────────────────────────

ALTER POLICY staff_agenda_tenant ON public.staff_agenda_state
  USING ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)))
  WITH CHECK ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)));

ALTER POLICY booking_write_offs_tenant ON public.booking_write_offs
  USING ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)))
  WITH CHECK ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)));

ALTER POLICY booking_settlements_tenant ON public.booking_settlements
  USING ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)))
  WITH CHECK ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)));

ALTER POLICY match_calls_tenant ON public.match_calls
  USING ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)))
  WITH CHECK ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)));

ALTER POLICY match_call_contacts_tenant ON public.match_call_contacts
  USING ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)))
  WITH CHECK ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)));

ALTER POLICY match_call_signups_tenant ON public.match_call_signups
  USING ((tenant_id = (SELECT (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)));
