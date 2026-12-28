import { sql } from 'drizzle-orm'
import {
  boolean,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { bookings } from './bookings'
import { players } from './players'
import { tenants } from './tenants'

// RIVAL Fase 1, Sprint 1 (migr. 130, docs/producto/rival.md).
// Las tablas son deny-all para la app: RLS + FORCE sin policies y cero
// permisos para `turnogol_app`. La app las lee y escribe solo por las funciones
// SECURITY DEFINER `rival_md_*`, `rival_card_accept` y `rival_fijos_mine`; el
// pool worker (retención, baja de cuenta, export) las toca directo. Los CHECK
// viven en la migración: acá solo la forma, para el drift y para el worker.

export const rivalPlayerCards = pgTable('rival_player_cards', {
  playerId: uuid('player_id')
    .primaryKey()
    .references(() => players.id),
  nickname: text('nickname').notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'date' }).notNull(),
  termsVersion: text('terms_version').notNull(),
  // Migr. 133: puesto y división del cuestionario (las respuestas no se guardan). Origen NULL =
  // no se le preguntó (el puesto igual puede estar, elegido en Tu Carta, migr. 144); `profile_source` = 'questionnaire' | 'skipped'. La división es el peso oculto.
  position: text('position'),
  // Eligió el puesto en Tu Carta (migr. 144): el de "Saltar" es de relleno y no se muestra.
  positionChosen: boolean('position_chosen').notNull().default(false),
  division: text('division'),
  profileSource: text('profile_source'),
  profileSetAt: timestamp('profile_set_at', { withTimezone: true, mode: 'date' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  // Migr. 145: TurnoGol sacó el apodo. Se limpia solo al elegir otro.
  nicknameRemovedAt: timestamp('nickname_removed_at', { withTimezone: true, mode: 'date' }),
  // Migr. 147: la cara dibujada, los logros que lleva en la Carta y los partidos ya borrados.
  face: text('face'),
  pinned: text('pinned').array().notNull().default([]),
  pastPlayed: integer('past_played').notNull().default(0),
})

/** Migr. 147: marcos y logros ganados en Tu Carta. No se pierden; caen con la carta. */
export const rivalCardAwards = pgTable(
  'rival_card_awards',
  {
    playerId: uuid('player_id')
      .notNull()
      .references(() => rivalPlayerCards.playerId, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    earnedAt: timestamp('earned_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    seenAt: timestamp('seen_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.kind] })],
)

export const rivalFijos = pgTable(
  'rival_fijos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    createdByPlayerId: uuid('created_by_player_id')
      .notNull()
      .references(() => players.id),
    name: text('name').notNull(),
    weekday: smallint('weekday').notNull(),
    localTime: time('local_time').notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'date' }),
    // Migr. 136: nombre escrito por un admin (privado del grupo) y cuándo salió quien lo creó.
    nameIsCustom: boolean('name_is_custom').notNull().default(false),
    creatorLeftAt: timestamp('creator_left_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_rival_fijos_creator_slot')
      .on(t.createdByPlayerId, t.tenantId, t.weekday, t.localTime)
      .where(sql`${t.archivedAt} IS NULL AND ${t.creatorLeftAt} IS NULL`),
    index('idx_rival_fijos_tenant').on(t.tenantId),
  ],
)

export const rivalFijoMembers = pgTable(
  'rival_fijo_members',
  {
    fijoId: uuid('fijo_id')
      .notNull()
      .references(() => rivalFijos.id, { onDelete: 'cascade' }),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id),
    role: text('role').notNull().default('member'),
    joinedAt: timestamp('joined_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    leftAt: timestamp('left_at', { withTimezone: true, mode: 'date' }),
    // Migr. 136: el identificador de un miembro que sí puede viajar al navegador.
    memberId: uuid('member_id').notNull().defaultRandom(),
  },
  (t) => [
    primaryKey({ columns: [t.fijoId, t.playerId] }),
    uniqueIndex('uq_rival_fijo_members_member').on(t.memberId),
    index('idx_rival_fijo_members_player')
      .on(t.playerId)
      .where(sql`${t.leftAt} IS NULL`),
  ],
)

export const rivalMatchdays = pgTable(
  'rival_matchdays',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    inviteCode: text('invite_code').notNull(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    creatorPlayerId: uuid('creator_player_id')
      .notNull()
      .references(() => players.id),
    kind: text('kind').notNull(),
    fijoId: uuid('fijo_id').references(() => rivalFijos.id, { onDelete: 'restrict' }),
    bookingId: uuid('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    bookingLinked: boolean('booking_linked').notNull().default(false),
    // Migr. 131: cómo se vinculó el turno ('own' | 'grid' | 'fijo'); NULL sin turno o v1.
    bookingLinkSource: text('booking_link_source'),
    startsAt: timestamp('starts_at', { withTimezone: true, mode: 'date' }).notNull(),
    format: integer('format').notNull(),
    maxStarters: integer('max_starters').notNull(),
    status: text('status').notNull().default('open'),
    startersCount: integer('starters_count').notNull().default(0),
    goalkeepersCount: integer('goalkeepers_count').notNull().default(0),
    entrySeq: integer('entry_seq').notNull().default(0),
    canceledAt: timestamp('canceled_at', { withTimezone: true, mode: 'date' }),
    canceledBy: uuid('canceled_by').references(() => players.id),
    // Migr. 133: cuándo se guardaron los equipos (NULL = nunca) y si fue a mano.
    teamsSavedAt: timestamp('teams_saved_at', { withTimezone: true, mode: 'date' }),
    teamsManual: boolean('teams_manual').notNull().default(false),
    // Migr. 137: el turno que el grupo vio por última vez (lo llena un trigger al vincular). La
    // cancha va sin FK: borrarla no tiene que frenarse por esto.
    seenStartsAt: timestamp('seen_starts_at', { withTimezone: true, mode: 'date' }),
    seenCourtId: uuid('seen_court_id'),
    // Migr. 138: la fecha se armó fuera del día y la hora del Fijo (no origina la cadena).
    offSlot: boolean('off_slot').notNull().default(false),
    // Migr. 149: rotan el arco (sin arqueros). NULL = nadie lo eligió.
    rotatingGoal: boolean('rotating_goal'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_rival_matchdays_code').on(t.inviteCode),
    uniqueIndex('uq_rival_matchdays_open_booking')
      .on(t.bookingId)
      .where(sql`${t.status} = 'open' AND ${t.bookingId} IS NOT NULL`),
    uniqueIndex('uq_rival_matchdays_open_fijo_date')
      .on(t.fijoId, t.startsAt)
      .where(sql`${t.status} = 'open' AND ${t.fijoId} IS NOT NULL`),
    index('idx_rival_matchdays_creator_open')
      .on(t.creatorPlayerId, t.startsAt)
      .where(sql`${t.status} = 'open'`),
    index('idx_rival_matchdays_tenant').on(t.tenantId),
    index('idx_rival_matchdays_fijo')
      .on(t.fijoId)
      .where(sql`${t.fijoId} IS NOT NULL`),
  ],
)

export const rivalMatchdayEntries = pgTable(
  'rival_matchday_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchdayId: uuid('matchday_id')
      .notNull()
      .references(() => rivalMatchdays.id, { onDelete: 'cascade' }),
    origin: text('origin').notNull(),
    playerId: uuid('player_id').references(() => players.id),
    addedByPlayerId: uuid('added_by_player_id').references(() => players.id),
    guestName: text('guest_name'),
    guestRelation: text('guest_relation'),
    claimedAt: timestamp('claimed_at', { withTimezone: true, mode: 'date' }),
    role: text('role').notNull(),
    status: text('status').notNull(),
    queueSeq: integer('queue_seq').notNull(),
    // Migr. 133: equipo del titular ('white' = sin pechera, 'bib' = con pechera); NULL sin equipos.
    team: text('team'),
    // Migr. 134: goles del titular en el post-partido (0..99). Se van con el lugar.
    goals: smallint('goals').notNull().default(0),
    // Migr. 140: por qué club juega el lugar en un partido de club; NULL en sueltos y Fijos.
    clubId: uuid('club_id'),
    // Migr. 148: vino en la lista pegada al armar. No cuenta para el tope de 3 y no se baja con nadie.
    fromList: boolean('from_list').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_rival_md_entries_player')
      .on(t.matchdayId, t.playerId)
      .where(sql`${t.playerId} IS NOT NULL`),
    uniqueIndex('uq_rival_md_entries_seq').on(t.matchdayId, t.queueSeq),
    index('idx_rival_md_entries_player')
      .on(t.playerId)
      .where(sql`${t.playerId} IS NOT NULL`),
    index('idx_rival_md_entries_added_by')
      .on(t.addedByPlayerId)
      .where(sql`${t.addedByPlayerId} IS NOT NULL`),
  ],
)

// Sprint 2, entrega 3 (migr. 134): el post-partido, uno por partido. white = sin pechera, bib = con
// pechera; `split = false` es "Guardar solo el marcador". Los en contra son un conteo por lado, sin
// persona. Deny-all para la app (lo leen y escriben `rival_md_result` / `rival_md_save_result`); el
// worker solo lo lee (export). Cae por CASCADE con el partido.
export const rivalMatchdayResults = pgTable(
  'rival_matchday_results',
  {
    matchdayId: uuid('matchday_id')
      .primaryKey()
      .references(() => rivalMatchdays.id, { onDelete: 'cascade' }),
    whiteScore: smallint('white_score').notNull(),
    bibScore: smallint('bib_score').notNull(),
    split: boolean('split').notNull(),
    ownGoalsWhite: smallint('own_goals_white').notNull().default(0),
    ownGoalsBib: smallint('own_goals_bib').notNull().default(0),
    figuraEntryId: uuid('figura_entry_id').references(() => rivalMatchdayEntries.id, {
      onDelete: 'set null',
    }),
    savedBy: uuid('saved_by').references(() => players.id),
    firstSavedAt: timestamp('first_saved_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_rival_md_results_figura')
      .on(t.figuraEntryId)
      .where(sql`${t.figuraEntryId} IS NOT NULL`),
    index('idx_rival_md_results_saved_by')
      .on(t.savedBy)
      .where(sql`${t.savedBy} IS NOT NULL`),
  ],
)

// Sprint 2, entrega 1 (migr. 131): tope de búsquedas por nombre del turno de la grilla, un conteo
// por cuenta y día ART, sin nombres. Mismo régimen deny-all: la escriben solo las funciones
// `rival_md_*`; el worker la purga a los 30 días y la exporta.
export const rivalLinkAttempts = pgTable(
  'rival_link_attempts',
  {
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id),
    day: date('day', { mode: 'string' }).notNull(),
    count: integer('count').notNull().default(0),
    // Los turnos que mostró la última búsqueda contada (confirmar uno de esos no vuelve a contar).
    foundBookings: uuid('found_bookings')
      .array()
      .notNull()
      .default(sql`'{}'`),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.day] }),
    index('idx_rival_link_attempts_day').on(t.day),
  ],
)

// Sprint 3, entrega 3 (migr. 137): "Pedí tu cancha". Qué complejo falta, sin contacto de ninguna
// persona; la cuenta queda para el tope diario y el export, y la baja la anula. Deny-all para la
// app (la escribe `rival_venue_request`); el worker la exporta y la purga a los 12 meses.
export const rivalVenueRequests = pgTable(
  'rival_venue_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    playerId: uuid('player_id').references(() => players.id),
    venueName: text('venue_name').notNull(),
    city: text('city').notNull(),
    instagram: text('instagram'),
    frequency: text('frequency').notNull(),
    source: text('source').notNull().default('rival'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_rival_venue_requests_player')
      .on(t.playerId, t.createdAt)
      .where(sql`${t.playerId} IS NOT NULL`),
    index('idx_rival_venue_requests_created').on(t.createdAt),
  ],
)

// Sprint 3, entrega 4 (migr. 139): Mi Club. Sin `tenant_id` (el club es de los jugadores; el
// complejo de local es opcional y el wipe lo anula). Deny-all para la app: se lee y escribe por
// `rival_club_*`. El worker exporta, asienta lo vencido y purga las membresías cerradas a 60 días.
export const rivalClubs = pgTable(
  'rival_clubs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    initials: text('initials').notNull(),
    shield: text('shield').notNull(),
    pattern: text('pattern').notNull(),
    colorA: text('color_a').notNull(),
    colorB: text('color_b').notNull(),
    homeTenantId: uuid('home_tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
    inviteToken: text('invite_token').notNull(),
    invitePaused: boolean('invite_paused').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    activatedAt: timestamp('activated_at', { withTimezone: true, mode: 'date' }),
    nameChangedAt: timestamp('name_changed_at', { withTimezone: true, mode: 'date' }),
    visualChangedAt: timestamp('visual_changed_at', { withTimezone: true, mode: 'date' }),
    archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'date' }),
    nameReleasedAt: timestamp('name_released_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    uniqueIndex('uq_rival_clubs_name')
      .on(t.nameKey)
      .where(sql`${t.nameReleasedAt} IS NULL`),
    uniqueIndex('uq_rival_clubs_invite').on(t.inviteToken),
    index('idx_rival_clubs_home_tenant')
      .on(t.homeTenantId)
      .where(sql`${t.homeTenantId} IS NOT NULL`),
  ],
)

export const rivalClubMembers = pgTable(
  'rival_club_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clubId: uuid('club_id')
      .notNull()
      .references(() => rivalClubs.id, { onDelete: 'cascade' }),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id),
    role: text('role').notNull().default('player'),
    number: smallint('number').notNull(),
    isFounder: boolean('is_founder').notNull().default(false),
    joinedAt: timestamp('joined_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    leftAt: timestamp('left_at', { withTimezone: true, mode: 'date' }),
    leftOfficial: boolean('left_official'),
  },
  (t) => [
    uniqueIndex('uq_rival_club_members_player')
      .on(t.playerId)
      .where(sql`${t.leftAt} IS NULL`),
    uniqueIndex('uq_rival_club_members_number')
      .on(t.clubId, t.number)
      .where(sql`${t.leftAt} IS NULL`),
    uniqueIndex('uq_rival_club_members_captain')
      .on(t.clubId)
      .where(sql`${t.leftAt} IS NULL AND ${t.role} = 'captain'`),
    uniqueIndex('uq_rival_club_members_vice')
      .on(t.clubId)
      .where(sql`${t.leftAt} IS NULL AND ${t.role} = 'vice'`),
    index('idx_rival_club_members_club')
      .on(t.clubId)
      .where(sql`${t.leftAt} IS NULL`),
    index('idx_rival_club_members_history')
      .on(t.playerId, t.leftAt)
      .where(sql`${t.leftAt} IS NOT NULL`),
  ],
)

// Sprint 3, entrega 5 (migr. 140): partido de club. `awayClubId` NULL = falta rival; sin CASCADE
// desde el club (un club con partidos no se borra). Deny-all para la app (`rival_club_match_*`); el
// worker la lee (export y purga) y cae por CASCADE con el partido.
export const rivalClubMatches = pgTable(
  'rival_club_matches',
  {
    matchdayId: uuid('matchday_id')
      .primaryKey()
      .references(() => rivalMatchdays.id, { onDelete: 'cascade' }),
    homeClubId: uuid('home_club_id')
      .notNull()
      .references(() => rivalClubs.id),
    awayClubId: uuid('away_club_id').references(() => rivalClubs.id),
    rivalToken: text('rival_token').notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    index('idx_rival_club_matches_home').on(t.homeClubId),
    index('idx_rival_club_matches_away')
      .on(t.awayClubId)
      .where(sql`${t.awayClubId} IS NOT NULL`),
  ],
)

// El resultado entre clubes (migr. 140): `pending` → `confirmed` o `no_agreement`; confirmado no
// cambia. Deny-all para la app (`rival_club_result_*`); cae por CASCADE con el partido.
export const rivalClubResults = pgTable(
  'rival_club_results',
  {
    matchdayId: uuid('matchday_id')
      .primaryKey()
      .references(() => rivalClubMatches.matchdayId, { onDelete: 'cascade' }),
    homeScore: smallint('home_score').notNull(),
    awayScore: smallint('away_score').notNull(),
    proposedByClub: uuid('proposed_by_club').notNull(),
    round: smallint('round').notNull().default(1),
    status: text('status').notNull().default('pending'),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true, mode: 'date' }),
    figuraEntryId: uuid('figura_entry_id').references(() => rivalMatchdayEntries.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_rival_club_results_figura')
      .on(t.figuraEntryId)
      .where(sql`${t.figuraEntryId} IS NOT NULL`),
  ],
)

// Sprint 3, entrega 6 (migr. 142): "Se busca". Deny-all para la app (`rival_search_*`); el worker
// las lee (export y mails) y las purga. El aviso cae por CASCADE con el partido.
export const rivalSearches = pgTable(
  'rival_searches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchdayId: uuid('matchday_id')
      .notNull()
      .references(() => rivalMatchdays.id, { onDelete: 'cascade' }),
    playersWanted: smallint('players_wanted').notNull().default(0),
    goalkeeper: boolean('goalkeeper').notNull().default(false),
    rival: boolean('rival').notNull().default(false),
    publishedBy: uuid('published_by')
      .notNull()
      .references(() => players.id),
    consentAt: timestamp('consent_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true, mode: 'date' }),
    hiddenAt: timestamp('hidden_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    uniqueIndex('uq_rival_searches_open')
      .on(t.matchdayId)
      .where(sql`${t.closedAt} IS NULL`),
    index('idx_rival_searches_matchday').on(t.matchdayId),
    index('idx_rival_searches_publisher').on(t.publishedBy),
  ],
)

export const rivalSearchContacts = pgTable('rival_search_contacts', {
  searchId: uuid('search_id')
    .primaryKey()
    .references(() => rivalSearches.id, { onDelete: 'cascade' }),
  whatsappDigits: text('whatsapp_digits').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
})

export const rivalSearchApplications = pgTable(
  'rival_search_applications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    searchId: uuid('search_id')
      .notNull()
      .references(() => rivalSearches.id, { onDelete: 'cascade' }),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id),
    clubId: uuid('club_id').references(() => rivalClubs.id, { onDelete: 'cascade' }),
    role: text('role'),
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true, mode: 'date' }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    uniqueIndex('uq_rival_search_applications').on(t.searchId, t.playerId),
    index('idx_rival_search_applications_player').on(t.playerId),
    index('idx_rival_search_applications_club')
      .on(t.clubId)
      .where(sql`${t.clubId} IS NOT NULL`),
  ],
)

export const rivalSearchReports = pgTable(
  'rival_search_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    searchId: uuid('search_id')
      .notNull()
      .references(() => rivalSearches.id, { onDelete: 'cascade' }),
    reporterPlayerId: uuid('reporter_player_id').references(() => players.id),
    reason: text('reason').notNull(),
    counts: boolean('counts').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    // Migr. 145: ya se miró en el super admin.
    reviewedAt: timestamp('reviewed_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    uniqueIndex('uq_rival_search_reports').on(t.searchId, t.reporterPlayerId),
    index('idx_rival_search_reports_reporter').on(t.reporterPlayerId),
  ],
)

// Bloquear y denunciar (migr. 145). Deny-all para la app; el worker lee y purga, y modera solo
// por las funciones `rival_mod_*`.
export const rivalBlocks = pgTable(
  'rival_blocks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    blockerPlayerId: uuid('blocker_player_id')
      .notNull()
      .references(() => players.id),
    blockedPlayerId: uuid('blocked_player_id')
      .notNull()
      .references(() => players.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_rival_blocks').on(t.blockerPlayerId, t.blockedPlayerId),
    index('idx_rival_blocks_blocked').on(t.blockedPlayerId),
  ],
)

export const rivalPersonReports = pgTable('rival_person_reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  reporterPlayerId: uuid('reporter_player_id').references(() => players.id),
  targetKind: text('target_kind').notNull(),
  targetPlayerId: uuid('target_player_id').references(() => players.id),
  targetEntryId: uuid('target_entry_id').references(() => rivalMatchdayEntries.id, {
    onDelete: 'cascade',
  }),
  targetFijoId: uuid('target_fijo_id').references(() => rivalFijos.id, { onDelete: 'cascade' }),
  targetClubId: uuid('target_club_id').references(() => rivalClubs.id, { onDelete: 'cascade' }),
  matchdayId: uuid('matchday_id').references(() => rivalMatchdays.id, { onDelete: 'set null' }),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('open'),
  actions: text('actions')
    .array()
    .notNull()
    .default(sql`'{}'`),
  actedAt: timestamp('acted_at', { withTimezone: true, mode: 'date' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'date' }),
})

/** Turnos que el super admin soltó y a quién (migr. 146). `bookingId` no tiene FK a propósito. */
export const rivalLinkVetoes = pgTable(
  'rival_link_vetoes',
  {
    bookingId: uuid('booking_id').notNull(),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.bookingId, t.playerId] }),
    index('idx_rival_link_vetoes_player').on(t.playerId),
  ],
)

/** Suspensiones de RIVAL (migr. 146). `endsAt` NULL = hasta que se levante. */
export const rivalSuspensions = pgTable(
  'rival_suspensions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    endsAt: timestamp('ends_at', { withTimezone: true, mode: 'date' }),
    liftedAt: timestamp('lifted_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    uniqueIndex('uq_rival_suspensions_current')
      .on(t.playerId)
      .where(sql`lifted_at IS NULL`),
    index('idx_rival_suspensions_player').on(t.playerId),
  ],
)
