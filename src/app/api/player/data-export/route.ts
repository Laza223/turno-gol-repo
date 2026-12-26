import { NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { withPlayer } from '@/server/middleware/with-player'
import { notFound } from '@/shared/api-error'
import { getWorkerSql } from '@/shared/db/client'
import { players } from '@/shared/db/schema'
import { toWhatsappDigits } from '@/lib/whatsapp'
import { captureException, captureMessage } from '@/lib/sentry'

export const dynamic = 'force-dynamic'

/**
 * ARCO Acceso (Ley 25.326 Art. 14): right of access — full dataset export.
 *
 * Returns the authenticated player's personal data plus aggregated history.
 * Single-shot JSON response (no pagination by design — total data per player
 * is bounded by the 12-month retention window).
 *
 * Contents (per docs/legal/privacidad.md):
 *   - profile: players.* (excluding system internals)
 *   - bookings: last 12 months (booking_id, court_id, dates, status)
 *   - payments: last 5 years (payment_id, type, status, amount, dates)
 *   - tenant_relationships: bookings/no-show counters + flags per complex
 *   - bans: any tenant_player_bans rows
 *   - consents: terms_version + agreed_at + +18 flag
 *   - rival (migr. 099): perfil RIVAL, partidos organizados (con SU WhatsApp
 *     guardado mientras exista), participaciones, denuncias hechas y suscripciones
 *     a alertas. Nunca el WhatsApp, el email ni el nombre de otra persona.
 *   - rival Fase 1 (migr. 130): apodo y aceptación, Fijos, partidos creados,
 *     entradas propias e invitados que anotó.
 *   - safety (migr. 145): cuántas personas bloqueó, las denuncias que hizo y las
 *     medidas que recibió; nunca quién, ni por qué.
 *
 * Compliance traceability (ARCO Art. 22): audit_logs requires tenant_id NOT
 * NULL so cross-tenant exports are tracked via Sentry instead. A dedicated
 * player_data_exports table is planned for v1.5 if AAIP inspection requires it.
 */
export const GET = withPlayer(async (_req, user, tx) => {
  const profileRows = await tx.select().from(players).where(eq(players.id, user.playerId)).limit(1)

  if (!profileRows[0]) {
    return notFound('Player no encontrado.')
  }
  const profile = profileRows[0]

  // Compliance dump queries via the worker/service pool (RLS bypassed —
  // caza-bugs #8: getSql() is the RESTRICTED turnogol_app role and returned 0
  // rows here since these queries run outside withTenantContext/withPlayerContext,
  // so no SET LOCAL app.current_* was ever set for RLS to key off) — necessary
  // because:
  //   - payments / tenant_player_bans / cash_flows have tenant-scoped RLS but
  //     no player-scoped policy. A player has cross-tenant scope by design.
  //   - All queries are STRICTLY filtered by `player_id = ${user.playerId}`,
  //     where user.playerId comes from a Supabase-verified JWT.
  // This is the ARCO Art. 14 access right; the player can only see their own
  // data regardless of which tenant produced it.
  const adminSql = getWorkerSql()

  const bookings = await adminSql<Record<string, unknown>[]>`
    SELECT
      id, tenant_id, court_id, date, time_start, time_end,
      type, status, price_snapshot, deposit_amount, deposit_status,
      created_at, updated_at, canceled_at, canceled_reason
    FROM bookings
    WHERE player_id = ${user.playerId}
      AND created_at >= NOW() - INTERVAL '12 months'
    ORDER BY date DESC, starts_at DESC
  `

  const payments = await adminSql<Record<string, unknown>[]>`
    SELECT
      id, tenant_id, booking_id, amount, currency, type, method, status,
      mp_payment_id, processed_at, created_at
    FROM payments
    WHERE player_id = ${user.playerId}
      AND created_at >= NOW() - INTERVAL '5 years'
    ORDER BY created_at DESC
  `

  const tenantRelationships = await adminSql<Record<string, unknown>[]>`
    SELECT tenant_id, bookings_count, noshow_count, last_booking_at,
           first_seen_at, status, data_consent_at
    FROM player_tenant_relationships
    WHERE player_id = ${user.playerId}
  `

  const bans = await adminSql<Record<string, unknown>[]>`
    SELECT tenant_id, reason, banned_at
    FROM tenant_player_bans
    WHERE player_id = ${user.playerId}
  `

  // RIVAL (migr. 099). Todo filtrado por el jugador autenticado. `invite_code` queda
  // afuera (es una credencial del link, no un dato de la persona) y de las
  // denuncias solo se exporta si eran sobre una persona, no a quién: el id del
  // denunciado es dato de OTRO.
  const rivalOrganized = await adminSql<Record<string, unknown>[]>`
    SELECT m.id, m.tenant_id, m.booking_id, m.court_declared, m.starts_at, m.format,
           m.capacity, m.level, m.on_board, m.seeking, m.seeking_position, m.status,
           m.hidden_at, m.confirmed_count, m.filled_at, m.created_at,
           c.whatsapp_digits AS whatsapp_saved
    FROM rival_matches m
    LEFT JOIN rival_match_contacts c ON c.match_id = m.id
    WHERE m.organizer_player_id = ${user.playerId}
    ORDER BY m.starts_at DESC
  `

  const rivalParticipations = await adminSql<Record<string, unknown>[]>`
    SELECT id, match_id, tenant_id, role, status, origin, confirmed_at, decided_at, created_at
    FROM rival_participants
    WHERE player_id = ${user.playerId}
    ORDER BY created_at DESC
  `

  const rivalReports = await adminSql<Record<string, unknown>[]>`
    SELECT id, match_id, reason, (reported_player_id IS NOT NULL) AS about_a_person, created_at
    FROM rival_reports
    WHERE reporter_player_id = ${user.playerId}
    ORDER BY created_at DESC
  `

  const rivalAlertSubscriptions = await adminSql<Record<string, unknown>[]>`
    SELECT tenant_id, only_goalkeeper, created_at
    FROM rival_alert_subscriptions
    WHERE player_id = ${user.playerId}
  `

  // RIVAL Fase 1 (migr. 130). Mismo criterio: solo lo del jugador. El `invite_code` queda afuera
  // (credencial del link); de las entradas, nunca quién lo anotó (es dato de OTRO); de los
  // invitados que anotó, el nombre que escribió él y si alguien lo reclamó, nunca quién.
  // Seis lecturas independientes, fuera de toda transacción (pool worker): van en paralelo.
  const [
    rivalCard,
    rivalFijos,
    rivalMatchdaysCreated,
    rivalMatchdayEntries,
    rivalGuestsAdded,
    rivalLinkAttempts,
    rivalResultsSaved,
  ] = await Promise.all([
    adminSql<Record<string, unknown>[]>`
    SELECT nickname, accepted_at, terms_version, position, division, profile_source,
           profile_set_at, created_at, updated_at
    FROM rival_player_cards
    WHERE player_id = ${user.playerId}
  `,
    adminSql<Record<string, unknown>[]>`
    SELECT f.id, f.tenant_id, f.name, f.name_is_custom, f.weekday, f.local_time, f.archived_at,
           fm.role, fm.joined_at, fm.left_at
    FROM rival_fijo_members fm
    JOIN rival_fijos f ON f.id = fm.fijo_id
    WHERE fm.player_id = ${user.playerId}
    ORDER BY fm.joined_at DESC
  `,
    adminSql<Record<string, unknown>[]>`
    SELECT id, tenant_id, kind, fijo_id, booking_id, booking_linked, starts_at, format,
           max_starters, status, starters_count, canceled_at, created_at
    FROM rival_matchdays
    WHERE creator_player_id = ${user.playerId}
    ORDER BY starts_at DESC
  `,
    adminSql<Record<string, unknown>[]>`
    SELECT e.id, e.matchday_id, m.tenant_id, m.starts_at, e.origin, e.role, e.status, e.team,
           e.claimed_at, e.created_at,
           -- Migr. 134: sus goles y si fue la Figura en el post-partido.
           e.goals,
           EXISTS (SELECT 1 FROM rival_matchday_results r WHERE r.figura_entry_id = e.id) AS figura
    FROM rival_matchday_entries e
    JOIN rival_matchdays m ON m.id = e.matchday_id
    WHERE e.player_id = ${user.playerId}
    ORDER BY m.starts_at DESC
  `,
    adminSql<Record<string, unknown>[]>`
    SELECT e.id, e.matchday_id, m.tenant_id, m.starts_at, e.guest_name, e.guest_relation,
           e.role, e.status, e.team, (e.player_id IS NOT NULL) AS claimed, e.created_at
    FROM rival_matchday_entries e
    JOIN rival_matchdays m ON m.id = e.matchday_id
    WHERE e.added_by_player_id = ${user.playerId}
    ORDER BY m.starts_at DESC
  `,
    // Migr. 131: cuántas veces buscó por nombre el turno de la grilla, por día (sin nombres).
    adminSql<Record<string, unknown>[]>`
    SELECT day, count
    FROM rival_link_attempts
    WHERE player_id = ${user.playerId}
    ORDER BY day DESC
  `,
    // Migr. 134: los resultados que cargó (marcador del partido, sin personas: los goles y la
    // Figura de los demás son datos de ellos).
    adminSql<Record<string, unknown>[]>`
    SELECT r.matchday_id, m.tenant_id, m.starts_at, r.white_score, r.bib_score, r.split,
           r.own_goals_white, r.own_goals_bib, r.first_saved_at, r.updated_at
    FROM rival_matchday_results r
    JOIN rival_matchdays m ON m.id = r.matchday_id
    WHERE r.saved_by = ${user.playerId}
    ORDER BY m.starts_at DESC
  `,
  ])

  // Migr. 137: aislado. Si la lectura falla, se registra, el archivo dice qué parte faltó y el
  // resto sale igual.
  let venueRequests: Record<string, unknown>[] | null = null
  try {
    venueRequests = await adminSql<Record<string, unknown>[]>`
      SELECT venue_name, city, instagram, frequency, created_at
      FROM rival_venue_requests
      WHERE player_id = ${user.playerId}
      ORDER BY created_at DESC
    `
  } catch (err) {
    captureException(err, { tags: { module: 'data-export', part: 'rival_venue_requests' } })
  }

  // Migr. 139: sus clubes (también los que dejó, hasta que se purgan a los 60 días). Aislado como
  // el anterior. Del club, lo que es suyo y lo que identifica al club; nunca el link ni el plantel.
  let clubMemberships: Record<string, unknown>[] | null = null
  try {
    clubMemberships = await adminSql<Record<string, unknown>[]>`
      SELECT c.name AS club_name, c.initials, cm.role, cm.number, cm.is_founder, cm.joined_at,
             cm.left_at, cm.left_official
      FROM rival_club_members cm
      JOIN rival_clubs c ON c.id = cm.club_id
      WHERE cm.player_id = ${user.playerId}
      ORDER BY cm.joined_at DESC
    `
  } catch (err) {
    captureException(err, { tags: { module: 'data-export', part: 'rival_club_members' } })
  }

  // Migr. 140: los partidos de club en los que se anotó. Aislado como los anteriores. Los dos clubes,
  // el marcador oficial (o el que quedó sin confirmar), sus goles y si fue la Figura; de los demás,
  // nada (sus goles son datos de ellos).
  let clubMatches: Record<string, unknown>[] | null = null
  try {
    clubMatches = await adminSql<Record<string, unknown>[]>`
      SELECT m.starts_at, h.name AS home_club, a.name AS away_club, e.role, e.status,
             e.created_at, r.home_score, r.away_score, r.status AS result_status, r.confirmed_at,
             e.goals AS my_goals, (r.figura_entry_id = e.id) AS was_figura
      FROM rival_matchday_entries e
      JOIN rival_matchdays m ON m.id = e.matchday_id
      JOIN rival_club_matches x ON x.matchday_id = m.id
      JOIN rival_clubs h ON h.id = x.home_club_id
      LEFT JOIN rival_clubs a ON a.id = x.away_club_id
      LEFT JOIN rival_club_results r ON r.matchday_id = m.id
      WHERE e.player_id = ${user.playerId}
      ORDER BY m.starts_at DESC
    `
  } catch (err) {
    captureException(err, { tags: { module: 'data-export', part: 'rival_club_matches' } })
  }

  // Migr. 142: "Se busca". Aislado como los anteriores. Los avisos que publicó (con el WhatsApp
  // mientras siga guardado), sus postulaciones y sus denuncias; de los demás, nada.
  let searches: Record<string, unknown> | null = null
  try {
    const published = await adminSql<Record<string, unknown>[]>`
      SELECT s.players_wanted, s.goalkeeper, s.rival, s.created_at, s.consent_at, s.closed_at,
             m.starts_at AS match_starts_at, c.whatsapp_digits AS whatsapp
      FROM rival_searches s
      JOIN rival_matchdays m ON m.id = s.matchday_id
      LEFT JOIN rival_search_contacts c ON c.search_id = s.id
      WHERE s.published_by = ${user.playerId}
      ORDER BY s.created_at DESC
    `
    const applications = await adminSql<Record<string, unknown>[]>`
      SELECT a.role, a.status, a.created_at, a.decided_at, k.name AS club_name,
             m.starts_at AS match_starts_at
      FROM rival_search_applications a
      JOIN rival_searches s ON s.id = a.search_id
      JOIN rival_matchdays m ON m.id = s.matchday_id
      LEFT JOIN rival_clubs k ON k.id = a.club_id
      WHERE a.player_id = ${user.playerId}
      ORDER BY a.created_at DESC
    `
    const reports = await adminSql<Record<string, unknown>[]>`
      SELECT reason, created_at
      FROM rival_search_reports
      WHERE reporter_player_id = ${user.playerId}
      ORDER BY created_at DESC
    `
    searches = { published, applications, reports_made: reports }
  } catch (err) {
    captureException(err, { tags: { module: 'data-export', part: 'rival_searches' } })
  }

  // Migr. 150: los avisos "Se busca" de un complejo en los que se anotó, y su WhatsApp en los de
  // sus turnos. Solo si es el de su cuenta: el complejo pudo cargar el de otro que se lo pidió. Aislado como los anteriores.
  let matchCalls: Record<string, unknown> | null = null
  try {
    const signups = await adminSql<Record<string, unknown>[]>`
      SELECT t.name AS complex_name, c.kind, c.starts_at AS match_starts_at, s.created_at, s.left_at
      FROM match_call_signups s
      JOIN match_calls c ON c.id = s.call_id
      JOIN tenants t ON t.id = c.tenant_id
      WHERE s.player_id = ${user.playerId}
      ORDER BY s.created_at DESC
    `
    const contacts = await adminSql<Record<string, unknown>[]>`
      SELECT t.name AS complex_name, c.kind, c.starts_at AS match_starts_at,
             k.whatsapp_digits AS whatsapp, p.phone AS account_phone
      FROM match_call_contacts k
      JOIN match_calls c ON c.id = k.call_id
      JOIN bookings b ON b.id = c.booking_id
      JOIN tenants t ON t.id = c.tenant_id
      JOIN players p ON p.id = b.player_id
      WHERE b.player_id = ${user.playerId}
      ORDER BY c.starts_at DESC
    `
    const mine = contacts.flatMap(({ account_phone, ...row }) =>
      typeof account_phone === 'string' && toWhatsappDigits(account_phone) === row.whatsapp
        ? [row]
        : [],
    )
    matchCalls = { signups, my_number: mine }
  } catch (err) {
    captureException(err, { tags: { module: 'data-export', part: 'match_calls' } })
  }

  // Migr. 144: los números de Tu Carta. No se guardan: se calculan igual que en la pantalla. Aislado
  // como los anteriores.
  let cardTotals: Record<string, unknown> | null = null
  try {
    const rows = await adminSql<Record<string, unknown>[]>`
      SELECT played, wins, figuras, weeks FROM rival_card_totals(${user.playerId}::uuid)
    `
    cardTotals = rows[0] ?? null
  } catch (err) {
    captureException(err, { tags: { module: 'data-export', part: 'rival_card_totals' } })
  }

  // Migr. 147: los marcos y logros que ganó y cuándo, la cara elegida y los partidos ya borrados.
  // Aislado como los anteriores.
  let cardExtras: Record<string, unknown> | null = null
  try {
    const awards = await adminSql<Record<string, unknown>[]>`
      SELECT kind, earned_at FROM rival_card_awards
      WHERE player_id = ${user.playerId}
      ORDER BY earned_at, kind
    `
    const [look] = await adminSql<Record<string, unknown>[]>`
      SELECT face, pinned, past_played FROM rival_player_cards WHERE player_id = ${user.playerId}
    `
    cardExtras = { card_awards: awards, card_look: look ?? null }
  } catch (err) {
    captureException(err, { tags: { module: 'data-export', part: 'rival_card_awards' } })
  }

  // Migr. 145: bloqueos (cuántos y desde cuándo, sin nombres: son de otras personas), las
  // denuncias que hizo y, de las que recibió, solo la medida: nunca el motivo ni quién denunció.
  // Aislado como los anteriores.
  let safety: Record<string, unknown> | null = null
  try {
    const blocks = await adminSql<Record<string, unknown>[]>`
      SELECT created_at FROM rival_blocks
      WHERE blocker_player_id = ${user.playerId}
      ORDER BY created_at DESC
    `
    const made = await adminSql<Record<string, unknown>[]>`
      SELECT reason, target_kind AS about, created_at
      FROM rival_person_reports
      WHERE reporter_player_id = ${user.playerId}
      ORDER BY created_at DESC
    `
    // Una fila por medida y momento: varias denuncias juntas no dicen cuántas fueron.
    const measures = await adminSql<Record<string, unknown>[]>`
      SELECT DISTINCT u.action AS measure, r.acted_at AS taken_at
      FROM rival_person_reports r
      CROSS JOIN LATERAL unnest(r.actions) AS u(action)
      WHERE r.target_player_id = ${user.playerId}
      ORDER BY taken_at DESC
    `
    // Migr. 146: las suspensiones y cuándo se le sacó un turno que no era suyo.
    const suspensions = await adminSql<Record<string, unknown>[]>`
      SELECT reason, created_at, ends_at, lifted_at
      FROM rival_suspensions
      WHERE player_id = ${user.playerId}
      ORDER BY created_at DESC
    `
    const released = await adminSql<Record<string, unknown>[]>`
      SELECT created_at FROM rival_link_vetoes
      WHERE player_id = ${user.playerId}
      ORDER BY created_at DESC
    `
    safety = {
      suspensions,
      bookings_released: released.map((r) => r.created_at),
      blocked_people: { count: blocks.length, since: blocks.map((b) => b.created_at) },
      reports_made: made,
      measures_taken_on_you: measures,
    }
  } catch (err) {
    captureException(err, { tags: { module: 'data-export', part: 'rival_safety' } })
  }

  const bundle = {
    exported_at: new Date().toISOString(),
    retention_policy: {
      bookings: '12 months',
      payments: '5 years (legal AFIP retention)',
      // 24 meses = decisión del dueño (D5, 2026-07-23), implementada en
      // purgeOldAuditLogs — mantener en sync con ese worker y docs/legal/privacidad.md
      audit_logs: '24 months',
      // Mantener en sync con purgeOldRivalData (worker de retención).
      rival_matches:
        '12 months after the match; saved WhatsApp deleted when it starts or is canceled',
      // Mantener en sync con purgeOldMatchdayData (worker de retención).
      rival_matchdays: '12 months after the match; guest names cleared 30 days after it',
      // Caen con la carta, en la baja de cuenta.
      rival_card_awards: 'until you delete your account',
      rival_link_attempts: '30 days',
      // Mantener en sync con purgeOldVenueRequests (worker de retención).
      rival_venue_requests: '12 months',
      // Mantener en sync con purgeOldClubData (worker de retención).
      rival_club_members: 'while you are in the club; 60 days after you leave',
      // Cae con el partido (CASCADE): mismo plazo que rival_matchdays.
      rival_matchday_results: '12 months after the match',
      // Cae con el partido (CASCADE): mismo plazo que rival_matchdays.
      rival_club_matches: '12 months after the match',
      // Mantener en sync con purgeOldSearchData (worker de retención).
      rival_searches:
        '12 months after the match; applications 30 days after it; saved WhatsApp hidden when it starts and deleted within 7 days',
      rival_blocks: 'until you unblock the person or delete your account',
      // Mantener en sync con purgeOldPersonReports (worker de retención).
      rival_person_reports: '12 months; 30 days if it was dismissed',
      // Mantener en sync con purgeOldRivalModeration (worker de retención).
      rival_suspensions: '12 months after it ends',
      rival_link_vetoes: '90 days',
    },
    profile: {
      id: profile.id,
      email: profile.email,
      first_name: profile.firstName,
      last_name: profile.lastName,
      phone: profile.phone,
      preferred_area: profile.preferredArea,
      status: profile.status,
      avatar_url: profile.avatarUrl,
      agreed_to_terms_at: profile.agreedToTermsAt,
      terms_version: profile.termsVersion,
      created_at: profile.createdAt,
      last_login_at: profile.lastLoginAt,
    },
    consents: {
      terms_accepted: profile.agreedToTermsAt !== null,
      terms_version: profile.termsVersion,
      terms_accepted_at: profile.agreedToTermsAt,
      over_18_declaration: profile.agreedToTermsAt !== null, // ADR-012
    },
    bookings,
    payments,
    tenant_relationships: tenantRelationships,
    bans,
    rival: {
      profile: {
        position: profile.position,
        zone: profile.zone,
        avatar_url: profile.avatarUrl,
        accepted_at: profile.rivalAcceptedAt,
        terms_version: profile.rivalTermsVersion,
        signup_source: profile.signupSource,
      },
      organized_matches: rivalOrganized,
      participations: rivalParticipations,
      reports_made: rivalReports,
      alert_subscriptions: rivalAlertSubscriptions,
      card: rivalCard[0] ?? null,
      ...(cardTotals === null
        ? { card_totals_error: 'No pudimos incluir los números de tu Carta. Volvé a descargar.' }
        : { card_totals_12_months: cardTotals }),
      ...(cardExtras === null
        ? { card_awards_error: 'No pudimos incluir tus logros. Volvé a descargar.' }
        : cardExtras),
      fijos: rivalFijos,
      matchdays_created: rivalMatchdaysCreated,
      matchday_entries: rivalMatchdayEntries,
      guests_added: rivalGuestsAdded,
      grid_link_attempts: rivalLinkAttempts,
      results_saved: rivalResultsSaved,
      ...(venueRequests === null
        ? { venue_requests_error: 'No pudimos incluir tus pedidos de cancha. Volvé a descargar.' }
        : { venue_requests: venueRequests }),
      ...(clubMemberships === null
        ? { clubs_error: 'No pudimos incluir tus clubes. Volvé a descargar.' }
        : { clubs: clubMemberships }),
      ...(clubMatches === null
        ? { club_matches_error: 'No pudimos incluir tus partidos de club. Volvé a descargar.' }
        : { club_matches: clubMatches }),
      ...(searches === null
        ? { searches_error: 'No pudimos incluir tus avisos. Volvé a descargar.' }
        : { searches }),
      ...(matchCalls === null
        ? { match_calls_error: 'No pudimos incluir los avisos de complejos. Volvé a descargar.' }
        : { match_calls: matchCalls }),
      ...(safety === null
        ? { safety_error: 'No pudimos incluir tus bloqueos y denuncias. Volvé a descargar.' }
        : { safety }),
    },
  }

  // audit_logs.tenant_id is NOT NULL so we can't insert a tenant-less row.
  // Emit a Sentry message instead — captured in server logs for AAIP inspection.
  captureMessage('arco.data_exported', {
    level: 'info',
    extra: { player_id: user.playerId },
  })

  return NextResponse.json({ data: bundle })
})
