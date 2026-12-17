import { sql } from 'drizzle-orm'
import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { jsonb } from '../jsonb'
import { tenantStatusEnum } from './enums'

export const tenants = pgTable(
  'tenants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description'),
    logoUrl: text('logo_url'),
    coverUrl: text('cover_url'),
    address: text('address').notNull(),
    city: text('city').notNull(),
    province: text('province').notNull(),
    latitude: numeric('latitude', { precision: 10, scale: 7 }),
    longitude: numeric('longitude', { precision: 10, scale: 7 }),
    phone: text('phone').notNull(),
    whatsapp: text('whatsapp'),
    email: text('email').notNull(),
    timezone: text('timezone').notNull().default('America/Argentina/Buenos_Aires'),

    openingHours: jsonb('opening_hours')
      .notNull()
      .default(
        sql`'{
        "mon": {"open": "08:00", "close": "00:00"},
        "tue": {"open": "08:00", "close": "00:00"},
        "wed": {"open": "08:00", "close": "00:00"},
        "thu": {"open": "08:00", "close": "00:00"},
        "fri": {"open": "08:00", "close": "01:00"},
        "sat": {"open": "09:00", "close": "01:00"},
        "sun": {"open": "09:00", "close": "23:00"}
      }'::jsonb`,
      ),

    closedDates: date('closed_dates')
      .array()
      .default(sql`'{}'::date[]`),

    // Día operativo: cuando true, el `close` de un día que sea <= `open` (ej.
    // open 08:00, close 02:00) se interpreta como la madrugada del día siguiente.
    // Esos turnos pertenecen al MISMO día operativo (bookings.date = la noche
    // anterior) y el slot 23:00→00:00 se guarda con time_end='24:00'.
    closesNextDay: boolean('closes_next_day').notNull().default(false),

    status: tenantStatusEnum('status').notNull().default('trialing'),
    marketplaceVisible: boolean('marketplace_visible').notNull().default(true),
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true, mode: 'date' }),
    // Umbral en días del último aviso de fin de prueba enviado (el más chico).
    // NULL = ninguno todavía. Es el gate de idempotencia del cron: el complejo
    // sigue en `trialing` antes y después de avisarle, así que —a diferencia
    // del sweep de dunning, donde la transición de estado ya evita el reenvío—
    // sin esta columna recibiría el mismo mail todos los días (migr. 068).
    trialWarningDaysSent: integer('trial_warning_days_sent'),
    // Migr. 129: instante en que arrancó la prueba. El "día N" del seguimiento
    // se cuenta desde acá. NULL = complejo anterior al seguimiento o borrador
    // sin reclamar: queda afuera.
    trialStartedAt: timestamp('trial_started_at', { withTimezone: true, mode: 'date' }),
    // Migr. 129: celular al que TurnoGol le escribe por WhatsApp y cuándo el
    // complejo lo aceptó. Van juntos (CHECK): o los dos o ninguno.
    alertsWhatsapp: text('alerts_whatsapp'),
    alertsWhatsappOptInAt: timestamp('alerts_whatsapp_opt_in_at', {
      withTimezone: true,
      mode: 'date',
    }),

    settings: jsonb('settings')
      .notNull()
      .default(
        sql`'{
        "requires_deposit": false,
        "deposit_percentage": 30,
        "cancellation_policy": {"hours_before": 12, "penalty_type": "deposit", "penalty_amount": null},
        "accepts_cash": true,
        "accepts_transfer": true,
        "accepts_mercadopago": true,
        "allow_online_booking": true,
        "booking_advance_days": 6,
        "auto_complete_minutes": 30
      }'::jsonb`,
      ),

    featureOverrides: jsonb('feature_overrides')
      .notNull()
      .default(sql`'{}'::jsonb`),

    // Servicios del complejo para filtros/badges de la interfaz pública.
    // { duchas, estacionamiento, bar, parrilla, vestuario, wifi, techado, iluminacion }
    amenities: jsonb('amenities')
      .notNull()
      .default(sql`'{}'::jsonb`),

    // Precio mínimo denormalizado (centavos ARS) para mostrar "Desde $X" en cards.
    // Mantenido por el trigger courts_recalc_from_price (recalcula el MIN de los
    // precios de canchas 'online' del complejo). NULL = sin canchas online.
    fromPriceCents: integer('from_price_cents'),

    // Mínimo real de precio POR JUGADOR (centavos, crudo: el redondeo a $100 es
    // presentación y vive en src/lib/format.ts). Mismo trigger. Existe porque
    // dividir from_price_cents por el formato más chico mezcla canchas
    // distintas: el precio mínimo y el formato mínimo pueden no ser de la misma
    // cancha (migr. 087). NULL exactamente cuando fromPriceCents es NULL.
    fromPricePerPlayerCents: integer('from_price_per_player_cents'),

    // Facets denormalizados de las canchas 'online' para filtros públicos sin
    // tocar courts (RLS-aislada). Mantenidos por courts_recalc_from_price.
    courtSurfaces: text('court_surfaces')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    courtFormats: integer('court_formats')
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),

    mpAccessToken: text('mp_access_token'),
    mpRefreshToken: text('mp_refresh_token'),
    // UNIQUE parcial en la migr. 069: una cuenta de MercadoPago cobra para UN
    // solo complejo. Drizzle no declara el índice acá porque es parcial
    // (`WHERE mp_user_id IS NOT NULL`) y drizzle-kit no lo genera.
    mpUserId: text('mp_user_id'),
    // Nombre visible de la cuenta de MP conectada. Existe para que la UI pueda
    // decir CUÁL cuenta quedó conectada: antes solo había un booleano, así que
    // conectar la cuenta personal en vez de la del complejo era invisible.
    mpNickname: text('mp_nickname'),
    mpPublicKey: text('mp_public_key'),
    mpConnectedAt: timestamp('mp_connected_at', {
      withTimezone: true,
      mode: 'date',
    }),
    // Migr. 100: TurnoGol comprobó que el permiso OAuth ya no sirve (el refresh
    // dio invalid_grant / unauthorized_client). La escribe y la limpia
    // `payments/mp-connection.service.ts`; los tokens quedan, la marca es
    // reversible.
    mpDisconnectedAt: timestamp('mp_disconnected_at', {
      withTimezone: true,
      mode: 'date',
    }),

    // Plan gratis del freemium (migr. 111). `online_paused_at`: pausa por cancelar muchas reservas online; NULL = no.
    // `online_pause_reset_at`: cuándo confirmó sus "ocupado"; las cancelaciones
    // anteriores no cuentan. `last_staff_seen_at`: última visita al panel (una
    // escritura por día como mucho), mide el gratis abandonado.
    onlinePausedAt: timestamp('online_paused_at', { withTimezone: true, mode: 'date' }),
    onlinePauseResetAt: timestamp('online_pause_reset_at', { withTimezone: true, mode: 'date' }),
    lastStaffSeenAt: timestamp('last_staff_seen_at', { withTimezone: true, mode: 'date' }),

    scheduledDeletionAt: timestamp('scheduled_deletion_at', {
      withTimezone: true,
      mode: 'date',
    }),

    // Programa de referidos, fase B1 (migr. 094). Código que ESTE complejo
    // reparte (`referral_code`) vs. quién lo trajo A ÉL y el estado de su
    // recompensa (`referred_by_tenant_id` + `referral_reward_*`) — las dos
    // puntas viven en filas distintas, ver el comentario de la migración.
    referralCode: text('referral_code').unique(),
    referredByTenantId: uuid('referred_by_tenant_id').references((): AnyPgColumn => tenants.id, {
      onDelete: 'set null',
    }),
    referralRewardStatus: text('referral_reward_status'),
    referralRewardAt: timestamp('referral_reward_at', { withTimezone: true, mode: 'date' }),

    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    statusIdx: index('idx_tenants_status').on(table.status),
    cityIdx: index('idx_tenants_city').on(table.city),
  }),
)
