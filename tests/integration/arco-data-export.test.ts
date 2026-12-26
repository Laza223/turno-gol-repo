import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { closeSql, getSql } from '@/shared/db/client'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkPlayerToTenant,
  linkStaffToTenant,
} from '../helpers/tenant'
import { insertBooking, insertCourt, insertPayment } from '../helpers/factories'

vi.mock('@/server/middleware/with-player', () => ({
  withPlayer:
    (handler: (req: NextRequest, user: { playerId: string }, tx: unknown) => unknown) =>
    async (req: NextRequest) => {
      const playerId = (globalThis as Record<string, unknown>).__AS_PLAYER__ as string
      const { getDb } = await import('@/shared/db/client')
      const { sql } = await import('drizzle-orm')
      return getDb().transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL ROLE authenticated`)
        await tx.execute(sql`SELECT set_config('app.current_player_id', ${playerId}, true)`)
        return handler(req, { playerId }, tx)
      })
    },
}))

import { GET as exportData } from '@/app/api/player/data-export/route'

let tenant: { id: string }
let player: { id: string; email: string }

beforeAll(async () => {
  const sql = getSql()
  await ensureRoles(sql)
  await cleanupAll(sql)
  tenant = await createTestTenant(sql)
  // NOTE: do NOT use seedIsolationData here — it inserts a random-day abonado
  // that pollutes other tests (race-abonado-vs-individual checks for empty
  // abonado state). We only need court + player + booking + payment.
  const staff = await createTestStaffUser(sql)
  await linkStaffToTenant(sql, tenant.id, staff.id)
  const courtId = await insertCourt(sql, tenant.id)

  player = await createTestPlayer(sql)
  await linkPlayerToTenant(sql, tenant.id, player.id)

  const bookingId = await insertBooking(sql, {
    tenantId: tenant.id,
    courtId,
    playerId: player.id,
    timeStart: '19:00',
    timeEnd: '20:00',
    status: 'confirmed',
    depositStatus: 'not_required',
    depositAmount: 0,
  })
  await insertPayment(sql, { tenantId: tenant.id, bookingId, playerId: player.id })

  ;(globalThis as Record<string, unknown>).__AS_PLAYER__ = player.id
}, 30_000)

afterAll(async () => {
  // Cleanup so other test files starting with a fresh DB find tables empty.
  await cleanupAll(getSql())
  await closeSql()
})

describe('ARCO data export endpoint (B9.2 — Ley 25.326 Art. 14)', () => {
  it('returns full player bundle (profile + bookings + payments + consents)', async () => {
    const req = new NextRequest('http://localhost/api/player/data-export')
    const res = await exportData(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.data).toBeDefined()
    expect(json.data.exported_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(json.data.retention_policy).toEqual({
      bookings: '12 months',
      payments: '5 years (legal AFIP retention)',
      // 24 meses = decisión del dueño (D5 2026-07-23), sync con
      // purgeOldAuditLogs y docs/legal/privacidad.md
      audit_logs: '24 months',
      rival_matches:
        '12 months after the match; saved WhatsApp deleted when it starts or is canceled',
      // Sync con purgeOldMatchdayData (RIVAL Fase 1).
      rival_matchdays: '12 months after the match; guest names cleared 30 days after it',
      // Sync con purgeOldMatchdayData, paso 4 (migr. 131).
      // Marcos y logros (migr. 147): caen con la carta.
      rival_card_awards: 'until you delete your account',
      rival_link_attempts: '30 days',
      rival_venue_requests: '12 months',
      // Mi Club (migr. 139), sync con purgeOldClubData.
      rival_club_members: 'while you are in the club; 60 days after you leave',
      // Post-partido (migr. 134): cae con el partido.
      rival_matchday_results: '12 months after the match',
      // Partido de club (migr. 140): cae con el partido.
      rival_club_matches: '12 months after the match',
      rival_searches:
        '12 months after the match; applications 30 days after it; saved WhatsApp hidden when it starts and deleted within 7 days',
      // Bloquear y denunciar (migr. 145), sync con purgeOldPersonReports.
      rival_blocks: 'until you unblock the person or delete your account',
      rival_person_reports: '12 months; 30 days if it was dismissed',
      // Suspender y soltar un turno (migr. 146), sync con purgeOldRivalModeration.
      rival_suspensions: '12 months after it ends',
      rival_link_vetoes: '90 days',
    })
  })

  it('profile contains email, names, status, consents', async () => {
    const res = await exportData(new NextRequest('http://localhost/api/player/data-export'))
    const json = await res.json()

    expect(json.data.profile.id).toBe(player.id)
    expect(json.data.profile.email).toBe(player.email)
    expect(json.data.profile.first_name).toBeTruthy()
    expect(json.data.profile.status).toBe('active')
    expect(json.data.profile.agreed_to_terms_at).toBeTruthy()
    expect(json.data.profile.terms_version).toBe('v1')

    expect(json.data.consents).toMatchObject({
      terms_accepted: true,
      terms_version: 'v1',
      over_18_declaration: true,
    })
  })

  it('includes bookings array with the seeded booking', async () => {
    const res = await exportData(new NextRequest('http://localhost/api/player/data-export'))
    const json = await res.json()

    expect(Array.isArray(json.data.bookings)).toBe(true)
    expect(json.data.bookings.length).toBeGreaterThanOrEqual(1)
    expect(json.data.bookings[0]).toHaveProperty('id')
    expect(json.data.bookings[0]).toHaveProperty('tenant_id', tenant.id)
    expect(json.data.bookings[0]).toHaveProperty('court_id')
    expect(json.data.bookings[0]).toHaveProperty('status', 'confirmed')
  })

  it('includes payments array with the seeded payment', async () => {
    const res = await exportData(new NextRequest('http://localhost/api/player/data-export'))
    const json = await res.json()

    expect(Array.isArray(json.data.payments)).toBe(true)
    expect(json.data.payments.length).toBeGreaterThanOrEqual(1)
    expect(json.data.payments[0]).toHaveProperty('amount')
    expect(json.data.payments[0]).toHaveProperty('status')
  })

  it('includes tenant_relationships array', async () => {
    const res = await exportData(new NextRequest('http://localhost/api/player/data-export'))
    const json = await res.json()

    expect(Array.isArray(json.data.tenant_relationships)).toBe(true)
    expect(json.data.tenant_relationships.length).toBeGreaterThanOrEqual(1)
    expect(json.data.tenant_relationships[0]).toHaveProperty('tenant_id', tenant.id)
  })

  it('incluye lo de RIVAL del jugador y NUNCA el WhatsApp ni los datos de otra persona', async () => {
    const sql = getSql()
    const other = await createTestPlayer(sql)
    await sql`UPDATE players SET position = 'goalkeeper', zone = 'Luján', rival_accepted_at = NOW(),
              rival_terms_version = 'rival-test', signup_source = 'rival' WHERE id = ${player.id}`
    // Un partido que organiza el jugador (con SU WhatsApp) y uno de otro donde el jugador está.
    const [mine] = await sql<{ id: string }[]>`
      INSERT INTO rival_matches (tenant_id, organizer_player_id, starts_at, format, capacity, level, court_declared)
      VALUES (${tenant.id}, ${player.id}, NOW() + INTERVAL '2 days', 5, 10, 'parejo', true)
      RETURNING id
    `
    await sql`INSERT INTO rival_match_contacts (match_id, whatsapp_digits) VALUES (${mine!.id}, '5491100000001')`
    const [theirs] = await sql<{ id: string }[]>`
      INSERT INTO rival_matches (tenant_id, organizer_player_id, starts_at, format, capacity, level, court_declared)
      VALUES (${tenant.id}, ${other.id}, NOW() + INTERVAL '2 days', 5, 10, 'parejo', true)
      RETURNING id
    `
    await sql`INSERT INTO rival_match_contacts (match_id, whatsapp_digits) VALUES (${theirs!.id}, '5491100000002')`
    await sql`INSERT INTO rival_participants (tenant_id, match_id, player_id, status, origin)
              VALUES (${tenant.id}, ${theirs!.id}, ${player.id}, 'confirmed', 'invite')`
    await sql`INSERT INTO rival_reports (match_id, reporter_player_id, reported_player_id, reason)
              VALUES (${theirs!.id}, ${player.id}, ${other.id}, 'offensive')`
    await sql`INSERT INTO rival_alert_subscriptions (player_id, tenant_id, only_goalkeeper)
              VALUES (${player.id}, ${tenant.id}, true)`

    // "Pedí tu cancha" (migr. 137): solo sus pedidos.
    await sql`INSERT INTO rival_venue_requests (player_id, venue_name, city, frequency)
              VALUES (${player.id}, 'La Redonda', 'Luján', 'weekly'),
                     (${other.id}, 'PedidoDeOtro', 'Luján', 'sometimes')`

    const res = await exportData(new NextRequest('http://localhost/api/player/data-export'))
    const json = await res.json()
    const rival = json.data.rival
    expect(rival.venue_requests).toEqual([
      expect.objectContaining({ venue_name: 'La Redonda', frequency: 'weekly' }),
    ])
    expect(JSON.stringify(json)).not.toContain('PedidoDeOtro')

    // Mi Club (migr. 139): su club, nunca el link ni a los demás del plantel.
    const [club] = await sql<{ id: string }[]>`
      INSERT INTO rival_clubs (name, name_key, initials, shield, pattern, color_a, color_b, invite_token)
      VALUES ('Deportivo Export', 'deportivoexport', 'DE', 'swiss', 'sash', 'blue', 'yellow',
              'ABCDEFGHJKMNPQRSTUVWXYZ234567892') RETURNING id`
    await sql`INSERT INTO rival_club_members (club_id, player_id, role, number, is_founder)
              VALUES (${club!.id}, ${player.id}, 'captain', 10, true),
                     (${club!.id}, ${other.id}, 'player', 7, false)`
    const res2 = await exportData(new NextRequest('http://localhost/api/player/data-export'))
    const json2 = await res2.json()
    expect(json2.data.rival.clubs).toEqual([
      expect.objectContaining({ club_name: 'Deportivo Export', role: 'captain', number: 10 }),
    ])
    expect(JSON.stringify(json2)).not.toContain('ABCDEFGHJKMNPQRSTUVWXYZ234567892')

    expect(rival.profile).toMatchObject({
      position: 'goalkeeper',
      zone: 'Luján',
      terms_version: 'rival-test',
      signup_source: 'rival',
    })
    expect(rival.profile.accepted_at).toBeTruthy()
    expect(rival.organized_matches.map((m: { id: string }) => m.id)).toEqual([mine!.id])
    expect(rival.organized_matches[0].whatsapp_saved).toBe('5491100000001')
    // Participa en el de otro (y en el propio, por la fila del organizador).
    expect(rival.participations.map((p: { match_id: string }) => p.match_id).sort()).toEqual(
      [mine!.id, theirs!.id].sort(),
    )
    expect(rival.reports_made).toHaveLength(1)
    expect(rival.reports_made[0]).toMatchObject({ reason: 'offensive', about_a_person: true })
    expect(rival.alert_subscriptions).toEqual([
      expect.objectContaining({ tenant_id: tenant.id, only_goalkeeper: true }),
    ])

    // Nada de otra persona: ni su WhatsApp, ni su id, ni los códigos de invitación.
    const raw = JSON.stringify(json)
    expect(raw).not.toContain('5491100000002')
    expect(raw).not.toContain(other.id)
    expect(raw).not.toContain('invite_code')
  })

  it('incluye lo de RIVAL Fase 1 del jugador: apodo, Fijos, partidos, entradas e invitados; nada de otro', async () => {
    const sql = getSql()
    const other = await createTestPlayer(sql)
    // Con el perfil del cuestionario (migr. 133): puesto y división también son datos suyos.
    await sql`INSERT INTO rival_player_cards (player_id, nickname, accepted_at, terms_version,
                position, division, profile_source, profile_set_at)
              VALUES (${player.id}, 'Nico', NOW(), 'rival-fase1-test',
                'defender', 'b_metro', 'questionnaire', NOW())`
    await sql`INSERT INTO rival_player_cards (player_id, nickname, accepted_at, terms_version)
              VALUES (${other.id}, 'ApodoDeOtro', NOW(), 'rival-fase1-test')`
    const [fijo] = await sql<{ id: string }[]>`
      INSERT INTO rival_fijos (tenant_id, created_by_player_id, name, weekday, local_time)
      VALUES (${tenant.id}, ${other.id}, 'Martes 21:00 · Complejo', 2, '21:00') RETURNING id`
    await sql`INSERT INTO rival_fijo_members (fijo_id, player_id, role) VALUES (${fijo!.id}, ${other.id}, 'admin')`
    await sql`INSERT INTO rival_fijo_members (fijo_id, player_id) VALUES (${fijo!.id}, ${player.id})`
    await sql`UPDATE rival_player_cards SET face = 'cap', pinned = ARRAY['debut'], past_played = 12
              WHERE player_id = ${player.id}`
    await sql`INSERT INTO rival_card_awards (player_id, kind)
              VALUES (${player.id}, 'debut'), (${other.id}, 'figura')`
    // Uno que creó el jugador y uno del otro donde está anotado, con un invitado que anotó él
    // y uno que anotó el otro.
    const [mine] = await sql<{ id: string }[]>`
      INSERT INTO rival_matchdays (invite_code, tenant_id, creator_player_id, kind, starts_at, format, max_starters)
      VALUES (rival_md_generate_code(), ${tenant.id}, ${player.id}, 'casual', NOW() + INTERVAL '2 days', 5, 10)
      RETURNING id`
    const [theirs] = await sql<{ id: string }[]>`
      INSERT INTO rival_matchdays (invite_code, tenant_id, creator_player_id, kind, fijo_id, starts_at, format, max_starters, entry_seq)
      VALUES (rival_md_generate_code(), ${tenant.id}, ${other.id}, 'fijo', ${fijo!.id}, NOW() + INTERVAL '3 days', 5, 10, 4)
      RETURNING id`
    await sql`INSERT INTO rival_matchday_entries (matchday_id, origin, player_id, role, status, queue_seq)
              VALUES (${theirs!.id}, 'self', ${other.id}, 'field', 'starter', 1),
                     (${theirs!.id}, 'self', ${player.id}, 'goalkeeper', 'starter', 2)`
    await sql`INSERT INTO rival_matchday_entries (matchday_id, origin, added_by_player_id, guest_name, guest_relation, role, status, queue_seq)
              VALUES (${theirs!.id}, 'guest', ${player.id}, 'Rahul', 'family', 'field', 'starter', 3),
                     (${theirs!.id}, 'guest', ${other.id}, 'InvitadoDeOtro', 'friend', 'field', 'bench', 4)`
    // Equipos armados (migr. 133).
    await sql`UPDATE rival_matchdays SET teams_saved_at = NOW() WHERE id = ${theirs!.id}`
    await sql`UPDATE rival_matchday_entries SET team = CASE WHEN player_id = ${player.id} THEN 'bib' ELSE 'white' END
              WHERE matchday_id = ${theirs!.id} AND status = 'starter'`
    // Post-partido (migr. 134): 2 goles y la Figura del jugador; el invitado que anotó hizo 1
    // (dato del invitado: no sale). El resultado de `theirs` lo cargó el otro; el de `mine`, él.
    await sql`UPDATE rival_matchday_entries SET goals = CASE WHEN player_id = ${player.id} THEN 2 ELSE 1 END
              WHERE matchday_id = ${theirs!.id} AND status = 'starter'
                AND (player_id = ${player.id} OR guest_name = 'Rahul')`
    await sql`INSERT INTO rival_matchday_results (matchday_id, white_score, bib_score, split, figura_entry_id, saved_by)
              SELECT ${theirs!.id}, 1, 2, true, e.id, ${other.id} FROM rival_matchday_entries e
              WHERE e.matchday_id = ${theirs!.id} AND e.player_id = ${player.id}`
    await sql`INSERT INTO rival_matchday_results (matchday_id, white_score, bib_score, split, saved_by)
              VALUES (${mine!.id}, 4, 4, false, ${player.id})`
    // El tope de búsquedas por nombre del turno de la grilla (migr. 131): solo el conteo propio.
    await sql`INSERT INTO rival_link_attempts (player_id, day, count)
              VALUES (${player.id}, '2026-12-01', 3), (${other.id}, '2026-12-02', 4)`

    const res = await exportData(new NextRequest('http://localhost/api/player/data-export'))
    const json = await res.json()
    const rival = json.data.rival

    expect(rival.card).toMatchObject({
      nickname: 'Nico',
      terms_version: 'rival-fase1-test',
      position: 'defender',
      division: 'b_metro',
      profile_source: 'questionnaire',
    })
    expect(rival.card.profile_set_at).toBeTruthy()
    // Tu Carta (migr. 144): los números, aunque estén en cero.
    // Marcos, logros y cara dibujada (migr. 147).
    expect(rival.card_look).toEqual({ face: 'cap', pinned: ['debut'], past_played: 12 })
    expect(rival.card_awards.map((a: { kind: string }) => a.kind)).toEqual(['debut'])
    expect(rival.card_awards[0].earned_at).toBeTruthy()
    expect(rival.card_totals_12_months).toEqual({ played: 0, wins: 0, figuras: 0, weeks: 0 })
    // El equipo (con o sin pechera) que le tocó, en sus entradas y en sus invitados.
    expect(rival.matchday_entries[0].team).toBe('bib')
    expect(rival.guests_added[0].team).toBe('white')
    expect(rival.fijos).toEqual([
      expect.objectContaining({ id: fijo!.id, role: 'member', left_at: null }),
    ])
    expect(rival.matchdays_created.map((m: { id: string }) => m.id)).toEqual([mine!.id])
    expect(rival.matchday_entries).toEqual([
      expect.objectContaining({ matchday_id: theirs!.id, role: 'goalkeeper', origin: 'self' }),
    ])
    expect(rival.guests_added).toEqual([
      expect.objectContaining({ guest_name: 'Rahul', guest_relation: 'family', claimed: false }),
    ])
    expect(rival.matchday_entries[0]).toMatchObject({ goals: 2, figura: true })
    expect(rival.guests_added[0]).not.toHaveProperty('goals')
    expect(rival.results_saved).toEqual([
      expect.objectContaining({
        matchday_id: mine!.id,
        white_score: 4,
        bib_score: 4,
        split: false,
      }),
    ])
    expect(rival.grid_link_attempts).toEqual([{ day: expect.anything(), count: 3 }])
    expect(JSON.stringify(rival.grid_link_attempts)).toContain('2026-12-01')

    // Nada de otra persona: ni su id, ni su apodo, ni el invitado que anotó, ni los códigos.
    const raw = JSON.stringify(json)
    expect(raw).not.toContain(other.id)
    expect(raw).not.toContain('ApodoDeOtro')
    expect(raw).not.toContain('InvitadoDeOtro')
    expect(raw).not.toContain('invite_code')
  })

  it('avisos de complejos: en qué se anotó y su número, nunca el que cargaron de otra persona', async () => {
    const sql = getSql()
    const me = (await createTestPlayer(sql)).id
    const staff = await createTestStaffUser(sql)
    await sql`UPDATE players SET phone = '+54 9 2323 55-0142' WHERE id = ${me}`
    const calls: string[] = []
    // Dos turnos suyos (uno con su número y otro con el de un amigo) y uno ajeno donde se anotó.
    for (const [playerId, digits] of [
      [me, '5492323550142'],
      [me, '5492323999888'],
      [null, '5492323777666'],
    ] as const) {
      const bookingId = await insertBooking(sql, {
        tenantId: tenant.id,
        courtId: await insertCourt(sql, tenant.id),
        playerId,
        status: 'confirmed',
      })
      const [call] = await sql<{ id: string }[]>`
        INSERT INTO match_calls (tenant_id, booking_id, starts_at, kind, created_by_staff)
        SELECT tenant_id, id, starts_at, 'rival', ${staff.id} FROM bookings WHERE id = ${bookingId}
        RETURNING id
      `
      await sql`
        INSERT INTO match_call_contacts (call_id, tenant_id, whatsapp_digits)
        VALUES (${call!.id}, ${tenant.id}, ${digits})
      `
      calls.push(call!.id)
    }
    await sql`
      INSERT INTO match_call_signups (tenant_id, call_id, player_id)
      VALUES (${tenant.id}, ${calls[2]!}, ${me})
    `
    ;(globalThis as Record<string, unknown>).__AS_PLAYER__ = me
    const res = await exportData(new NextRequest('http://localhost/api/player/data-export'))
    ;(globalThis as Record<string, unknown>).__AS_PLAYER__ = player.id

    const raw = await res.text()
    expect(raw).not.toContain('match_calls_error')
    expect(raw).toContain('5492323550142')
    expect(raw).not.toContain('5492323999888')
    expect(raw).not.toContain('5492323777666')
    const found = raw.match(/"signups":(\[.*?\])/)
    expect(JSON.parse(found![1]!)).toHaveLength(1)
  })

  it('RLS isolation: another player cannot read this player export', async () => {
    const sql = getSql()
    const otherPlayer = await createTestPlayer(sql)
    await linkPlayerToTenant(sql, tenant.id, otherPlayer.id)
    ;(globalThis as Record<string, unknown>).__AS_PLAYER__ = otherPlayer.id

    const res = await exportData(new NextRequest('http://localhost/api/player/data-export'))
    expect(res.status).toBe(200)
    const json = await res.json()
    // Other player has no bookings/payments — bundle is empty for them.
    expect(json.data.profile.id).toBe(otherPlayer.id)
    expect(json.data.bookings.length).toBe(0)
    expect(json.data.payments.length).toBe(0)

    // Reset for next tests.
    ;(globalThis as Record<string, unknown>).__AS_PLAYER__ = player.id
  })
})
