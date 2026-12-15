import { pgTable, text, timestamp, uuid, index } from 'drizzle-orm/pg-core'
import { sellerStatusEnum } from './enums'
import { staffUsers } from './staff-users'
import { systemAdmins } from './system-admins'
import { tenants } from './tenants'

// Vendedores de TurnoGol (migr. 132, docs/producto/vendedores-y-referidos.md).
// Del sistema: RLS + FORCE sin policies y cero permisos para la app; solo el pool
// worker las toca, siempre con `WHERE seller_id` explícito.

/** El vendedor. No es super admin ni staff de un complejo. */
export const sellers = pgTable('sellers', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  status: sellerStatusEnum('status').notNull().default('active'),
  /** Su cuenta de Auth (claims `is_seller` + `seller_id`). */
  authUserId: uuid('auth_user_id').notNull().unique(),
  /** Fila propia en `staff_users` con mail sintético: su identidad en auditoría y FKs. */
  staffUserId: uuid('staff_user_id')
    .notNull()
    .unique()
    .references(() => staffUsers.id),
  createdBySystemAdminId: uuid('created_by_system_admin_id').references(() => systemAdmins.id),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
})

/** Qué complejo armó cada vendedor. Nace con el borrador; `handedOffAt` al reclamarlo el dueño. */
export const tenantSellers = pgTable(
  'tenant_sellers',
  {
    tenantId: uuid('tenant_id')
      .primaryKey()
      .references(() => tenants.id),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => sellers.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    handedOffAt: timestamp('handed_off_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [index('idx_tenant_sellers_seller').on(t.sellerId)],
)
