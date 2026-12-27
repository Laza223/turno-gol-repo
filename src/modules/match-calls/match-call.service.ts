import { sql } from 'drizzle-orm'
import { absoluteUrl } from '@/lib/seo/metadata'
import { captureException } from '@/lib/sentry'
import { buildWhatsappUrl, toWhatsappDigits } from '@/lib/whatsapp'
import { insertAuditLog } from '@/shared/db/audit'
import { getDb, withPlayerContext, withTenantContext, type DbTx } from '@/shared/db/client'
import { signMatchCallToken } from '@/shared/security/match-call-token'
import { isUuid } from '@/shared/validation/primitives'
import { requesterMessage } from './match-call-display'
import { mapMatchCallDbError, MatchCallError } from './match-call.errors'
import type { PublishMatchCallInput } from './match-call.schema'
import type {
  GlobalMatchCallFeedItem,
  MatchCallDetail,
  MatchCallFeedItem,
  MatchCallKind,
  PublicMatchCall,
  RequesterMatchCall,
} from './match-call.types'

/**
 * "Se busca" desde el panel (migr. 150): el complejo publica que a un turno ya reservado le falta
 * rival, arquero o jugadores. Tres puertas:
 *  - el staff, bajo su contexto de complejo (recibe `tx`);
 *  - quien mira o se anota, por las funciones `match_call_*` (deciden ellas qué se ve);
 *  - quien lo pidió, con su link firmado (`match-call-token.ts`), sin cuenta.
 *
 * El número de quien lo pidió sale de acá solo hacia el complejo (que lo cargó) y hacia quien se
 * anotó (`getMatchCallContactUrl`). Nunca loguearlo ni auditarlo.
 */

type Row = Record<string, unknown>
type Executor = Pick<DbTx, 'execute'>

async function rowsOf(tx: Executor, query: ReturnType<typeof sql>): Promise<Row[]> {
  return (await tx.execute(query)) as unknown as Row[]
}

const toDate = (v: unknown): Date => new Date(String(v))
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v))
const needOf = (r: Row) => ({
  kind: String(r.kind) as MatchCallKind,
  playersWanted: r.players_wanted == null ? null : Number(r.players_wanted),
})

export const matchCallPath = (slug: string, callId: string): string => `/${slug}/se-busca/${callId}`

const requesterPath = (slug: string, callId: string): string =>
  `${matchCallPath(slug, callId)}/mio/${signMatchCallToken(callId)}`

const firstWord = (name: string | null): string | null => name?.trim().split(/\s+/)[0] || null

// ─── Panel ──────────────────────────────────────────────────────────────────

/** El aviso abierto de un turno, o con qué precargar uno nuevo. `null` = el turno no existe. */
export async function getMatchCallDetail(
  tenant: { id: string; slug: string },
  bookingId: string,
  tx: DbTx,
  now: Date = new Date(),
): Promise<MatchCallDetail | null> {
  const [b] = await rowsOf(
    tx,
    sql`
      SELECT COALESCE(NULLIF(btrim(b.guest_phone), ''), p.phone) AS phone,
             COALESCE(NULLIF(btrim(b.guest_name), ''), p.first_name) AS name,
             c.id AS call_id, c.kind, c.players_wanted, c.starts_at, k.whatsapp_digits,
             (SELECT count(*) FROM match_call_signups s
                WHERE s.call_id = c.id AND s.tenant_id = b.tenant_id AND s.left_at IS NULL) AS signups
      FROM bookings b
      LEFT JOIN players p ON p.id = b.player_id
      LEFT JOIN match_calls c
        ON c.booking_id = b.id AND c.tenant_id = b.tenant_id AND c.closed_at IS NULL
           AND match_call_is_open(c.id)
      LEFT JOIN match_call_contacts k ON k.call_id = c.id AND k.tenant_id = b.tenant_id
      WHERE b.id = ${bookingId} AND b.tenant_id = ${tenant.id}
    `,
  )
  if (!b) return null
  const requesterName = firstWord(strOrNull(b.name))
  if (b.call_id == null) {
    return { call: null, suggestedPhone: strOrNull(b.phone), requesterName }
  }
  const id = String(b.call_id)
  const need = needOf(b)
  const digits = strOrNull(b.whatsapp_digits)
  return {
    suggestedPhone: null,
    requesterName,
    call: {
      id,
      ...need,
      signups: Number(b.signups),
      url: absoluteUrl(matchCallPath(tenant.slug, id)),
      requesterWhatsappUrl: digits
        ? // El `+` va explícito: ya son dígitos internacionales y pueden no ser argentinos.
          buildWhatsappUrl(
            `+${digits}`,
            requesterMessage(
              { ...need, startsAt: toDate(b.starts_at) },
              requesterName,
              absoluteUrl(requesterPath(tenant.slug, id)),
              now,
            ),
          )
        : null,
    },
  }
}

/**
 * Publica el aviso de un turno. Si ya había uno abierto queda ese (doble toque, o lo publicó otro
 * puesto); uno que dejó de valer porque el turno se movió se cierra y se reemplaza.
 */
export async function publishMatchCall(
  tenantId: string,
  staffUserId: string,
  input: PublishMatchCallInput,
  tx: DbTx,
): Promise<{ id: string; created: boolean }> {
  const digits = input.phone ? toWhatsappDigits(input.phone) : null
  if (input.phone && (!digits || digits.length > 15)) throw new MatchCallError('match_call_phone')

  // El candado va sobre el aviso, nunca sobre `bookings`: dos puestos a la vez se resuelven con el
  // índice único parcial.
  const [stale] = await rowsOf(
    tx,
    sql`
      SELECT id, match_call_is_open(id) AS is_open FROM match_calls
      WHERE tenant_id = ${tenantId} AND booking_id = ${input.bookingId} AND closed_at IS NULL
    `,
  )
  if (stale?.is_open) return { id: String(stale.id), created: false }
  if (stale) await closeRow(tenantId, String(stale.id), 'replaced', tx)

  const [created] = await rowsOf(
    tx,
    sql`
      INSERT INTO match_calls (tenant_id, booking_id, starts_at, kind, players_wanted, created_by_staff)
      SELECT b.tenant_id, b.id, b.starts_at, ${input.kind}, ${input.playersWanted}, ${staffUserId}
      FROM bookings b
      WHERE b.id = ${input.bookingId} AND b.tenant_id = ${tenantId}
        AND b.status = 'confirmed' AND b.type IN ('spontaneous', 'fixed') AND b.starts_at > now()
      ON CONFLICT (booking_id) WHERE closed_at IS NULL DO NOTHING
      RETURNING id
    `,
  )
  if (!created) {
    const [other] = await rowsOf(
      tx,
      sql`
        SELECT id FROM match_calls
        WHERE tenant_id = ${tenantId} AND booking_id = ${input.bookingId} AND closed_at IS NULL
      `,
    )
    if (other) return { id: String(other.id), created: false }
    throw new MatchCallError('match_call_booking')
  }

  const id = String(created.id)
  if (digits) {
    await tx.execute(sql`
      INSERT INTO match_call_contacts (call_id, tenant_id, whatsapp_digits)
      VALUES (${id}, ${tenantId}, ${digits})
    `)
  }
  // Quién publicó y si cargó un número (sin el número): es el rastro del "te dio el OK".
  await insertAuditLog(tx, {
    tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'match_call.published',
    resourceType: 'booking',
    resourceId: input.bookingId,
    metadata: { kind: input.kind, withRequesterNumber: digits !== null },
  })
  return { id, created: true }
}

/** Cierra y borra el número en la misma transacción. `false` si ya estaba cerrado. */
async function closeRow(
  tenantId: string,
  callId: string,
  reason: 'found' | 'replaced',
  tx: DbTx,
): Promise<boolean> {
  const closed = await rowsOf(
    tx,
    sql`
      UPDATE match_calls SET closed_at = now(), closed_reason = ${reason}
      WHERE id = ${callId} AND tenant_id = ${tenantId} AND closed_at IS NULL
      RETURNING id
    `,
  )
  await deleteContact(tenantId, callId, tx)
  return closed.length > 0
}

async function deleteContact(tenantId: string, callId: string, tx: DbTx): Promise<void> {
  await tx.execute(sql`
    DELETE FROM match_call_contacts WHERE call_id = ${callId} AND tenant_id = ${tenantId}
  `)
}

/** "Ya conseguí". `false` si ya estaba cerrado (otro puesto, o quien lo pidió). */
export function closeMatchCall(tenantId: string, callId: string, tx: DbTx): Promise<boolean> {
  return closeRow(tenantId, callId, 'found', tx)
}

// ─── Quien mira o se anota ──────────────────────────────────────────────────

/** Sin sesión corre sin contexto: las funciones públicas no devuelven personas ni números. */
function asViewer<T>(playerId: string | null, fn: (tx: Executor) => Promise<T>): Promise<T> {
  return playerId ? withPlayerContext(playerId, fn) : fn(getDb())
}

async function asPlayer<T>(playerId: string, fn: (tx: Executor) => Promise<T>): Promise<T> {
  try {
    return await withPlayerContext(playerId, fn)
  } catch (err) {
    throw mapMatchCallDbError(err) ?? err
  }
}

/** El aviso de la página del link, o `null` si no existe. */
export async function getPublicMatchCall(
  callId: string,
  playerId: string | null = null,
): Promise<PublicMatchCall | null> {
  if (!isUuid(callId)) return null
  const [r] = await asViewer(playerId, (tx) =>
    rowsOf(tx, sql`SELECT * FROM match_call_public(${callId}::uuid)`),
  )
  if (!r) return null
  return {
    id: String(r.id),
    ...needOf(r),
    tenantId: String(r.tenant_id),
    tenantSlug: String(r.tenant_slug),
    tenantName: String(r.tenant_name),
    tenantAddress: String(r.tenant_address),
    tenantCity: String(r.tenant_city),
    courtName: String(r.court_name),
    format: Number(r.format),
    startsAt: toDate(r.starts_at),
    isOpen: r.is_open === true,
    isFull: r.is_full === true,
    viewer: r.viewer === 'joined' || r.viewer === 'own' || r.viewer === 'left' ? r.viewer : null,
  }
}

/** Los avisos abiertos de un complejo, para su página. */
export async function listMatchCallFeed(
  tenantId: string,
  limit: number,
): Promise<MatchCallFeedItem[]> {
  const rows = await rowsOf(
    getDb(),
    sql`SELECT * FROM match_call_feed(${tenantId}::uuid, ${limit}::int)`,
  )
  return rows.map((r) => ({
    id: String(r.id),
    ...needOf(r),
    startsAt: toDate(r.starts_at),
    format: Number(r.format),
  }))
}

/**
 * Feed global de avisos publicados por complejos activos para el tablón único `/rival`
 * (IA-RIVAL.md §3.3). Usa `match_call_feed` dentro del contexto del jugador cuando hay sesión,
 * respetando `rival_blocked_pair`, ocultando turnos propios y deduplicando contra `rival_matchdays`.
 */
export async function listGlobalMatchCallFeed({
  tenantIds,
  playerId = null,
  limit = 60,
}: {
  tenantIds: readonly string[]
  playerId?: string | null
  limit?: number
}): Promise<GlobalMatchCallFeedItem[]> {
  const ids = [...new Set(tenantIds.filter((id) => isUuid(id)))]
  if (ids.length === 0) return []
  const list = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )
  try {
    const rows = await asViewer(playerId, (tx) =>
      rowsOf(
        tx,
        sql`SELECT t.id::text AS tenant_id, t.name AS tenant_name, t.slug AS tenant_slug,
                   f.id, f.starts_at, f.format, f.kind, f.players_wanted
            FROM tenants t
            CROSS JOIN LATERAL match_call_feed(t.id, 15) f
            WHERE t.id = ANY(ARRAY[${list}]::uuid[])
            ORDER BY f.starts_at ASC, f.id ASC
            LIMIT ${limit}::int`,
      ),
    )
    return rows.map((r) => ({
      id: String(r.id),
      tenantId: String(r.tenant_id),
      tenantName: String(r.tenant_name),
      tenantSlug: String(r.tenant_slug),
      ...needOf(r),
      startsAt: toDate(r.starts_at),
      format: Number(r.format),
    }))
  } catch (err) {
    captureException(err, { tags: { module: 'match-calls', step: 'global-feed' } })
    return []
  }
}

export async function joinMatchCall(playerId: string, callId: string): Promise<void> {
  await asPlayer(playerId, (tx) => tx.execute(sql`SELECT match_call_join(${callId}::uuid)`))
}

export async function leaveMatchCall(playerId: string, callId: string): Promise<void> {
  await asPlayer(playerId, (tx) => tx.execute(sql`SELECT match_call_leave(${callId}::uuid)`))
}

/** wa.me a quien busca (o al complejo), solo para quien está anotado con el aviso abierto. */
export async function getMatchCallContact(
  playerId: string,
  callId: string,
  message: string,
): Promise<{ whatsappUrl: string | null; toTenant: boolean } | null> {
  const [r] = await asPlayer(playerId, (tx) =>
    rowsOf(tx, sql`SELECT * FROM match_call_contact(${callId}::uuid)`),
  )
  if (!r) return null
  const requester = strOrNull(r.requester_digits)
  return {
    whatsappUrl: buildWhatsappUrl(
      requester
        ? `+${requester}`
        : strOrNull(r.tenant_whatsapp)?.trim() || strOrNull(r.tenant_phone),
      message,
    ),
    toTenant: requester === null,
  }
}

// ─── Quien lo pidió ─────────────────────────────────────────────────────────
// Quien llama ya comprobó el token del link: sin eso, nada de acá.

/**
 * Lo que ve quien lo pidió, o `null` si el aviso no existe. No pasa por `match_call_public`: tiene
 * que poder sacar su número aunque el complejo ya no esté a la vista.
 */
export async function getRequesterCall(
  tenantId: string,
  callId: string,
): Promise<RequesterMatchCall | null> {
  const [r] = await withTenantContext(tenantId, (tx) =>
    rowsOf(
      tx,
      sql`
        SELECT c.kind, c.players_wanted, c.starts_at, c.closed_reason,
               match_call_is_open(c.id) AS is_open,
               right(k.whatsapp_digits, 4) AS ending,
               (SELECT count(*) FROM match_call_signups s
                  WHERE s.call_id = c.id AND s.tenant_id = c.tenant_id AND s.left_at IS NULL) AS signups
        FROM match_calls c
        LEFT JOIN match_call_contacts k ON k.call_id = c.id AND k.tenant_id = c.tenant_id
        WHERE c.id = ${callId} AND c.tenant_id = ${tenantId}
      `,
    ),
  )
  if (!r) return null
  return {
    ...needOf(r),
    startsAt: toDate(r.starts_at),
    isOpen: r.is_open === true,
    found: r.closed_reason === 'found',
    signups: Number(r.signups),
    numberEnding: strOrNull(r.ending),
  }
}

export function closeMatchCallAsRequester(tenantId: string, callId: string): Promise<boolean> {
  return withTenantContext(tenantId, (tx) => closeRow(tenantId, callId, 'found', tx))
}

/** El aviso sigue; los que se anoten pasan a escribirle al complejo. */
export async function removeRequesterNumber(tenantId: string, callId: string): Promise<void> {
  await withTenantContext(tenantId, (tx) => deleteContact(tenantId, callId, tx))
}
