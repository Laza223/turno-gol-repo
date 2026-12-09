-- ============================================================
-- 126_tenant_draft_status.sql
-- Complejo en borrador (docs/decisions/2026-11-30-vendedores.md, decisiones 2 y 3):
-- valor `draft` del lifecycle, solo en tenants. Un borrador lo arma TurnoGol
-- antes de visitar el complejo: no tiene dueño, no tiene suscripción y no lo
-- ve nadie de afuera hasta que el dueño lo reclama.
--
-- Solo `tenant_status`: el borrador no tiene fila en tenant_subscriptions
-- hasta la entrega, así que `subscription_status` no lo necesita.
--
-- Va SOLA en su archivo: un valor de enum agregado no se puede usar en la misma
-- transacción (55P04) y `supabase db push` aplica cada archivo en una
-- transacción. Mismo patrón que la 110 y la 118.
--
-- Aditiva e inerte: ningún código escribe `draft` hasta el PR que lo trae.
--
-- Rollback: un valor de enum no se borra; queda sin uso.
-- ============================================================

ALTER TYPE tenant_status ADD VALUE IF NOT EXISTS 'draft';
