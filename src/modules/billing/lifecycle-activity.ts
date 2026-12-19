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
 * - fijo: abonado en estado `active`.
 *
 * Corre en el pool del worker (barrido cross-tenant, BYPASSRLS), una sola
 * consulta para todos los complejos del barrido.
 */
export type TenantActivity = {
  staffBookings: number
  onlineBookings: number
  fijos: number
}

const EMPTY: TenantActivity = { staffBookings: 0, onlineBookings: 0, fijos: 0 }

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
        WHERE a.tenant_id = t.id AND a.status = 'active')::int AS fijos
    FROM unnest(${tenantIds}::uuid[]) AS t(id)
  `
  for (const r of rows) {
    result.set(r.id, {
      staffBookings: r.staff_bookings,
      onlineBookings: r.online_bookings,
      fijos: r.fijos,
    })
  }
  return result
}

export function activityOf(map: Map<string, TenantActivity>, tenantId: string): TenantActivity {
  return map.get(tenantId) ?? EMPTY
}
