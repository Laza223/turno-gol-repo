import { and, eq, sql } from 'drizzle-orm'
import { players, tenantPlayerBans } from '@/shared/db/schema'
import type { DbTx } from '@/shared/db/client'
import { playerBelongsToTenant } from '@/modules/relationships/ptr.service'
import { LATE_CANCEL_SOFTBAN_REASON } from '@/modules/bookings/late-cancel'
import { BAN_REASON_LABELS, type BanReason } from '@/shared/ban-reasons'
import type { ManualBanDuration } from './ban.schema'

export type BanCheckResult =
  | { banned: false }
  | { banned: true; bannedGlobal: boolean; reason: string; until: Date | null }

/**
 * Fragmento de vigencia compartido por todo lector/escritor de
 * tenant_player_bans: NULL = ban indefinido (siempre vigente), o vigente
 * mientras banned_until no haya pasado. Único lugar donde vive este
 * predicado — banPlayerManually y liftPlayerBan lo reusan para encontrar el
 * ban activo antes de reemplazarlo/levantarlo.
 */
function banVigenteCond() {
  return sql`(${tenantPlayerBans.bannedUntil} IS NULL OR ${tenantPlayerBans.bannedUntil} > NOW())`
}

/**
 * ¿Está vigente el ban GLOBAL de un jugador? Vive en players.status='banned'
 * + players.ban_until (NULL = permanente; con fecha = temporal). Puro para
 * testear sin DB. LOG-11: antes checkPlayerBanned solo miraba `status`, así
 * que un ban global "temporal" con ban_until ya vencido seguía bloqueando
 * para siempre — nadie revierte `status` a 'active'. Ahora la vigencia se
 * evalúa dinámicamente al leer, igual que banVigenteCond() hace con los bans
 * por complejo.
 */
export function isGlobalBanActive(status: string, banUntil: Date | null, now: Date): boolean {
  return status === 'banned' && (banUntil === null || banUntil > now)
}

export async function checkPlayerBanned(
  playerId: string,
  tenantId: string,
  tx: DbTx,
): Promise<BanCheckResult> {
  const playerRows = await tx
    .select({ status: players.status, banUntil: players.banUntil })
    .from(players)
    .where(eq(players.id, playerId))
    .limit(1)

  const player = playerRows[0]
  if (player && isGlobalBanActive(player.status, player.banUntil, new Date())) {
    return {
      banned: true,
      bannedGlobal: true,
      reason: 'Jugador suspendido globalmente.',
      until: player.banUntil,
    }
  }

  const banRows = await tx
    .select({ reason: tenantPlayerBans.reason, bannedUntil: tenantPlayerBans.bannedUntil })
    .from(tenantPlayerBans)
    .where(
      and(
        eq(tenantPlayerBans.tenantId, tenantId),
        eq(tenantPlayerBans.playerId, playerId),
        banVigenteCond(),
      ),
    )
    .limit(1)

  if (banRows[0]) {
    return {
      banned: true,
      bannedGlobal: false,
      reason: banRows[0].reason,
      until: banRows[0].bannedUntil,
    }
  }

  return { banned: false }
}

/**
 * Ban vigente del complejo para un jugador cuyo teléfono termina en
 * `phoneHint8` (`players.phone_hint8`, los últimos 8 dígitos). Es el cruce de la
 * reserva por WhatsApp, que es de invitado y no trae `player_id`: mismo
 * mecanismo y misma vigencia que `checkPlayerBanned` (bans manuales y softban
 * de ausencias, ambos en `tenant_player_bans`), solo que se llega a la fila por
 * el teléfono. No mira el ban global (`players.status`): bajo RLS un jugador sin
 * relación con el complejo ni siquiera es visible desde acá.
 */
export async function findActiveBanByPhoneHint(
  tenantId: string,
  phoneHint8: string,
  tx: DbTx,
): Promise<{ playerId: string; reason: string; until: Date | null } | null> {
  const rows = await tx
    .select({
      playerId: tenantPlayerBans.playerId,
      reason: tenantPlayerBans.reason,
      bannedUntil: tenantPlayerBans.bannedUntil,
    })
    .from(tenantPlayerBans)
    .innerJoin(players, eq(players.id, tenantPlayerBans.playerId))
    .where(
      and(
        eq(tenantPlayerBans.tenantId, tenantId),
        eq(players.phoneHint8, phoneHint8),
        banVigenteCond(),
      ),
    )
    .limit(1)
  const row = rows[0]
  return row ? { playerId: row.playerId, reason: row.reason, until: row.bannedUntil } : null
}

/**
 * Motivo del ban vigente de un jugador en un tenant — usado por el checkout
 * público (`(public)/[slug]/reservar/page.tsx`) para mostrar el `reason` real
 * en el banner de error SIN que viaje por query string (R3-5): antes
 * `createBookingAndCheckout` lo mandaba en `?reason=...`, lo que permitía
 * fabricar URLs con texto arbitrario en un dominio legítimo (ingeniería
 * social) y lo filtraba a logs/analytics/referrers. Ahora la página lo relee
 * de acá server-side. Delega en `checkPlayerBanned` (misma fuente que
 * `PlayerBannedError.reason`, ya reusa `banVigenteCond` internamente y cubre
 * tanto el ban manual/softban de `tenantPlayerBans` como el ban global de
 * `players.status`) para no duplicar el predicado de vigencia.
 */
export async function getActiveBanReason(
  playerId: string,
  tenantId: string,
  tx: DbTx,
): Promise<string | null> {
  const result = await checkPlayerBanned(playerId, tenantId, tx)
  return result.banned ? result.reason : null
}

const DAY_MS = 24 * 60 * 60 * 1000
const MANUAL_BAN_DAYS: Record<Exclude<ManualBanDuration, 'indefinite'>, number> = {
  '7d': 7,
  '30d': 30,
}

/** Traduce la duración elegida en el modal a una fecha de fin (null = indefinido). Pura, sin DB. */
export function resolveManualBanUntil(duration: ManualBanDuration, now: Date): Date | null {
  if (duration === 'indefinite') return null
  return new Date(now.getTime() + MANUAL_BAN_DAYS[duration] * DAY_MS)
}

/**
 * Ban manual del complejo (docs/producto/cancelaciones-y-bans.md Flujo 5B): el staff bloquea a un jugador
 * conflictivo de mostrador, con motivo de la lista cerrada y duración elegida (a
 * diferencia del softban automático de applyNoShowStrike/extendSoftban en
 * ptr.service.ts, que dispara solo y deja `reason_code` en NULL). `reason`
 * sigue guardando el texto que leen la ficha y el checkout: acá sale siempre del
 * label del código. Si ya hay un ban vigente para este jugador en este tenant,
 * lo REEMPLAZA (nuevo reason/reasonCode/bannedUntil/bannedBy,
 * banned_at se refresca) en vez de duplicar — el trigger
 * enforce_single_active_ban (migración 005) rechaza un 2do INSERT mientras
 * el primero siga vigente. FOR UPDATE lockea la fila existente para
 * serializar clicks concurrentes del mismo mostrador.
 *
 * Devuelve false, sin escribir nada, si el jugador no es cliente del complejo
 * (H-10 de la auditoría de aislamiento del 2026-09-05): el bloqueo lo ve la
 * persona bloqueada, así que un `player_id` ajeno le escribe un antecedente a
 * alguien que nunca visitó el complejo. El guard vive acá y no en la Server
 * Action a propósito — el hallazgo H-1 de esa misma auditoría nació de un guard
 * que existía sólo en uno de los llamadores.
 */
export async function banPlayerManually(
  tenantId: string,
  playerId: string,
  staffUserId: string,
  reasonCode: BanReason,
  bannedUntil: Date | null,
  tx: DbTx,
): Promise<boolean> {
  if (!(await playerBelongsToTenant(tenantId, playerId, tx))) return false
  const reason = BAN_REASON_LABELS[reasonCode]

  const existing = await tx
    .select({ id: tenantPlayerBans.id })
    .from(tenantPlayerBans)
    .where(
      and(
        eq(tenantPlayerBans.tenantId, tenantId),
        eq(tenantPlayerBans.playerId, playerId),
        banVigenteCond(),
      ),
    )
    .limit(1)
    .for('update')

  if (existing[0]) {
    await tx
      .update(tenantPlayerBans)
      .set({ reason, reasonCode, bannedUntil, bannedBy: staffUserId, bannedAt: new Date() })
      .where(eq(tenantPlayerBans.id, existing[0].id))
    return true
  }

  await tx.insert(tenantPlayerBans).values({
    tenantId,
    playerId,
    reason,
    reasonCode,
    bannedUntil,
    bannedBy: staffUserId,
  })
  return true
}

/**
 * Levanta el ban vigente (manual o softban automático) de un jugador.
 * Modelo elegido: UPDATE banned_until = NOW() — NO se borra la fila. Esto
 * preserva el historial (quién banió, motivo, cuándo) para auditoría, y
 * reusa el MISMO predicado de vigencia que ya lee checkPlayerBanned
 * (banVigenteCond: `banned_until IS NULL OR banned_until > NOW()`): fijar
 * banned_until al instante actual saca la fila de "vigente" sin introducir
 * un estado nuevo (soft-delete flag, etc.) que checkPlayerBanned tendría
 * que aprender a leer aparte.
 * No-op (devuelve false) si no había ningún ban vigente para levantar.
 */
export async function liftPlayerBan(
  tenantId: string,
  playerId: string,
  tx: DbTx,
): Promise<boolean> {
  const result = await tx
    .update(tenantPlayerBans)
    .set({
      bannedUntil: sql`NOW()`,
      // Perdonar un bloqueo por tardías vuelve el conteo a cero: si no, la siguiente
      // tardía sería la 3ra (30 días) aunque el encargado ya lo haya levantado.
      lateCancelResetAt: sql`CASE WHEN ${tenantPlayerBans.reason} = ${LATE_CANCEL_SOFTBAN_REASON} THEN NOW() ELSE ${tenantPlayerBans.lateCancelResetAt} END`,
    })
    .where(
      and(
        eq(tenantPlayerBans.tenantId, tenantId),
        eq(tenantPlayerBans.playerId, playerId),
        banVigenteCond(),
      ),
    )
    .returning({ id: tenantPlayerBans.id })

  return result.length > 0
}
