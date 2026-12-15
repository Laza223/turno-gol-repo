import { sql } from 'drizzle-orm'
import { pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { sellers } from './sellers'
import { systemAdmins } from './system-admins'
import { tenants } from './tenants'

// Link de un solo uso con el que el dueño reclama un complejo en borrador
// (migr. 128, docs/producto/vendedores-y-referidos.md). Del sistema: RLS + FORCE
// sin policies y cero permisos para la app; solo el pool worker la toca. En la
// base va el sha256 del token, nunca el token.
export const tenantHandoffs = pgTable(
  'tenant_handoffs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    createdBySystemAdminId: uuid('created_by_system_admin_id').references(() => systemAdmins.id),
    // El link lo armó un vendedor (migr. 132); el del super admin va en la columna de arriba.
    sellerId: uuid('seller_id').references(() => sellers.id),
    tokenHash: text('token_hash').notNull().unique(),
    ownerEmail: text('owner_email').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true, mode: 'date' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('tenant_handoffs_one_open_per_tenant')
      .on(t.tenantId)
      .where(sql`${t.consumedAt} IS NULL AND ${t.revokedAt} IS NULL`),
  ],
)
