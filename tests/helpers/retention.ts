import type { Sql } from 'postgres'
import { adminSql } from './admin-db'
import {
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
  linkPlayerToTenant,
  linkStaffToTenant,
} from './tenant'
import {
  insertBooking,
  insertBookingSettlement,
  insertCashFlow,
  insertCourt,
  insertNotification,
  insertPayment,
  insertAuditLog,
  insertAbonado,
  insertBan,
  insertDailyCashClose,
  insertSubscription,
  getOrCreatePlanId,
  insertTournament,
  insertTournamentTeam,
  insertTournamentTeamPlayer,
  insertTournamentStage,
  insertTournamentMatch,
  insertTournamentMatchEvent,
  insertWhatsappChat,
  insertWhatsappConnection,
  insertWhatsappMessage,
} from './factories'

/**
 * Seed compartido por los tests del worker de retención
 * (`data-retention-cleanup.test.ts` y `data-retention-worker-role.test.ts`).
 * Extraído del primero cuando el segundo (rol real, sin superusuario) empezó a
 * necesitar exactamente el mismo grafo.
 */

export type TenantBundle = {
  tenantId: string
  playerId: string
  staffId: string
  bookingId: string
}

/**
 * Creates a tenant with one row in every isolated child table plus a full set
 * of PII / MP-credential fields populated (so anonymization asserts something
 * real: NULL→NULL would prove nothing).
 *
 * The booking ends up TERMINAL (`completed`) with the circular FK actually
 * populated (`bookings.payment_id` → payments → `payments.booking_id`): the
 * wipe must delete terminal bookings and both halves of the cycle without
 * `session_replication_role` (migr. 058 defers `fk_bookings_payment`
 * instead) — a seed without the cycle would let a broken wipe pass.
 *
 * - `scheduleDaysAgo`: number → `scheduled_deletion_at = NOW() - INTERVAL n days`
 *   (negative ⇒ future). `null`/omitted ⇒ leave NULL (not a deletion target).
 * - `status`: tenant_status to force. Defaults to `'churned'` when a past
 *   deletion is scheduled, otherwise the table default (`'trialing'`).
 */
export async function setupTenant(
  opts: {
    scheduleDaysAgo?: number | null
    status?: string
    mpSubscriptionId?: string
  } = {},
): Promise<TenantBundle> {
  const sql = adminSql()
  const tenant = await createTestTenant(sql)
  const player = await createTestPlayer(sql)
  const staff = await createTestStaffUser(sql)
  await linkPlayerToTenant(sql, tenant.id, player.id)
  await linkStaffToTenant(sql, tenant.id, staff.id)

  const courtId = await insertCourt(sql, tenant.id)
  const bookingId = await insertBooking(sql, {
    tenantId: tenant.id,
    courtId,
    playerId: player.id,
  })
  const paymentId = await insertPayment(sql, {
    tenantId: tenant.id,
    bookingId,
    playerId: player.id,
  })
  // Bot de WhatsApp (migr. 096): el chat donde nació la reserva. Se enlaza en el
  // MISMO UPDATE que la vuelve terminal (abajo), por la misma razón.
  const whatsappChatId = await insertWhatsappChat(sql, { tenantId: tenant.id })
  // Cerrar el ciclo bookings ↔ payments Y volver el booking terminal en el
  // MISMO UPDATE: una vez `completed`, enforce_booking_invariants bloquea
  // cualquier UPDATE posterior. payment_method='mercadopago' acompaña por
  // chk_booking_payment_consistency (mercadopago ⇔ payment_id NOT NULL).
  await sql`
    UPDATE bookings
    SET payment_id = ${paymentId},
        payment_method = 'mercadopago',
        whatsapp_chat_id = ${whatsappChatId},
        status = 'completed'::booking_status
    WHERE id = ${bookingId}
  `
  // Conexión del número + un mensaje entrante y un aviso saliente que apunta a la
  // reserva TERMINAL. El aviso ejercita la FK booking_id (ON DELETE CASCADE): con
  // SET NULL, el CHECK notice_valid haría reventar el borrado de la reserva.
  await insertWhatsappConnection(sql, { tenantId: tenant.id })
  await insertWhatsappMessage(sql, {
    tenantId: tenant.id,
    chatId: whatsappChatId,
    direction: 'inbound',
  })
  await insertWhatsappMessage(sql, {
    tenantId: tenant.id,
    chatId: whatsappChatId,
    direction: 'outbound',
    bookingId,
    notice: 'deposit_confirmed',
  })
  await insertCashFlow(sql, { tenantId: tenant.id, registeredBy: staff.id, bookingId })
  await insertNotification(sql, {
    tenantId: tenant.id,
    recipientType: 'player',
    recipientId: player.id,
  })
  await insertAuditLog(sql, {
    tenantId: tenant.id,
    actorId: staff.id,
    actorType: 'staff',
    resourceId: bookingId,
  })
  // "Dar por perdido" (migr. 108): FK a bookings sin CASCADE; obliga al wipe a
  // borrarlo ANTES que bookings.
  await sql`
    INSERT INTO booking_write_offs (tenant_id, booking_id, amount, written_off_by)
    VALUES (${tenant.id}, ${bookingId}, 1000, ${staff.id})
  `
  // "Se busca" (migr. 150): el aviso con el WhatsApp de quien lo pidió y un anotado. Va en un turno
  // propio y confirmado: en uno terminado, la limpieza borra el número de cualquier complejo.
  const callBookingId = await insertBooking(sql, {
    tenantId: tenant.id,
    courtId,
    timeStart: '18:00',
    timeEnd: '19:00',
    status: 'confirmed',
  })
  await sql`
    WITH c AS (
      INSERT INTO match_calls (tenant_id, booking_id, starts_at, kind, created_by_staff)
      SELECT tenant_id, id, starts_at, 'rival', ${staff.id} FROM bookings WHERE id = ${callBookingId}
      RETURNING id, tenant_id
    ), k AS (
      INSERT INTO match_call_contacts (call_id, tenant_id, whatsapp_digits)
      SELECT id, tenant_id, '5492323550142' FROM c
    )
    INSERT INTO match_call_signups (tenant_id, call_id, player_id)
    SELECT tenant_id, id, ${player.id} FROM c
  `
  const abonadoId = await insertAbonado(sql, tenant.id, courtId)
  // Turno saldado (migr. 121): un acuerdo mensual y una reserva terminal enlazada a él.
  // El settlement_id se enlaza en el MISMO UPDATE que la vuelve terminal (el trigger solo
  // deja tocarlo en un `completed` bajo el GUC del servicio). El turno con "dar por perdido"
  // es OTRO: un turno saldado no se da por perdido.
  const settlementId = await insertBookingSettlement(sql, {
    tenantId: tenant.id,
    createdByStaff: staff.id,
    abonadoId,
    courtId,
  })
  const settledBookingId = await insertBooking(sql, {
    tenantId: tenant.id,
    courtId,
    timeStart: '16:00',
    timeEnd: '17:00',
  })
  await sql`
    UPDATE bookings
    SET abonado_id = ${abonadoId},
        settlement_id = ${settlementId},
        status = 'completed'::booking_status
    WHERE id = ${settledBookingId}
  `
  await insertBan(sql, { tenantId: tenant.id, playerId: player.id, bannedBy: staff.id })
  await insertDailyCashClose(sql, { tenantId: tenant.id, closedBy: staff.id })
  const planId = await getOrCreatePlanId(sql)
  await insertSubscription(sql, { tenantId: tenant.id, planId })
  if (opts.mpSubscriptionId) {
    await sql`
      UPDATE tenant_subscriptions
      SET mp_subscription_id = ${opts.mpSubscriptionId}
      WHERE tenant_id = ${tenant.id}
    `
  }

  // Torneos (migr. 062/064/065). La cadena entera, para que el wipe se ejercite
  // de verdad: sin estas filas las 6 tablas contaban 0 antes y 0 después, así
  // que su DELETE nunca se verificaba.
  const tournamentId = await insertTournament(sql, tenant.id)
  const tournamentTeamId = await insertTournamentTeam(sql, {
    tenantId: tenant.id,
    tournamentId,
  })
  const tournamentTeamPlayerId = await insertTournamentTeamPlayer(sql, {
    tenantId: tenant.id,
    teamId: tournamentTeamId,
  })
  const tournamentStageId = await insertTournamentStage(sql, {
    tenantId: tenant.id,
    tournamentId,
  })
  const tournamentMatchId = await insertTournamentMatch(sql, {
    tenantId: tenant.id,
    tournamentId,
    stageId: tournamentStageId,
    homeTeamId: tournamentTeamId,
  })
  await insertTournamentMatchEvent(sql, {
    tenantId: tenant.id,
    tournamentId,
    matchId: tournamentMatchId,
    teamId: tournamentTeamId,
    teamPlayerId: tournamentTeamPlayerId,
  })
  // Migr. 066: un cobro de inscripción, que es cash_flows → tournament_teams.
  // Es lo que obliga al wipe a borrar cash_flows ANTES que los equipos; sin
  // esta fila el orden nunca se ejercita y una inversión pasaría en verde.
  await insertCashFlow(sql, {
    tenantId: tenant.id,
    registeredBy: staff.id,
    tournamentTeamId,
  })

  // RIVAL (migr. 099): un partido vinculado a la reserva (rival_matches.booking_id
  // referencia bookings SIN cascade: el wipe tiene que borrar RIVAL antes que
  // bookings, y sin esta fila ese orden nunca se ejercita), con su contacto, la
  // fila del organizador (la crea el trigger), una denuncia, la suscripción a
  // alertas y el dedupe de un envío. Se siembra por el pool admin (sin actor).
  const [rivalMatch] = await sql<{ id: string }[]>`
    INSERT INTO rival_matches (
      tenant_id, organizer_player_id, booking_id, starts_at, format, capacity, level
    )
    VALUES (
      ${tenant.id}, ${player.id}, ${bookingId}, NOW() + INTERVAL '2 days', 5, 10, 'parejo'
    )
    RETURNING id
  `
  await sql`
    INSERT INTO rival_match_contacts (match_id, whatsapp_digits)
    VALUES (${rivalMatch!.id}, '5491155551234')
  `
  await sql`
    INSERT INTO rival_reports (match_id, reporter_player_id, reason)
    VALUES (${rivalMatch!.id}, ${player.id}, 'spam')
  `
  await sql`
    INSERT INTO rival_alert_subscriptions (player_id, tenant_id)
    VALUES (${player.id}, ${tenant.id})
  `
  await sql`
    INSERT INTO rival_alert_sends (match_id, player_id, sent_on)
    VALUES (${rivalMatch!.id}, ${player.id}, CURRENT_DATE)
  `

  // RIVAL Fase 1 (migr. 130): un Fijo con su miembro y un partido de ese Fijo vinculado a la
  // reserva, con una entrada propia y un invitado. `rival_matchdays.fijo_id` es RESTRICT y
  // `booking_id` es SET NULL: sin estas filas, el orden del wipe (entradas → partidos → miembros
  // → Fijos, antes de `bookings`) nunca se ejercita. Por el pool admin (las tablas son deny-all).
  const [fijo] = await sql<{ id: string }[]>`
    INSERT INTO rival_fijos (tenant_id, created_by_player_id, name, weekday, local_time)
    VALUES (${tenant.id}, ${player.id}, 'Martes 21:00 · Complejo', 2, '21:00')
    RETURNING id
  `
  await sql`
    INSERT INTO rival_fijo_members (fijo_id, player_id, role)
    VALUES (${fijo!.id}, ${player.id}, 'admin')
  `
  const [matchday] = await sql<{ id: string }[]>`
    INSERT INTO rival_matchdays (
      invite_code, tenant_id, creator_player_id, kind, fijo_id, booking_id, booking_linked,
      starts_at, format, max_starters, entry_seq
    )
    VALUES (
      rival_md_generate_code(), ${tenant.id}, ${player.id}, 'fijo', ${fijo!.id}, ${bookingId}, true,
      NOW() + INTERVAL '2 days', 5, 10, 2
    )
    RETURNING id
  `
  await sql`
    INSERT INTO rival_matchday_entries (matchday_id, origin, player_id, role, status, queue_seq)
    VALUES (${matchday!.id}, 'self', ${player.id}, 'field', 'starter', 1)
  `
  await sql`
    INSERT INTO rival_matchday_entries (
      matchday_id, origin, added_by_player_id, guest_name, guest_relation, role, status, queue_seq
    )
    VALUES (${matchday!.id}, 'guest', ${player.id}, 'Rahul', 'family', 'field', 'starter', 2)
  `
  // Post-partido (migr. 134): resultado con la Figura en el invitado y un gol propio. Cuelga del
  // partido por CASCADE: el wipe no lo nombra y tiene que caer igual.
  await sql`UPDATE rival_matchday_entries SET goals = 1 WHERE matchday_id = ${matchday!.id} AND origin = 'self'`
  await sql`
    INSERT INTO rival_matchday_results (matchday_id, white_score, bib_score, split, figura_entry_id, saved_by)
    SELECT ${matchday!.id}, 1, 0, false, e.id, ${player.id}
    FROM rival_matchday_entries e WHERE e.matchday_id = ${matchday!.id} AND e.origin = 'guest'
  `

  // Hybrid / operational tenant-scoped rows the wipe must also clear.
  // reviews.booking_id is a RESTRICT FK to bookings: the wipe deletes reviews
  // before bookings or the bookings DELETE fails the FK check.
  await sql`
    INSERT INTO reviews (tenant_id, player_id, booking_id, rating, comment)
    VALUES (${tenant.id}, ${player.id}, ${bookingId}, ${5}, ${'buena cancha'})
  `
  await sql`
    INSERT INTO push_subscriptions (tenant_id, staff_user_id, endpoint, p256dh_key, auth_key)
    VALUES (${tenant.id}, ${staff.id}, ${'https://push.example/' + tenant.id}, ${'p256'}, ${'auth'})
  `
  await sql`
    INSERT INTO player_favorites (player_id, tenant_id)
    VALUES (${player.id}, ${tenant.id})
  `
  await sql`
    INSERT INTO feature_flags (key, value, tenant_id)
    VALUES (${'kill_switch'}, ${true}, ${tenant.id})
  `

  // Seed every anonymizable PII / MP-credential field with a non-null value so
  // the worker's UPDATE has something to actually scrub.
  //
  // `mp_user_id` va derivado del id del complejo, no fijo: una cuenta de
  // MercadoPago cobra para UN solo complejo (índice `uq_tenants_mp_user_id`,
  // migr. 069) y este helper se llama varias veces por test. Con un valor
  // constante, el segundo complejo choca con el primero.
  await sql`
    UPDATE tenants
    SET mp_access_token = ${'enc-token'},
        mp_refresh_token = ${'enc-refresh'},
        mp_user_id = ${`mp-user-${tenant.id}`},
        mp_public_key = ${'mp-pub-key'},
        mp_nickname = ${'MARCELO PEREZ'},
        mp_connected_at = NOW(),
        description = ${'Complejo de prueba'},
        logo_url = ${'https://cdn.example/logo.png'},
        cover_url = ${'https://cdn.example/cover.png'},
        whatsapp = ${'+5491122223333'},
        latitude = ${-34.6},
        longitude = ${-58.4}
    WHERE id = ${tenant.id}
  `

  if (opts.scheduleDaysAgo !== null && opts.scheduleDaysAgo !== undefined) {
    const status = opts.status ?? 'churned'
    await sql`
      UPDATE tenants
      SET scheduled_deletion_at = NOW() - INTERVAL '${sql.unsafe(String(opts.scheduleDaysAgo))} days',
          status = ${status}::tenant_status
      WHERE id = ${tenant.id}
    `
  } else if (opts.status) {
    await sql`
      UPDATE tenants SET status = ${opts.status}::tenant_status WHERE id = ${tenant.id}
    `
  }

  return { tenantId: tenant.id, playerId: player.id, staffId: staff.id, bookingId }
}

export type ChildCounts = {
  bookings: number
  payments: number
  cashFlows: number
  bookingSettlements: number
  bookingWriteOffs: number
  matchCalls: number
  matchCallContacts: number
  matchCallSignups: number
  notifications: number
  auditLogs: number
  abonados: number
  bans: number
  closes: number
  courts: number
  staffMembers: number
  playerRels: number
  subscriptions: number
  reviews: number
  pushSubs: number
  favorites: number
  flags: number
  // Torneos (migr. 062/064/065). Faltaban desde la fase 1: como el test compara
  // objetos completos, las tablas ausentes simplemente no se verificaban.
  tournaments: number
  tournamentTeams: number
  tournamentTeamPlayers: number
  tournamentStages: number
  tournamentMatches: number
  tournamentMatchEvents: number
  // Bot de WhatsApp (migr. 096).
  whatsappConnections: number
  whatsappChats: number
  whatsappMessages: number
  // RIVAL (migr. 099). Los contactos y los envíos de alertas no tienen tenant_id:
  // se cuentan por el partido.
  rivalMatches: number
  rivalParticipants: number
  rivalContacts: number
  rivalReports: number
  rivalAlertSubscriptions: number
  rivalAlertSends: number
  rivalFijos: number
  rivalFijoMembers: number
  rivalMatchdays: number
  rivalMatchdayEntries: number
  rivalMatchdayResults: number
}

export async function countChildren(sql: Sql, tenantId: string): Promise<ChildCounts> {
  const [r] = await sql<Array<Record<keyof ChildCounts, string>>>`
    SELECT
      (SELECT COUNT(*) FROM bookings WHERE tenant_id = ${tenantId})::text AS bookings,
      (SELECT COUNT(*) FROM payments WHERE tenant_id = ${tenantId})::text AS payments,
      (SELECT COUNT(*) FROM cash_flows WHERE tenant_id = ${tenantId})::text AS "cashFlows",
      (SELECT COUNT(*) FROM booking_settlements WHERE tenant_id = ${tenantId})::text AS "bookingSettlements",
      (SELECT COUNT(*) FROM booking_write_offs WHERE tenant_id = ${tenantId})::text AS "bookingWriteOffs",
      (SELECT COUNT(*) FROM match_calls WHERE tenant_id = ${tenantId})::text AS "matchCalls",
      (SELECT COUNT(*) FROM match_call_contacts WHERE tenant_id = ${tenantId})::text AS "matchCallContacts",
      (SELECT COUNT(*) FROM match_call_signups WHERE tenant_id = ${tenantId})::text AS "matchCallSignups",
      (SELECT COUNT(*) FROM notifications WHERE tenant_id = ${tenantId})::text AS notifications,
      (SELECT COUNT(*) FROM audit_logs WHERE tenant_id = ${tenantId})::text AS "auditLogs",
      (SELECT COUNT(*) FROM abonados WHERE tenant_id = ${tenantId})::text AS abonados,
      (SELECT COUNT(*) FROM tenant_player_bans WHERE tenant_id = ${tenantId})::text AS bans,
      (SELECT COUNT(*) FROM daily_cash_closes WHERE tenant_id = ${tenantId})::text AS closes,
      (SELECT COUNT(*) FROM courts WHERE tenant_id = ${tenantId})::text AS courts,
      (SELECT COUNT(*) FROM tenant_staff_members WHERE tenant_id = ${tenantId})::text AS "staffMembers",
      (SELECT COUNT(*) FROM player_tenant_relationships WHERE tenant_id = ${tenantId})::text AS "playerRels",
      (SELECT COUNT(*) FROM tenant_subscriptions WHERE tenant_id = ${tenantId})::text AS subscriptions,
      (SELECT COUNT(*) FROM reviews WHERE tenant_id = ${tenantId})::text AS reviews,
      (SELECT COUNT(*) FROM push_subscriptions WHERE tenant_id = ${tenantId})::text AS "pushSubs",
      (SELECT COUNT(*) FROM player_favorites WHERE tenant_id = ${tenantId})::text AS favorites,
      (SELECT COUNT(*) FROM feature_flags WHERE tenant_id = ${tenantId})::text AS flags,
      (SELECT COUNT(*) FROM tournaments WHERE tenant_id = ${tenantId})::text AS tournaments,
      (SELECT COUNT(*) FROM tournament_teams WHERE tenant_id = ${tenantId})::text AS "tournamentTeams",
      (SELECT COUNT(*) FROM tournament_team_players WHERE tenant_id = ${tenantId})::text AS "tournamentTeamPlayers",
      (SELECT COUNT(*) FROM tournament_stages WHERE tenant_id = ${tenantId})::text AS "tournamentStages",
      (SELECT COUNT(*) FROM tournament_matches WHERE tenant_id = ${tenantId})::text AS "tournamentMatches",
      (SELECT COUNT(*) FROM tournament_match_events WHERE tenant_id = ${tenantId})::text AS "tournamentMatchEvents",
      (SELECT COUNT(*) FROM whatsapp_connections WHERE tenant_id = ${tenantId})::text AS "whatsappConnections",
      (SELECT COUNT(*) FROM whatsapp_chats WHERE tenant_id = ${tenantId})::text AS "whatsappChats",
      (SELECT COUNT(*) FROM whatsapp_messages WHERE tenant_id = ${tenantId})::text AS "whatsappMessages",
      (SELECT COUNT(*) FROM rival_matches WHERE tenant_id = ${tenantId})::text AS "rivalMatches",
      (SELECT COUNT(*) FROM rival_participants WHERE tenant_id = ${tenantId})::text AS "rivalParticipants",
      (SELECT COUNT(*) FROM rival_match_contacts c JOIN rival_matches m ON m.id = c.match_id WHERE m.tenant_id = ${tenantId})::text AS "rivalContacts",
      (SELECT COUNT(*) FROM rival_reports r JOIN rival_matches m ON m.id = r.match_id WHERE m.tenant_id = ${tenantId})::text AS "rivalReports",
      (SELECT COUNT(*) FROM rival_alert_subscriptions WHERE tenant_id = ${tenantId})::text AS "rivalAlertSubscriptions",
      (SELECT COUNT(*) FROM rival_alert_sends a JOIN rival_matches m ON m.id = a.match_id WHERE m.tenant_id = ${tenantId})::text AS "rivalAlertSends",
      (SELECT COUNT(*) FROM rival_fijos WHERE tenant_id = ${tenantId})::text AS "rivalFijos",
      (SELECT COUNT(*) FROM rival_fijo_members fm JOIN rival_fijos f ON f.id = fm.fijo_id WHERE f.tenant_id = ${tenantId})::text AS "rivalFijoMembers",
      (SELECT COUNT(*) FROM rival_matchdays WHERE tenant_id = ${tenantId})::text AS "rivalMatchdays",
      (SELECT COUNT(*) FROM rival_matchday_entries e JOIN rival_matchdays m ON m.id = e.matchday_id WHERE m.tenant_id = ${tenantId})::text AS "rivalMatchdayEntries",
      (SELECT COUNT(*) FROM rival_matchday_results r JOIN rival_matchdays m ON m.id = r.matchday_id WHERE m.tenant_id = ${tenantId})::text AS "rivalMatchdayResults"
  `
  return {
    bookings: Number(r.bookings),
    payments: Number(r.payments),
    cashFlows: Number(r.cashFlows),
    bookingSettlements: Number(r.bookingSettlements),
    bookingWriteOffs: Number(r.bookingWriteOffs),
    matchCalls: Number(r.matchCalls),
    matchCallContacts: Number(r.matchCallContacts),
    matchCallSignups: Number(r.matchCallSignups),
    notifications: Number(r.notifications),
    auditLogs: Number(r.auditLogs),
    abonados: Number(r.abonados),
    bans: Number(r.bans),
    closes: Number(r.closes),
    courts: Number(r.courts),
    staffMembers: Number(r.staffMembers),
    playerRels: Number(r.playerRels),
    subscriptions: Number(r.subscriptions),
    reviews: Number(r.reviews),
    pushSubs: Number(r.pushSubs),
    favorites: Number(r.favorites),
    flags: Number(r.flags),
    tournaments: Number(r.tournaments),
    tournamentTeams: Number(r.tournamentTeams),
    tournamentTeamPlayers: Number(r.tournamentTeamPlayers),
    tournamentStages: Number(r.tournamentStages),
    tournamentMatches: Number(r.tournamentMatches),
    tournamentMatchEvents: Number(r.tournamentMatchEvents),
    whatsappConnections: Number(r.whatsappConnections),
    whatsappChats: Number(r.whatsappChats),
    whatsappMessages: Number(r.whatsappMessages),
    rivalMatches: Number(r.rivalMatches),
    rivalParticipants: Number(r.rivalParticipants),
    rivalContacts: Number(r.rivalContacts),
    rivalReports: Number(r.rivalReports),
    rivalAlertSubscriptions: Number(r.rivalAlertSubscriptions),
    rivalAlertSends: Number(r.rivalAlertSends),
    rivalFijos: Number(r.rivalFijos),
    rivalFijoMembers: Number(r.rivalFijoMembers),
    rivalMatchdays: Number(r.rivalMatchdays),
    rivalMatchdayEntries: Number(r.rivalMatchdayEntries),
    rivalMatchdayResults: Number(r.rivalMatchdayResults),
  }
}

export const ZERO: ChildCounts = {
  bookings: 0,
  payments: 0,
  cashFlows: 0,
  bookingSettlements: 0,
  bookingWriteOffs: 0,
  matchCalls: 0,
  matchCallContacts: 0,
  matchCallSignups: 0,
  notifications: 0,
  auditLogs: 0,
  abonados: 0,
  bans: 0,
  closes: 0,
  courts: 0,
  staffMembers: 0,
  playerRels: 0,
  subscriptions: 0,
  reviews: 0,
  pushSubs: 0,
  favorites: 0,
  flags: 0,
  tournaments: 0,
  tournamentTeams: 0,
  tournamentTeamPlayers: 0,
  tournamentStages: 0,
  tournamentMatches: 0,
  tournamentMatchEvents: 0,
  whatsappConnections: 0,
  whatsappChats: 0,
  whatsappMessages: 0,
  rivalMatches: 0,
  rivalParticipants: 0,
  rivalContacts: 0,
  rivalReports: 0,
  rivalAlertSubscriptions: 0,
  rivalAlertSends: 0,
  rivalFijos: 0,
  rivalFijoMembers: 0,
  rivalMatchdays: 0,
  rivalMatchdayEntries: 0,
  rivalMatchdayResults: 0,
}

export const FULL: ChildCounts = {
  bookings: 3,
  payments: 1,
  // Dos: el cobro del turno y el de la inscripción del torneo (migr. 066).
  cashFlows: 2,
  bookingSettlements: 1,
  bookingWriteOffs: 1,
  matchCalls: 1,
  matchCallContacts: 1,
  matchCallSignups: 1,
  notifications: 1,
  auditLogs: 1,
  abonados: 1,
  bans: 1,
  closes: 1,
  courts: 1,
  staffMembers: 1,
  playerRels: 1,
  subscriptions: 1,
  reviews: 1,
  pushSubs: 1,
  favorites: 1,
  flags: 1,
  tournaments: 1,
  tournamentTeams: 1,
  tournamentTeamPlayers: 1,
  tournamentStages: 1,
  tournamentMatches: 1,
  tournamentMatchEvents: 1,
  // El chat, la conexión del número y dos mensajes (un entrante y un aviso saliente).
  whatsappConnections: 1,
  whatsappChats: 1,
  whatsappMessages: 2,
  // El partido, la fila del organizador, su contacto, una denuncia, la suscripción y el dedupe.
  rivalMatches: 1,
  rivalParticipants: 1,
  rivalContacts: 1,
  rivalReports: 1,
  rivalAlertSubscriptions: 1,
  rivalAlertSends: 1,
  // RIVAL Fase 1: el Fijo, su miembro, el partido y dos entradas (propia e invitado).
  rivalFijos: 1,
  rivalFijoMembers: 1,
  rivalMatchdays: 1,
  rivalMatchdayEntries: 2,
  rivalMatchdayResults: 1,
}
