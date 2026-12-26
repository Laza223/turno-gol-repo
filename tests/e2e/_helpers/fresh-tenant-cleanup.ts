import type postgres from 'postgres'

type SqlClient = ReturnType<typeof postgres>

/**
 * DSN de superusuario. Igual que en `scripts/seed-e2e.ts`: el rol de la app
 * (`turnogol_app`) está restringido a propósito (migr. 037-039) y no puede hacer este
 * barrido. CI y el Supabase local comparten estas credenciales; el código de producción
 * nunca toma este camino.
 */
export const SEED_ADMIN_URL = 'postgres://postgres:postgres@127.0.0.1:54322/postgres'

/**
 * RIVAL Fase 1 (migr. 130) de un complejo, antes de `bookings` y de `tenants`. Los partidos
 * primero (las entradas caen por CASCADE) porque `rival_matchdays.fijo_id` es ON DELETE RESTRICT;
 * después los Fijos (los miembros caen por CASCADE).
 */
export async function deleteTenantMatchdayData(sql: SqlClient, tenantId: string): Promise<void> {
  await sql`DELETE FROM rival_matchdays WHERE tenant_id = ${tenantId}`
  await sql`DELETE FROM rival_fijos WHERE tenant_id = ${tenantId}`
}

/**
 * RIVAL Fase 1 de un jugador de fixture, antes de `DELETE FROM players` (ninguna FK a `players`
 * cascadea): lo que armó o canceló en cualquier complejo, sus lugares y los que anotó, sus Fijos
 * y su carta.
 */
export async function deletePlayerMatchdayData(
  sql: SqlClient,
  playerId: string,
  email: string,
): Promise<void> {
  const ids = sql`SELECT id FROM players WHERE id = ${playerId} OR email = ${email}`
  await sql`
    DELETE FROM rival_matchdays
    WHERE creator_player_id IN (${ids}) OR canceled_by IN (${ids})
       OR fijo_id IN (SELECT id FROM rival_fijos WHERE created_by_player_id IN (${ids}))
  `
  // Un resultado que cargó en un partido ajeno (admin de un Fijo) lo referencia por `saved_by`.
  await sql`UPDATE rival_matchday_results SET saved_by = NULL WHERE saved_by IN (${ids})`
  await sql`
    DELETE FROM rival_matchday_entries
    WHERE player_id IN (${ids}) OR added_by_player_id IN (${ids})
  `
  await sql`DELETE FROM rival_fijo_members WHERE player_id IN (${ids})`
  // Se busca (migr. 142): lo que dejó en partidos ajenos (el resto cae por CASCADE con el suyo).
  await sql`DELETE FROM rival_search_applications WHERE player_id IN (${ids})`
  await sql`DELETE FROM rival_search_reports WHERE reporter_player_id IN (${ids})`
  await sql`DELETE FROM rival_searches WHERE published_by IN (${ids})`
  // "Se busca" desde el panel (migr. 150): en qué se anotó.
  await sql`DELETE FROM match_call_signups WHERE player_id IN (${ids})`
  // Mi Club (migr. 139): sus membresías, y los clubes que quedaron sin nadie.
  await sql`DELETE FROM rival_club_members WHERE player_id IN (${ids})`
  // Partido de club (migr. 140): sus partidos frenan el borrado del club (FK sin cascada).
  await sql`
    DELETE FROM rival_matchdays m
    USING rival_club_matches x
    WHERE x.matchday_id = m.id
      AND EXISTS (
        SELECT 1 FROM rival_clubs c
        WHERE c.id IN (x.home_club_id, x.away_club_id)
          AND NOT EXISTS (SELECT 1 FROM rival_club_members cm WHERE cm.club_id = c.id)
      )
  `
  await sql`
    DELETE FROM rival_clubs c
    WHERE NOT EXISTS (SELECT 1 FROM rival_club_members cm WHERE cm.club_id = c.id)
  `
  await sql`DELETE FROM rival_fijos WHERE created_by_player_id IN (${ids})`
  await sql`DELETE FROM rival_venue_requests WHERE player_id IN (${ids})`
  await sql`DELETE FROM rival_player_cards WHERE player_id IN (${ids})`
  await sql`DELETE FROM rival_link_attempts WHERE player_id IN (${ids})`
}

/**
 * Borra todos los tenants que el "fresh admin" haya creado, con el orden de FK inverso.
 *
 * POR QUÉ EXISTE COMO HELPER COMPARTIDO Y NO COMO BLOQUE INLINE EN EL SEED:
 *
 * El fresh admin (`e2e-admin-fresh@turnogol.test`) es una fixture cuyo valor entero es
 * NO tener onboarding completo — `onboarding.spec.ts` lo usa justamente para eso.
 * Pero cualquier spec que maneje el wizard hasta el final le CONSUME esa propiedad: le
 * deja un tenant creado y el onboarding cerrado. A partir de ahí `/onboarding` redirige
 * a `/dashboard` y los tests de onboarding fallan, sin que nadie haya tocado el wizard.
 *
 * `seed-e2e.ts` ya limpiaba esto, pero corre UNA SOLA VEZ en el global setup: no protege
 * de una contaminación que pasa DURANTE la corrida. Eso es exactamente lo que hacía
 * `capture-screenshots.spec.ts` (crea "Complejo UX Audit" para sacarle fotos al wizard):
 * un solo spec dejaba 5 tests ajenos en rojo.
 *
 * Cualquier spec que complete el onboarding del fresh admin tiene que llamar a esto en su
 * `afterAll`. Vive acá, y no duplicado, para que el orden de FK no se desincronice cuando
 * se agregue una tabla nueva aislada por tenant.
 */
export async function deleteFreshAdminTenants(
  sql: SqlClient,
  freshStaffUserId: string,
): Promise<string[]> {
  const rows = (await sql`
    SELECT tenant_id FROM tenant_staff_members WHERE staff_user_id = ${freshStaffUserId}
  `) as unknown as Array<{ tenant_id: string }>

  const deleted: string[] = []
  for (const { tenant_id: tid } of rows) {
    await sql`DELETE FROM audit_logs WHERE tenant_id = ${tid}`
    await sql`DELETE FROM notifications WHERE tenant_id = ${tid}`
    // Cantina (migr. 048/049): el ledger referencia cash_flows — va primero.
    await sql`DELETE FROM stock_movements WHERE tenant_id = ${tid}`
    await sql`DELETE FROM canteen_tabs WHERE tenant_id = ${tid}`
    await sql`DELETE FROM canteen_products WHERE tenant_id = ${tid}`
    await sql`DELETE FROM daily_cash_opens WHERE tenant_id = ${tid}`
    await sql`DELETE FROM cash_flows WHERE tenant_id = ${tid}`
    await sql`DELETE FROM booking_write_offs WHERE tenant_id = ${tid}`
    await sql`DELETE FROM daily_cash_closes WHERE tenant_id = ${tid}`
    // Reseñas y RIVAL cuelgan de la reserva: van antes de `bookings` (ver la nota
    // equivalente en seed-e2e.ts). rival_match_contacts / rival_reports /
    // rival_alert_sends caen por CASCADE con rival_matches.
    await sql`DELETE FROM reviews WHERE tenant_id = ${tid}`
    await sql`DELETE FROM rival_participants WHERE tenant_id = ${tid}`
    await sql`DELETE FROM rival_alert_subscriptions WHERE tenant_id = ${tid}`
    await sql`DELETE FROM rival_matches WHERE tenant_id = ${tid}`
    // RIVAL Fase 1: las entradas y los miembros caen por CASCADE; partidos antes que Fijos (FK RESTRICT).
    await sql`DELETE FROM rival_matchdays WHERE tenant_id = ${tid}`
    await sql`DELETE FROM rival_fijos WHERE tenant_id = ${tid}`
    // payments.booking_id -> bookings.id es la pata inversa del FK circular que bookings
    // tiene con payments (004_isolated_tables.sql): hay que anularlo antes o el DELETE de
    // bookings viola payments_booking_id_fkey.
    await sql`UPDATE payments SET booking_id = NULL WHERE tenant_id = ${tid}`
    await sql`DELETE FROM match_call_contacts WHERE tenant_id = ${tid}`
    await sql`DELETE FROM match_call_signups WHERE tenant_id = ${tid}`
    await sql`DELETE FROM match_calls WHERE tenant_id = ${tid}`
    await sql`DELETE FROM bookings WHERE tenant_id = ${tid}`
    await sql`DELETE FROM booking_settlements WHERE tenant_id = ${tid}`
    await sql`DELETE FROM payments WHERE tenant_id = ${tid}`
    // Torneos (migrs. 062/064/065/066): hijos antes que padres, y todo el bloque
    // antes de `courts` — tournament_matches.court_id es NO ACTION y un partido
    // residual bloquea el DELETE de la cancha. Misma clase que el ledger de
    // cantina de arriba.
    await sql`DELETE FROM tournament_match_events WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tournament_matches WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tournament_team_players WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tournament_teams WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tournament_stages WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tournaments WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tenant_player_bans WHERE tenant_id = ${tid}`
    await sql`DELETE FROM abonados WHERE tenant_id = ${tid}`
    await sql`DELETE FROM courts WHERE tenant_id = ${tid}`
    await sql`DELETE FROM player_tenant_relationships WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tenant_staff_members WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tenant_subscriptions WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tenant_handoffs WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tenant_sellers WHERE tenant_id = ${tid}`
    // Misma trampa que en seed-e2e.ts: la FK de analytics_events (migr. 072)
    // no es CASCADE, y el tenant que dejó el wizard sí tiene tráfico propio.
    await sql`DELETE FROM analytics_events WHERE tenant_id = ${tid}`
    // Ídem para el bot de WhatsApp (096) y los favoritos (017): FK NO ACTION.
    await sql`DELETE FROM player_favorites WHERE tenant_id = ${tid}`
    await sql`DELETE FROM whatsapp_messages WHERE tenant_id = ${tid}`
    await sql`DELETE FROM whatsapp_chats WHERE tenant_id = ${tid}`
    await sql`DELETE FROM whatsapp_connections WHERE tenant_id = ${tid}`
    await sql`DELETE FROM tenants WHERE id = ${tid}`
    deleted.push(tid)
  }
  return deleted
}
