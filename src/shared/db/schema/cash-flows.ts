import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { tenants } from './tenants'
import { bookings } from './bookings'
import { bookingSettlements } from './booking-settlements'
import { staffUsers } from './staff-users'
import { tournamentTeams } from './tournament-teams'
import { cashflowCategoryEnum, cashflowTypeEnum, paymentMethodEnum } from './enums'

// chk_cashflow_type_category — combinaciones válidas; 'expense' desde migración 025.
export const cashFlows = pgTable(
  'cash_flows',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),

    type: cashflowTypeEnum('type').notNull(),
    category: cashflowCategoryEnum('category').notNull(),

    amount: integer('amount').notNull(),
    method: paymentMethodEnum('method').notNull(),
    description: text('description').notNull(),

    bookingId: uuid('booking_id').references(() => bookings.id),
    settlementId: uuid('settlement_id').references(() => bookingSettlements.id),

    /**
     * Migr. 066. Equipo al que corresponde el cobro de inscripción. Sin
     * ON DELETE: borrar un equipo que ya pagó tiene que fallar (el service lo
     * frena antes con un error propio). Va SIEMPRE junto con category
     * 'tournament' — el CHECK lo hace bidireccional.
     */
    tournamentTeamId: uuid('tournament_team_id').references(() => tournamentTeams.id),

    /**
     * Migr. 092. Equipo (1 o 2) del cobro de mostrador de un turno — decisión
     * del dueño 2026-09-25, reabre docs/decisions/2026-09-15-cobro-por-equipo.md.
     * Nullable: la mayoría de los movimientos no distinguen equipo.
     */
    bookingTeam: smallint('booking_team'),

    /**
     * Migr. 125. Cuántos jugadores (1..22) pagó un cobro de mostrador de un turno.
     * Mismo CHECK unidireccional que booking_team. Caja Rápida, 2026-12-04.
     */
    bookingPlayerCount: smallint('booking_player_count'),

    /**
     * Migr. 125. Anulación por asiento en contra: si no es null, esta fila tiene el
     * monto en NEGATIVO y anula el cobro de turno indicado (la original nunca se
     * borra ni se edita). Las sumas se netean solas; para LISTAR o CONTAR filas,
     * `activeCashFlowSql` (cashflow.service.ts). Un trigger exige que sea el espejo
     * exacto de la original.
     */
    reversesCashFlowId: uuid('reverses_cash_flow_id').references((): AnyPgColumn => cashFlows.id),

    registeredBy: uuid('registered_by')
      .notNull()
      .references(() => staffUsers.id),
    occurredAt: timestamp('occurred_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),

    // Fix #55: clave de idempotencia generada por el cliente (UUID v4).
    // Evita que un doble-submit o reintento de red cree movimientos duplicados.
    clientIdempotencyKey: text('client_idempotency_key'),

    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    // Migr. 125: positivo salvo en una anulación (negativa, solo de un cobro de turno).
    amountSign: check(
      'chk_cashflow_amount_sign',
      sql`(${table.reversesCashFlowId} IS NULL AND ${table.amount} > 0)
        OR (${table.reversesCashFlowId} IS NOT NULL AND ${table.amount} < 0 AND ${table.type} = 'income'
          AND ${table.category} = 'booking' AND ${table.bookingId} IS NOT NULL AND ${table.settlementId} IS NULL)`,
    ),
    bookingPlayerCountValid: check(
      'chk_cashflow_booking_player_count',
      sql`${table.bookingPlayerCount} IS NULL OR (${table.bookingPlayerCount} BETWEEN 1 AND 22 AND ${table.bookingId} IS NOT NULL AND ${table.category} = 'booking')`,
    ),
    typeCategoryValid: check(
      'chk_cashflow_type_category',
      // Espejo del CHECK real (migr. 066 recrea el de 050 comparando ::text).
      sql`(${table.type} = 'income' AND ${table.category} IN ('booking', 'product_sale', 'other', 'tournament'))
        OR (${table.type} = 'adjustment' AND ${table.category} IN ('other', 'no_show_correction'))
        OR (${table.type} = 'expense' AND ${table.category} IN ('operating_expense', 'merchandise', 'salaries', 'utilities', 'maintenance', 'other_expense'))`,
    ),
    // Migr. 066. Categoría 'tournament' ⟺ hay equipo. Ver la migración: sin la
    // ida el total de la categoría deja de cuadrar con lo cobrado por equipo;
    // sin la vuelta el formulario genérico de Caja podría colgar un equipo a
    // cualquier movimiento.
    tournamentTeamValid: check(
      'chk_cashflow_tournament_team',
      sql`(${table.category} = 'tournament') = (${table.tournamentTeamId} IS NOT NULL)`,
    ),
    // Migr. 092. Unidireccional a propósito (a diferencia del check de arriba):
    // booking_team exige category='booking' + booking_id, pero un cobro de
    // turno SIN equipo sigue siendo válido (cobro genérico, filas viejas).
    bookingTeamValid: check(
      'chk_cashflow_booking_team',
      sql`${table.bookingTeam} IS NULL OR (${table.bookingTeam} IN (1, 2) AND ${table.bookingId} IS NOT NULL AND ${table.category} = 'booking')`,
    ),
    tenantDateIdx: index('idx_cash_flows_tenant_date').on(table.tenantId, table.occurredAt),
    tenantTypeIdx: index('idx_cash_flows_tenant_type').on(table.tenantId, table.type),
    tenantCategoryIdx: index('idx_cash_flows_tenant_category').on(table.tenantId, table.category),
    // Migr. 066. Parcial: solo las filas de torneo, que son minoría.
    tournamentTeamIdx: index('idx_cash_flows_tournament_team')
      .on(table.tournamentTeamId)
      .where(sql`tournament_team_id IS NOT NULL`),
    settlementIdx: index('idx_cash_flows_settlement')
      .on(table.settlementId)
      .where(sql`settlement_id IS NOT NULL`),
    // Fix #55: índice UNIQUE parcial que respalda el ON CONFLICT (client_idempotency_key)
    // en createCashFlow(). Debe coincidir con la migración 023_cashflow_idempotency_key.sql.
    reversesIdx: uniqueIndex('idx_cash_flows_reverses')
      .on(table.reversesCashFlowId)
      .where(sql`${table.reversesCashFlowId} IS NOT NULL`),
    idempotencyKeyIdx: uniqueIndex('idx_cash_flows_idempotency_key')
      .on(table.clientIdempotencyKey)
      .where(sql`${table.clientIdempotencyKey} IS NOT NULL`),
  }),
)
