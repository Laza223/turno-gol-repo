import { sql } from 'drizzle-orm'
import {
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { bookings } from './bookings'
import { players } from './players'
import { staffUsers } from './staff-users'
import { tenants } from './tenants'

/** Aviso "Se busca" que publica el complejo para un turno reservado (migr. 150). */
export const matchCalls = pgTable(
  'match_calls',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    startsAt: timestamp('starts_at', { withTimezone: true, mode: 'date' }).notNull(),
    kind: text('kind').notNull(),
    playersWanted: smallint('players_wanted'),
    createdByStaff: uuid('created_by_staff')
      .notNull()
      .references(() => staffUsers.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true, mode: 'date' }),
    closedReason: text('closed_reason'),
  },
  (t) => [
    uniqueIndex('uq_match_calls_open')
      .on(t.bookingId)
      .where(sql`closed_at IS NULL`),
    index('idx_match_calls_tenant_starts').on(t.tenantId, t.startsAt),
    index('idx_match_calls_booking').on(t.bookingId),
  ],
)

/** El WhatsApp de quien lo pidió. Solo lo lee quien se anotó, por `match_call_contact`. */
export const matchCallContacts = pgTable(
  'match_call_contacts',
  {
    callId: uuid('call_id')
      .primaryKey()
      .references(() => matchCalls.id, { onDelete: 'cascade' }),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    whatsappDigits: text('whatsapp_digits').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [index('idx_match_call_contacts_tenant').on(t.tenantId)],
)

/** Quién se anotó. `player_id` no es legible para el rol web: no usar `.select()` pelado acá. */
export const matchCallSignups = pgTable(
  'match_call_signups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    callId: uuid('call_id')
      .notNull()
      .references(() => matchCalls.id, { onDelete: 'cascade' }),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    leftAt: timestamp('left_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    unique('uq_match_call_signups').on(t.callId, t.playerId),
    index('idx_match_call_signups_player').on(t.playerId),
    index('idx_match_call_signups_tenant').on(t.tenantId),
  ],
)
