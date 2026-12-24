import { sql, type SQL } from 'drizzle-orm'
import { captureException } from '@/lib/sentry'
import { getWorkerDb, type DbTx } from '@/shared/db/client'
import { getBoss } from '@/shared/jobs/boss'
import {
  QUEUE_RIVAL_MAIL,
  RIVAL_MAIL_SEND_OPTIONS,
  type RivalMailJobData,
} from '@/shared/jobs/definitions'
import { logger } from '@/shared/lib/logger'
import { artDateOf } from '@/shared/time/art-date'
import { signAlertUnsubToken } from '@/shared/security/rival-alert-token'
import { dispatchEmail, enqueueNotification } from '@/modules/notifications/notification.service'
import { quietHoursReleaseAt } from '@/modules/notifications/quiet-hours'
import { appLink } from '@/modules/notifications/templates/app-link'
import type { TemplateName } from '@/modules/notifications/templates'
import { artTimeOf, dayLabel } from './rival-display'

/**
 * Mails de RIVAL (fase 6): solo los 4 que importan, más los de RIVAL Fase 1: al que sube del banco, al que publicó un aviso "Se busca" (primer postulado) y al aceptado. Un rechazo, una baja del plantel o "entraste
 * al partido" NO mandan nada (decisión del dueño: poco mail).
 *
 * Flujo: la acción commitea -> `scheduleRivalMail` (post-commit, nunca lanza) encola un job de
 * pg-boss, diferido a las 08:00 ART si cae en la ventana silenciosa -> `processRivalMailJob`
 * revalida contra la base (el mundo pudo cambiar durante la espera) e inserta la fila de
 * `notifications` en una tx del pool worker -> recién DESPUÉS del commit se llama a
 * `dispatchEmail`. Ningún efecto externo (pg-boss, Resend) corre dentro de una transacción.
 *
 * Se difiere el job que inserta, no el mail: `send-email` es un barrido cada minuto que ignora
 * el job y manda toda fila `queued`, así que una fila insertada de madrugada saldría enseguida.
 */

const ART_TZ = 'America/Argentina/Buenos_Aires'

type Row = Record<string, unknown>
type Insertion = { ids: string[] }

const toRows = (r: unknown): Row[] => r as Row[]

/** "Sábado 24 · 21:00" en hora argentina. */
function whenLabel(startsAt: Date): string {
  return `${dayLabel(artDateOf(startsAt))} · ${artTimeOf(startsAt)}`
}

/** `now` como literal timestamptz, para comparar contra el reloj inyectado y no el de la base. */
const asTs = (d: Date) => sql`${d.toISOString()}::timestamptz`

async function sendJob(job: RivalMailJobData, startAfter: Date | null): Promise<void> {
  const boss = await getBoss()
  await boss.send(QUEUE_RIVAL_MAIL, job, {
    ...RIVAL_MAIL_SEND_OPTIONS,
    ...(startAfter ? { startAfter } : {}),
  })
}

/**
 * Encola el mail DESPUÉS del commit de la acción. Nunca lanza: si pg-boss no está, la acción ya
 * hecha sigue valiendo y el mail se pierde (se avisa a Sentry).
 */
export async function scheduleRivalMail(
  job: RivalMailJobData,
  now: Date = new Date(),
): Promise<void> {
  try {
    await sendJob(job, quietHoursReleaseAt(now, ART_TZ))
  } catch (err) {
    captureException(err, { tags: { module: 'rival-mail', type: job.type } })
  }
}

/**
 * Inserta una notificación una sola vez por (evento, destinatario, ref). pg-boss puede reentregar
 * el job tras un crash; el advisory lock cierra la carrera de dos entregas simultáneas.
 */
async function enqueueOnce(
  tx: DbTx,
  p: {
    tenantId: string
    recipientId: string
    templateName: TemplateName
    event: string
    ref: string
    content: Record<string, unknown>
  },
): Promise<string | null> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${p.event}:${p.recipientId}:${p.ref}`}, 0))`,
  )
  const dup = toRows(
    await tx.execute(sql`
      SELECT 1 FROM notifications
      WHERE trigger_event = ${p.event}
        AND recipient_id = ${p.recipientId}::uuid
        AND content->>'ref' = ${p.ref}
      LIMIT 1
    `),
  )
  if (dup.length > 0) return null
  return enqueueNotification(
    {
      tenantId: p.tenantId,
      recipientType: 'player',
      recipientId: p.recipientId,
      templateName: p.templateName,
      content: { ...p.content, ref: p.ref },
      triggerEvent: p.event,
    },
    tx,
  )
}

async function processJoinRequest(
  tx: DbTx,
  job: Extract<RivalMailJobData, { type: 'join_request' }>,
  now: Date,
): Promise<Insertion> {
  const [r] = toRows(
    await tx.execute(sql`
      SELECT m.tenant_id, m.starts_at, m.organizer_player_id, p.role AS requester_role, t.name AS tenant_name,
             req.first_name AS requester_first_name
      FROM rival_participants p
      JOIN rival_matches m ON m.id = p.match_id
      JOIN tenants t ON t.id = m.tenant_id
      JOIN players req ON req.id = p.player_id
      JOIN players org ON org.id = m.organizer_player_id AND org.status = 'active'
      WHERE p.id = ${job.participantId}::uuid
        AND p.match_id = ${job.matchId}::uuid
        AND p.status = 'requested'
        AND NOT ${blockedPair(sql`p.player_id`, sql`m.organizer_player_id`)}
        AND m.status = 'open'
        AND m.hidden_at IS NULL
        AND m.starts_at > ${asTs(now)}
        AND (m.seeking IS DISTINCT FROM 'players' OR m.confirmed_count + m.offline_count < m.capacity)
    `),
  )
  if (!r) return { ids: [] }
  const id = await enqueueOnce(tx, {
    tenantId: String(r.tenant_id),
    recipientId: String(r.organizer_player_id),
    templateName: 'rival_join_request',
    event: 'rival_join_request',
    ref: job.participantId,
    content: {
      requesterFirstName: String(r.requester_first_name),
      // El rol que fijó el trigger al insertar el pedido: `seeking` puede haber cambiado hasta que despierta el job.
      requesterRole: r.requester_role === 'rival_captain' ? 'captain' : 'player',
      tenantName: String(r.tenant_name),
      dateLabel: whenLabel(new Date(String(r.starts_at))),
      url: appLink(`/rival/partido/${job.matchId}`),
    },
  })
  return { ids: id ? [id] : [] }
}

async function processAccepted(
  tx: DbTx,
  job: Extract<RivalMailJobData, { type: 'accepted' }>,
  now: Date,
): Promise<Insertion> {
  const [r] = toRows(
    await tx.execute(sql`
      SELECT m.tenant_id, m.starts_at, p.player_id, t.name AS tenant_name
      FROM rival_participants p
      JOIN rival_matches m ON m.id = p.match_id
      JOIN tenants t ON t.id = m.tenant_id
      JOIN players pl ON pl.id = p.player_id AND pl.status = 'active'
      WHERE p.id = ${job.participantId}::uuid
        AND p.match_id = ${job.matchId}::uuid
        AND p.status = 'confirmed'
        AND p.origin = 'board'
        -- Con un bloqueo no hay WhatsApp que prometerle.
        AND NOT ${blockedPair(sql`p.player_id`, sql`m.organizer_player_id`)}
        AND m.status = 'open'
        AND m.hidden_at IS NULL
        AND m.starts_at > ${asTs(now)}
    `),
  )
  if (!r) return { ids: [] }
  // El link va a la pantalla del partido: el wa.me se arma del lado del servidor ahí, nunca en el mail.
  const id = await enqueueOnce(tx, {
    tenantId: String(r.tenant_id),
    recipientId: String(r.player_id),
    templateName: 'rival_accepted',
    event: 'rival_accepted',
    ref: job.participantId,
    content: {
      tenantName: String(r.tenant_name),
      dateLabel: whenLabel(new Date(String(r.starts_at))),
      url: appLink(`/rival/partido/${job.matchId}`),
    },
  })
  return { ids: id ? [id] : [] }
}

async function processCanceled(
  tx: DbTx,
  job: Extract<RivalMailJobData, { type: 'canceled' }>,
  now: Date,
): Promise<Insertion> {
  const [m] = toRows(
    await tx.execute(sql`
      SELECT m.tenant_id, m.starts_at, m.organizer_player_id, t.name AS tenant_name
      FROM rival_matches m
      JOIN tenants t ON t.id = m.tenant_id
      WHERE m.id = ${job.matchId}::uuid
        AND m.status = 'canceled'
        AND m.starts_at > ${asTs(now)}
    `),
  )
  if (!m) return { ids: [] }
  // Cancelar no toca el plantel (099): confirmados y banco siguen así. Se resuelven al despertar.
  const recipients = toRows(
    await tx.execute(sql`
      SELECT p.player_id
      FROM rival_participants p
      JOIN players pl ON pl.id = p.player_id AND pl.status = 'active'
      WHERE p.match_id = ${job.matchId}::uuid
        AND p.status IN ('confirmed', 'bench')
        AND p.player_id <> ${String(m.organizer_player_id)}::uuid
      ORDER BY p.player_id
    `),
  )
  const ids: string[] = []
  for (const rec of recipients) {
    const id = await enqueueOnce(tx, {
      tenantId: String(m.tenant_id),
      recipientId: String(rec.player_id),
      templateName: 'rival_canceled',
      event: 'rival_canceled',
      ref: job.matchId,
      content: {
        tenantName: String(m.tenant_name),
        dateLabel: whenLabel(new Date(String(m.starts_at))),
        url: appLink('/rival'),
      },
    })
    if (id) ids.push(id)
  }
  return { ids }
}

/** ¿Hay un bloqueo entre los dos? El worker lee `rival_blocks` directo (migr. 145). */
function blockedPair(a: SQL, b: SQL): SQL {
  return sql`EXISTS (
    SELECT 1 FROM rival_blocks bl
    WHERE (bl.blocker_player_id = ${a} AND bl.blocked_player_id = ${b})
       OR (bl.blocker_player_id = ${b} AND bl.blocked_player_id = ${a})
  )`
}

/** ¿Está suspendido en RIVAL? El worker lee `rival_suspensions` directo (migr. 146). */
function suspended(player: SQL): SQL {
  return sql`EXISTS (
    SELECT 1 FROM rival_suspensions su
    WHERE su.player_id = ${player} AND su.lifted_at IS NULL
      AND (su.ends_at IS NULL OR su.ends_at > now())
  )`
}

async function processAlertPublish(
  tx: DbTx,
  job: Extract<RivalMailJobData, { type: 'alert_publish' }>,
  now: Date,
): Promise<Insertion> {
  // Sigue abierto, publicado, visible y con el organizador activo, y todavía le faltan jugadores.
  // Busca-rival no genera alerta (spec §9: la alerta es para quien falta gente o arquero).
  const [m] = toRows(
    await tx.execute(sql`
      SELECT m.tenant_id, m.starts_at, m.organizer_player_id, m.seeking_position,
             t.name AS tenant_name
      FROM rival_matches m
      JOIN tenants t ON t.id = m.tenant_id
      JOIN players org ON org.id = m.organizer_player_id AND org.status = 'active'
      WHERE m.id = ${job.matchId}::uuid
        AND m.status = 'open'
        AND m.on_board
        AND m.hidden_at IS NULL
        AND m.starts_at > ${asTs(now)}
        AND m.seeking = 'players'
        AND m.confirmed_count + m.offline_count < m.capacity
        AND NOT ${suspended(sql`m.organizer_player_id`)}
    `),
  )
  if (!m) return { ids: [] }
  const tenantId = String(m.tenant_id)

  return sendAlerts(
    tx,
    {
      tenantId,
      tenantName: String(m.tenant_name),
      startsAt: new Date(String(m.starts_at)),
      publisherId: String(m.organizer_player_id),
      goalkeeper: m.seeking_position === 'goalkeeper',
      source: { matchId: job.matchId, searchId: null },
      alreadyIn: sql`EXISTS (
        SELECT 1 FROM rival_participants rp
        WHERE rp.match_id = ${job.matchId}::uuid AND rp.player_id = s.player_id
      )`,
      path: `/rival/partido/${job.matchId}`,
    },
    now,
  )
}

/** La misma alerta, por un aviso "Se busca" (migr. 146). La base dice si sigue abierto y a la vista. */
async function processAlertSearch(
  tx: DbTx,
  job: Extract<RivalMailJobData, { type: 'alert_search' }>,
  now: Date,
): Promise<Insertion> {
  const [q] = toRows(await tx.execute(sql`SELECT * FROM rival_search_alert(${job.searchId}::uuid)`))
  if (!q) return { ids: [] }
  return sendAlerts(
    tx,
    {
      tenantId: String(q.tenant_id),
      tenantName: String(q.tenant_name),
      startsAt: new Date(String(q.starts_at)),
      publisherId: String(q.published_by),
      goalkeeper: q.need_goalkeeper === true,
      source: { matchId: null, searchId: job.searchId },
      alreadyIn: sql`EXISTS (
        SELECT 1 FROM rival_matchday_entries e
        WHERE e.matchday_id = ${String(q.matchday_id)}::uuid AND e.player_id = s.player_id
      )`,
      path: `/rival/aviso/${job.searchId}`,
    },
    now,
  )
}

type AlertEvent = {
  tenantId: string
  tenantName: string
  startsAt: Date
  publisherId: string
  /** ¿Falta arquero? Para quien pidió que le avisen solo de eso. */
  goalkeeper: boolean
  source: { matchId: string; searchId: null } | { matchId: null; searchId: string }
  /** Condición SQL sobre `s.player_id`: ya está en el partido. */
  alreadyIn: SQL
  path: string
}

async function sendAlerts(tx: DbTx, ev: AlertEvent, now: Date): Promise<Insertion> {
  const { tenantId } = ev
  // Ban: el global (`players.status`) lo corta el JOIN; del complejo cuenta solo el MANUAL vigente
  // (`banned_by IS NOT NULL`), igual que `rival_is_banned` de la 099 (esa función no está
  // otorgada al rol worker, por eso se repite la condición).
  const recipients = toRows(
    await tx.execute(sql`
      SELECT s.player_id
      FROM rival_alert_subscriptions s
      JOIN players pl ON pl.id = s.player_id AND pl.status = 'active'
      WHERE s.tenant_id = ${tenantId}::uuid
        AND s.player_id <> ${ev.publisherId}::uuid
        AND (NOT s.only_goalkeeper OR ${ev.goalkeeper}::boolean)
        AND NOT ${ev.alreadyIn}
        -- Con un bloqueo en cualquier sentido no se entera (migr. 145).
        AND NOT ${blockedPair(sql`s.player_id`, sql`${ev.publisherId}::uuid`)}
        -- Suspendido no podría sumarse (migr. 146).
        AND NOT ${suspended(sql`s.player_id`)}
        AND NOT EXISTS (
          SELECT 1 FROM tenant_player_bans b
          WHERE b.tenant_id = s.tenant_id AND b.player_id = s.player_id
            AND b.banned_by IS NOT NULL
            AND (b.banned_until IS NULL OR b.banned_until > now())
        )
      ORDER BY s.player_id
    `),
  )

  const sentOn = artDateOf(now)
  const dateLabel = whenLabel(ev.startsAt)
  const ids: string[] = []
  for (const rec of recipients) {
    const playerId = String(rec.player_id)
    // La barrera contra el duplicado son las unique de `rival_alert_sends` (una por partido o aviso
    // y jugador, y una por día y jugador), no un SELECT previo: sin target el ON CONFLICT cubre
    // todas. El claim y la fila de `notifications` van en la misma tx, así que un fallo en el medio
    // revierte ambos y el reintento de pg-boss no pierde la alerta.
    const claim = toRows(
      await tx.execute(sql`
        INSERT INTO rival_alert_sends (match_id, search_id, player_id, sent_on)
        VALUES (${ev.source.matchId}::uuid, ${ev.source.searchId}::uuid, ${playerId}::uuid,
                ${sentOn}::date)
        ON CONFLICT DO NOTHING
        RETURNING id
      `),
    )
    if (claim.length === 0) continue
    const id = await enqueueNotification(
      {
        tenantId,
        recipientType: 'player',
        recipientId: playerId,
        templateName: 'rival_alert',
        triggerEvent: 'rival_alert_publish',
        content: {
          ref: ev.source.matchId ?? ev.source.searchId,
          tenantName: ev.tenantName,
          dateLabel,
          url: appLink(ev.path),
          unsubscribeUrl: appLink(`/rival/baja?t=${signAlertUnsubToken({ playerId, tenantId })}`),
        },
      },
      tx,
    )
    ids.push(id)
  }
  return { ids }
}

/**
 * RIVAL Fase 1: "Subiste del banco". Revalida al despertar: la entrada sigue viva, es titular y de
 * una cuenta activa; el partido sigue abierto, con el turno vigente (no `lost`) y todavía no
 * empezó. La hora sale de la reserva si está viva, como `rival_md_booking_state` (migr. 130).
 */
async function processMatchdayPromoted(
  tx: DbTx,
  job: Extract<RivalMailJobData, { type: 'md_promoted' }>,
  now: Date,
): Promise<Insertion> {
  const [r] = toRows(
    await tx.execute(sql`
      SELECT m.tenant_id, m.invite_code, e.player_id, t.name AS tenant_name,
             CASE WHEN b.status IN ('confirmed', 'completed') THEN b.starts_at ELSE m.starts_at END
               AS starts_at
      FROM rival_matchday_entries e
      JOIN rival_matchdays m ON m.id = e.matchday_id
      JOIN tenants t ON t.id = m.tenant_id
      JOIN players pl ON pl.id = e.player_id AND pl.status = 'active'
      LEFT JOIN bookings b ON b.id = m.booking_id
      WHERE e.id = ${job.entryId}::uuid
        AND e.matchday_id = ${job.matchdayId}::uuid
        AND e.status = 'starter'
        AND m.status = 'open'
        AND (NOT m.booking_linked OR b.status IN ('confirmed', 'completed'))
        AND CASE WHEN b.status IN ('confirmed', 'completed') THEN b.starts_at ELSE m.starts_at END
          > ${asTs(now)}
    `),
  )
  if (!r) return { ids: [] }
  const id = await enqueueOnce(tx, {
    tenantId: String(r.tenant_id),
    recipientId: String(r.player_id),
    templateName: 'rival_md_promoted',
    event: 'rival_md_promoted',
    ref: job.entryId,
    content: {
      tenantName: String(r.tenant_name),
      dateLabel: whenLabel(new Date(String(r.starts_at))),
      url: appLink(`/rival/p/${String(r.invite_code)}`),
    },
  })
  return { ids: id ? [id] : [] }
}

/**
 * "Se busca": al que publicó, con el PRIMER postulado de cada aviso (uno solo por aviso: `ref` =
 * searchId). Revalida que el aviso siga abierto y que haya alguien esperando.
 */
async function processSearchApplied(
  tx: DbTx,
  job: Extract<RivalMailJobData, { type: 'search_applied' }>,
  now: Date,
): Promise<Insertion> {
  const [r] = toRows(
    await tx.execute(sql`
      SELECT m.tenant_id, m.invite_code, q.published_by, t.name AS tenant_name, b.starts_at
      FROM rival_searches q
      JOIN rival_matchdays m ON m.id = q.matchday_id
      JOIN tenants t ON t.id = m.tenant_id
      JOIN players pl ON pl.id = q.published_by AND pl.status = 'active'
      JOIN bookings b ON b.id = m.booking_id AND b.status IN ('confirmed', 'completed')
      WHERE q.id = ${job.searchId}::uuid
        AND q.closed_at IS NULL
        AND q.hidden_at IS NULL
        AND m.status = 'open'
        AND b.starts_at > ${asTs(now)}
        AND EXISTS (SELECT 1 FROM rival_search_applications a
                    WHERE a.search_id = q.id AND a.status = 'pending'
                      AND NOT ${blockedPair(sql`a.player_id`, sql`q.published_by`)})
    `),
  )
  if (!r) return { ids: [] }
  const id = await enqueueOnce(tx, {
    tenantId: String(r.tenant_id),
    recipientId: String(r.published_by),
    templateName: 'rival_search_applied',
    event: 'rival_search_applied',
    ref: job.searchId,
    content: {
      tenantName: String(r.tenant_name),
      dateLabel: whenLabel(new Date(String(r.starts_at))),
      url: appLink(`/rival/p/${String(r.invite_code)}`),
    },
  })
  return { ids: id ? [id] : [] }
}

/** "Se busca": al aceptado, que no tiene otra forma de enterarse. El WhatsApp no viaja en el mail. */
async function processSearchAccepted(
  tx: DbTx,
  job: Extract<RivalMailJobData, { type: 'search_accepted' }>,
  now: Date,
): Promise<Insertion> {
  const [r] = toRows(
    await tx.execute(sql`
      SELECT m.tenant_id, q.id AS search_id, a.player_id, t.name AS tenant_name,
             CASE WHEN b.status IN ('confirmed', 'completed') THEN b.starts_at ELSE m.starts_at END
               AS starts_at
      FROM rival_search_applications a
      JOIN rival_searches q ON q.id = a.search_id
      JOIN rival_matchdays m ON m.id = q.matchday_id
      JOIN tenants t ON t.id = m.tenant_id
      JOIN players pl ON pl.id = a.player_id AND pl.status = 'active'
      LEFT JOIN bookings b ON b.id = m.booking_id
      WHERE a.id = ${job.applicationId}::uuid
        AND a.status = 'accepted'
        AND NOT ${blockedPair(sql`a.player_id`, sql`q.published_by`)}
        AND q.hidden_at IS NULL
        AND m.status = 'open'
        AND (a.club_id IS NOT NULL OR EXISTS (
          SELECT 1 FROM rival_matchday_entries e
          WHERE e.matchday_id = m.id AND e.player_id = a.player_id))
        AND CASE WHEN b.status IN ('confirmed', 'completed') THEN b.starts_at ELSE m.starts_at END
          > ${asTs(now)}
    `),
  )
  if (!r) return { ids: [] }
  const id = await enqueueOnce(tx, {
    tenantId: String(r.tenant_id),
    recipientId: String(r.player_id),
    templateName: 'rival_search_accepted',
    event: 'rival_search_accepted',
    ref: job.applicationId,
    content: {
      tenantName: String(r.tenant_name),
      dateLabel: whenLabel(new Date(String(r.starts_at))),
      url: appLink(`/rival/aviso/${String(r.search_id)}`),
    },
  })
  return { ids: id ? [id] : [] }
}

/**
 * Lo que hace el worker `rival-mail` al despertar. `now` se inyecta para poder probar la ventana
 * sin tocar el reloj. Lanza solo ante fallas de infraestructura (pg-boss reintenta); que el mundo
 * haya cambiado (partido cancelado, pedido retirado…) NO es un error: simplemente no manda nada.
 */
export async function processRivalMailJob(
  job: RivalMailJobData,
  now: Date = new Date(),
): Promise<void> {
  // Defensa de ventana: despertó antes de tiempo o un reintento cayó de madrugada. Se re-difiere
  // sin insertar nada.
  const release = quietHoursReleaseAt(now, ART_TZ)
  if (release) {
    await sendJob(job, release)
    return
  }

  const { ids } = await getWorkerDb().transaction(async (tx) => {
    switch (job.type) {
      case 'join_request':
        return processJoinRequest(tx, job, now)
      case 'accepted':
        return processAccepted(tx, job, now)
      case 'canceled':
        return processCanceled(tx, job, now)
      case 'alert_publish':
        return processAlertPublish(tx, job, now)
      case 'alert_search':
        return processAlertSearch(tx, job, now)
      case 'md_promoted':
        return processMatchdayPromoted(tx, job, now)
      case 'search_applied':
        return processSearchApplied(tx, job, now)
      case 'search_accepted':
        return processSearchAccepted(tx, job, now)
    }
  })

  // Después del commit. Si el dispatch falla la fila queda `queued` y la agarra el barrido de
  // `send-email`, así que no se relanza el job (reinsertaría).
  for (const id of ids) {
    try {
      await dispatchEmail(id)
    } catch (err) {
      logger.warn('rival-mail: dispatchEmail falló, queda para el barrido', {
        module: 'rival-mail',
        notificationId: id,
      })
      captureException(err, { tags: { module: 'rival-mail', type: job.type } })
    }
  }
}
