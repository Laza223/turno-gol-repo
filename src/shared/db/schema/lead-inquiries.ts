import { sql } from 'drizzle-orm'
import { boolean, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

// Interesados del modal de alta asistida por WhatsApp (migr. 152,
// docs/producto/alta-y-onboarding.md). Del sistema: RLS + FORCE sin policies y
// cero permisos para `turnogol_app`; solo el pool worker lee y escribe.
export const leadInquiries = pgTable(
  'lead_inquiries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** SHA-256 hex del token del navegador (nunca se guarda el token crudo). */
    sessionTokenHash: text('session_token_hash').notNull().unique(),
    courts: text('courts'),
    currentSystem: text('current_system'),
    complexName: text('complex_name'),
    origin: text('origin'),
    entrySource: text('entry_source'),
    referralCode: text('referral_code'),
    demoInteracted: boolean('demo_interacted').notNull().default(false),
    whatsappClickedAt: timestamp('whatsapp_clicked_at', { withTimezone: true, mode: 'date' }),
    adminStatus: text('admin_status').notNull().default('new'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_lead_inquiries_created_at').on(t.createdAt),
    index('idx_lead_inquiries_abandoned')
      .on(t.createdAt)
      .where(sql`${t.whatsappClickedAt} IS NULL AND ${t.adminStatus} = 'new'`),
  ],
)
