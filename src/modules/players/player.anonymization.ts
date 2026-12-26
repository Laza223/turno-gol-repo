import { sql } from 'drizzle-orm'
import { getWorkerDb } from '@/shared/db/client'
import { insertSystemAuditLog } from '@/shared/db/audit'
import { track } from '@/shared/observability'
import { REMOVED_CONTACT_NAME } from '@/modules/relationships/contact-identity'
import { lockPlayerRemoval } from '@/modules/relationships/player-removal-lock'
import { deletePlayerPhotoObject } from './player-photo.service'

export class PlayerNotFoundError extends Error {
  constructor(playerId: string) {
    super(`Player ${playerId} not found`)
    this.name = 'PlayerNotFoundError'
  }
}

export class PlayerAlreadyAnonymizedError extends Error {
  constructor(playerId: string) {
    super(`Player ${playerId} is already anonymized`)
    this.name = 'PlayerAlreadyAnonymizedError'
  }
}

/**
 * Anonymize a single player's PII (Ley 25.326 derecho de supresión).
 *
 * What happens:
 *   1. PII fields replaced: email → 'anon-<id>@anon.local', names → '[eliminado]',
 *      phone/avatar/preferredArea → NULL. El objeto de la foto en R2 se borra DESPUÉS
 *      del commit (nunca dentro de la tx) y con reintentos; si no se puede, lo levanta
 *      el barrido diario de huérfanos.
 *   2. Status → 'anonymized'; ban fields cleared.
 *   3. player_tenant_relationships → deleted (all tenants).
 *   4. tenant_player_bans → deleted (all tenants).
 *   5. abonados: sus turnos fijos siguen como estaban pero sin cuenta, con
 *      contact_name 'Jugador eliminado' y sin teléfono. Las fechas que faltan
 *      jugar muestran ese nombre, y las que guardaban nombre o teléfono (fijo
 *      vinculado a mano) los pierden en cualquier estado (migr. 126).
 *      bookings.player_id → NULL (preserves booking history for financial
 *      metrics without linking back to the anonymized player).
 *      reviews.comment → NULL (quedan las estrellas).
 *   6. payments.player_id → NULL (same reasoning).
 *   7. RIVAL (migr. 099): su WhatsApp guardado se borra de TODOS sus partidos; los
 *      partidos abiertos que organiza quedan cancelados; sus participaciones en
 *      partidos abiertos de otros pasan a `left` (la base promueve al banco);
 *      se borran sus suscripciones a alertas y se anulan position, zone,
 *      rival_accepted_at, rival_terms_version y signup_source. Las filas
 *      históricas (plantel, denuncias) siguen apuntando al jugador anonimizado.
 *   8. Audit logs created per-tenant for traceability.
 *
 * La cuenta de acceso (Supabase Auth) es un efecto externo: la borra quien llama,
 * después del commit (`deletePlayerAuthAccount`).
 *
 * Does NOT delete: bookings, payments, cash_flows — financial records stay
 * intact for the complexes' accounting/metrics.
 */
export async function anonymizePlayer(playerId: string): Promise<void> {
  // Cross-tenant by design: this DELETEs/UPDATEs tenant_player_bans, bookings
  // and payments across EVERY tenant the player ever touched, with no single
  // app.current_tenant_id to SET LOCAL. Under the restricted `turnogol_app`
  // pool (PR #30, FORCE RLS) those statements would each match 0 rows and the
  // ARCO deletion (Ley 25.326) would silently no-op on the RLS-isolated
  // tables while `players` still flips to anonymized — same bug class as
  // getStaffRole, needs the bypass-capable worker pool.
  const db = getWorkerDb()
  let avatarUrl: string | null = null

  await db.transaction(async (tx) => {
    // Primero de todo: espera las cargas de fijos en vuelo y frena las nuevas.
    await lockPlayerRemoval(playerId, 'removal', tx)
    // Habilita la única excepción del candado de turnos cerrados (migr. 126).
    await tx.execute(sql`SELECT set_config('app.player_removal', 'on', true)`)

    // ORDEN DE LOCKS: los turnos fijos ANTES que el jugador. El worker de fijos (y
    // reactivar o editar un fijo) toman el fijo y después insertan o tocan fechas,
    // que por la FK piden la fila del jugador: al revés, Postgres corta a uno.
    await tx.execute(sql`
      SELECT id FROM abonados WHERE player_id = ${playerId} ORDER BY id FOR UPDATE
    `)

    const rows = await tx.execute(sql`
      SELECT id, status, email, avatar_url FROM players WHERE id = ${playerId} FOR UPDATE
    `)
    const player = (
      rows as unknown as Array<{
        id: string
        status: string
        email: string
        avatar_url: string | null
      }>
    )[0]

    if (!player) throw new PlayerNotFoundError(playerId)
    if (player.status === 'anonymized') throw new PlayerAlreadyAnonymizedError(playerId)
    avatarUrl = player.avatar_url

    const affectedTenants = await tx.execute(sql`
      SELECT DISTINCT tenant_id AS "tenantId" FROM player_tenant_relationships
      WHERE player_id = ${playerId}
    `)
    const tenantIds = (affectedTenants as unknown as Array<{ tenantId: string }>).map(
      (r) => r.tenantId,
    )

    // Su WhatsApp en los avisos "Se busca" de sus turnos (migr. 150). Primero: abajo los turnos se
    // desvinculan de él y ya no habría por dónde encontrarlos.
    await tx.execute(sql`
      DELETE FROM match_call_contacts k
      USING match_calls c, bookings b
      LEFT JOIN abonados a ON a.id = b.abonado_id
      WHERE c.id = k.call_id AND b.id = c.booking_id
        AND (b.player_id = ${playerId} OR a.player_id = ${playerId})
    `)

    await tx.execute(sql`
      DELETE FROM tenant_player_bans WHERE player_id = ${playerId}
    `)

    await tx.execute(sql`
      DELETE FROM player_tenant_relationships WHERE player_id = ${playerId}
    `)

    // Turnos fijos (activos o no): quedan sin cuenta y sin los datos de contacto.
    // Va ANTES del UPDATE de `bookings` por el orden de locks del repo (primero el
    // fijo, después sus fechas: ver `lockAbonadoForCoverage`). Se vuelven a leer
    // por si apareció alguno después del lock de arriba.
    const fixedRows = await tx.execute(sql`
      SELECT id FROM abonados WHERE player_id = ${playerId} ORDER BY id FOR UPDATE
    `)
    for (const { id } of fixedRows as unknown as Array<{ id: string }>) {
      await tx.execute(sql`
        UPDATE abonados
        SET player_id = NULL, contact_name = ${REMOVED_CONTACT_NAME}, contact_phone = NULL,
            updated_at = NOW()
        WHERE id = ${id}
      `)
      // Sin cuenta, cada fecha muestra el nombre del fijo: se escribe en las que
      // faltan jugar y se pisa el nombre y teléfono en las que los guardaban.
      // `player_id` se anula en la misma sentencia: tocar la fecha dos veces vuelve
      // a chequear sus FK y pide la cancha, que otra carga puede tener tomada.
      await tx.execute(sql`
        UPDATE bookings
        SET guest_name = ${REMOVED_CONTACT_NAME}, guest_phone = NULL, updated_at = NOW(),
            player_id = CASE WHEN player_id = ${playerId} THEN NULL ELSE player_id END
        WHERE abonado_id = ${id}
          AND (
            (status IN ('confirmed', 'pending_payment') AND ends_at > NOW())
            OR guest_name IS NOT NULL
            OR guest_phone IS NOT NULL
          )
      `)
    }

    await tx.execute(sql`
      UPDATE bookings SET player_id = NULL, updated_at = NOW()
      WHERE player_id = ${playerId}
    `)

    await tx.execute(sql`
      UPDATE payments SET player_id = NULL
      WHERE player_id = ${playerId}
    `)

    // El texto de sus reseñas es público y puede nombrarlo; el puntaje queda.
    await tx.execute(sql`
      UPDATE reviews SET comment = NULL
      WHERE player_id = ${playerId} AND comment IS NOT NULL
    `)

    // RIVAL (migr. 099). Esta tx corre SIN `app.current_player_id` (pool worker),
    // así que los triggers BEFORE de reglas por actor se saltean y los UPDATE
    // de abajo pasan. Lo que NO depende del actor es el AFTER de `rival_participants`:
    // dispara con el cambio de estado, recuenta `confirmed_count` y promueve al
    // primero del banco cuando se libera un lugar. Por eso bajarlo a `left` con
    // un UPDATE (y no borrar la fila) es lo que mantiene el banco consistente.
    //
    // El WhatsApp se borra de TODOS sus partidos (también de los ya vencidos y
    // de los que no se cancelan abajo): es un dato personal, no un historial.
    await tx.execute(sql`
      DELETE FROM rival_match_contacts
      WHERE match_id IN (SELECT id FROM rival_matches WHERE organizer_player_id = ${playerId})
    `)
    // Los partidos abiertos que organiza se caen y salen del tablón (el CHECK
    // exige on_board = false al cancelar). Vencidos: son historia, no se tocan.
    // Mismo orden único de locks (099): por id, antes del UPDATE.
    await tx.execute(sql`
      SELECT id FROM rival_matches
      WHERE organizer_player_id = ${playerId} AND status = 'open' AND starts_at > NOW()
      ORDER BY id
      FOR UPDATE
    `)
    await tx.execute(sql`
      UPDATE rival_matches
      SET status = 'canceled', on_board = false, seeking = NULL, seeking_position = NULL
      WHERE organizer_player_id = ${playerId}
        AND status = 'open'
        AND starts_at > NOW()
    `)
    // Sus lugares en partidos abiertos de otros se liberan (confirmado, banco o
    // pedido pendiente). Las filas quedan, apuntando al jugador anonimizado.
    // Orden único de locks (099): primero los partidos, por id para no cruzarse
    // con otro barrido, y recién después las filas de participantes.
    await tx.execute(sql`
      SELECT id FROM rival_matches
      WHERE id IN (
        SELECT match_id FROM rival_participants
        WHERE player_id = ${playerId} AND status IN ('requested', 'confirmed', 'bench')
      )
      ORDER BY id
      FOR UPDATE
    `)
    await tx.execute(sql`
      UPDATE rival_participants
      SET status = 'left'
      WHERE player_id = ${playerId}
        AND status IN ('requested', 'confirmed', 'bench')
        AND match_id IN (
          SELECT id FROM rival_matches
          WHERE status = 'open' AND starts_at > NOW() AND organizer_player_id <> ${playerId}
        )
    `)
    await tx.execute(sql`DELETE FROM rival_alert_subscriptions WHERE player_id = ${playerId}`)
    // RIVAL Fase 1 (migr. 130): lo resuelve la base, con el candado de baja EXCLUSIVO que ya
    // tomamos arriba (las escrituras de `rival_md_*` toman el compartido). Lo baja de todo partido
    // con sus invitados sin reclamar (sube el banco), cancela los abiertos que creó, cierra sus
    // membresías de Fijos (el admin pasa al miembro más antiguo) y borra su apodo. Va antes del
    // UPDATE de `players`. Los ascensos de acá no mandan mail: la función no devuelve a quién subió.
    await tx.execute(sql`SELECT rival_md_release_player(${playerId}::uuid)`)
    // Suspensiones y turnos soltados (migr. 146).
    await tx.execute(sql`DELETE FROM rival_suspensions WHERE player_id = ${playerId}`)
    await tx.execute(sql`DELETE FROM rival_link_vetoes WHERE player_id = ${playerId}`)
    // "Se busca" desde el panel (migr. 150): en qué se anotó.
    await tx.execute(sql`DELETE FROM match_call_signups WHERE player_id = ${playerId}`)
    // Sus dispositivos dejan de recibir recordatorios (migr. 114).
    await tx.execute(sql`DELETE FROM player_push_subscriptions WHERE player_id = ${playerId}`)

    await tx.execute(sql`
      UPDATE players
      SET status = 'anonymized'::player_status,
          email = ${'anon-' + playerId + '@anon.local'},
          first_name = '[eliminado]',
          last_name = '[eliminado]',
          phone = NULL,
          avatar_url = NULL,
          preferred_area = NULL,
          ban_reason = NULL,
          ban_until = NULL,
          agreed_to_terms_at = NULL,
          terms_version = NULL,
          last_login_at = NULL,
          rival_accepted_at = NULL,
          rival_terms_version = NULL,
          position = NULL,
          zone = NULL,
          signup_source = NULL
      WHERE id = ${playerId}
    `)

    for (const tenantId of tenantIds) {
      await insertSystemAuditLog(tx, {
        tenantId,
        action: 'player.anonymized',
        resourceType: 'player',
        resourceId: playerId,
        metadata: { reason: 'Ley 25.326 derecho de supresión' },
      })
    }
  })

  // Post-commit: el PII ya se anuló en la base; si R2 falla, no revierte la baja.
  await deletePlayerPhotoObject(avatarUrl)

  track.auth('player.anonymized', { playerId })
}
