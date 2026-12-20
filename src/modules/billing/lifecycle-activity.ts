import { getWorkerSql } from '@/shared/db/client'

/**
 * Lo que hizo cada complejo en TurnoGol, para los mails de la prueba (qué
 * versión mandar y qué números contar). Mismos criterios que la checklist del
 * panel (`getChecklistState`, src/app/(admin)/dashboard/queries.ts):
 *
 * - turno cargado a mano: `created_by_staff` no nulo, sin bloqueos;
 * - reserva online: `type = 'spontaneous'` con `created_by_staff` nulo (los
 *   fijos también nacen sin `created_by_staff`, por eso el `type`);
 * - en los dos, solo turnos que existieron de verdad (confirmado, jugado o
 *   ausente): la checklist pregunta "¿hay alguno?" y le sirve cualquier fila,
 *   pero un número que se le cuenta al dueño no puede sumar un checkout que
 *   nunca se pagó ni un turno cancelado;
 * - fijo: abonado en estado `active`;
 * - turno nuevo de la semana: cualquiera de los dos primeros creado en los
 *   últimos 7 días.
 *
 * Corre en el pool del worker (barrido cross-tenant, BYPASSRLS), una sola
 * consulta para todos los complejos del barrido.
 */
export type TenantActivity = {
  staffBookings: number
  onlineBookings: number
  fijos: number
  recentBookings: number
}

const EMPTY: TenantActivity = { staffBookings: 0, onlineBookings: 0, fijos: 0, recentBookings: 0 }

export async function loadTenantActivity(
  tenantIds: string[],
): Promise<Map<string, TenantActivity>> {
  const result = new Map<string, TenantActivity>()
  if (tenantIds.length === 0) return result
  const sql = getWorkerSql()
  const rows = await sql<
    {
      id: string
      staff_bookings: number
      online_bookings: number
      fijos: number
      recent_bookings: number
    }[]
  >`
    SELECT t.id,
      (SELECT count(*) FROM bookings b
        WHERE b.tenant_id = t.id
          AND b.created_by_staff IS NOT NULL
          AND b.type <> 'block'
          AND b.status IN ('confirmed', 'completed', 'no_show'))::int AS staff_bookings,
      (SELECT count(*) FROM bookings b
        WHERE b.tenant_id = t.id
          AND b.type = 'spontaneous'
          AND b.created_by_staff IS NULL
          AND b.status IN ('confirmed', 'completed', 'no_show'))::int AS online_bookings,
      (SELECT count(*) FROM abonados a
        WHERE a.tenant_id = t.id AND a.status = 'active')::int AS fijos,
      (SELECT count(*) FROM bookings b
        WHERE b.tenant_id = t.id
          AND b.created_at > NOW() - INTERVAL '7 days'
          AND (
            (b.created_by_staff IS NOT NULL AND b.type <> 'block')
            OR (b.type = 'spontaneous' AND b.created_by_staff IS NULL)
          )
          AND b.status IN ('confirmed', 'completed', 'no_show'))::int AS recent_bookings
    FROM unnest(${tenantIds}::uuid[]) AS t(id)
  `
  for (const r of rows) {
    result.set(r.id, {
      staffBookings: r.staff_bookings,
      onlineBookings: r.online_bookings,
      fijos: r.fijos,
      recentBookings: r.recent_bookings,
    })
  }
  return result
}

export function activityOf(map: Map<string, TenantActivity>, tenantId: string): TenantActivity {
  return map.get(tenantId) ?? EMPTY
}

/**
 * Clics en WhatsApp o teléfono de la ficha (`expired.contact_clicked`) desde una
 * fecha, por complejo. Mismo evento que cuenta Superadmin
 * (`countContactClicks`, src/modules/super-admin/tenants.service.ts), pero
 * desde que cada complejo quedó sin plan y en una sola consulta.
 */
export async function loadContactClicksSince(
  since: Map<string, Date>,
): Promise<Map<string, number>> {
  const result = new Map<string, number>()
  if (since.size === 0) return result
  const ids = [...since.keys()]
  const dates = ids.map((id) => since.get(id)!.toISOString())
  const sql = getWorkerSql()
  const rows = await sql<{ id: string; n: number }[]>`
    SELECT s.id,
      (SELECT count(*) FROM analytics_events e
        WHERE e.tenant_id = s.id
          AND e.category = 'funnel'
          AND e.event = 'expired.contact_clicked'
          AND e.occurred_at >= s.since)::int AS n
    FROM unnest(${ids}::uuid[], ${dates}::timestamptz[]) AS s(id, since)
  `
  for (const r of rows) result.set(r.id, r.n)
  return result
}
