import { and, eq } from 'drizzle-orm'
import type { Db, DbTx } from '@/shared/db/client'
import { tenantSellers } from '@/shared/db/schema'
import type { AuditEntry } from '@/shared/db/audit'

/**
 * Quién arma y entrega un borrador. El super admin ve y toca todos; el vendedor,
 * solo los suyos (fila en `tenant_sellers` con su `seller_id`). Esa fila es la
 * atribución: la crea el alta del borrador y nadie desde la web la puede cambiar.
 */
export type SalesActor =
  | {
      kind: 'system_admin'
      systemAdminId: string
      /** Lo hizo un sistema en su nombre, no una persona en el panel. Queda en la auditoría. */
      via?: 'setter'
    }
  | {
      kind: 'seller'
      sellerId: string
      /** Su fila sintética de `staff_users`: su identidad en la auditoría. */
      staffUserId: string
    }

export function auditActor(
  actor: SalesActor,
): Pick<AuditEntry, 'actorId' | 'actorType' | 'metadata'> {
  return actor.kind === 'system_admin'
    ? {
        actorId: actor.systemAdminId,
        actorType: 'system',
        ...(actor.via && { metadata: { via: actor.via } }),
      }
    : { actorId: actor.staffUserId, actorType: 'staff', metadata: { seller_id: actor.sellerId } }
}

/**
 * ¿Puede este actor tocar este complejo? El super admin, siempre; el vendedor, solo
 * si lo armó él. Por el pool worker (`tenant_sellers` no tiene permisos para la web)
 * y con `seller_id` en el WHERE: es la única barrera entre vendedores.
 */
export async function actorOwnsTenant(
  db: Db | DbTx,
  tenantId: string,
  actor: SalesActor,
): Promise<boolean> {
  if (actor.kind === 'system_admin') return true
  const [row] = await db
    .select({ tenantId: tenantSellers.tenantId })
    .from(tenantSellers)
    .where(and(eq(tenantSellers.tenantId, tenantId), eq(tenantSellers.sellerId, actor.sellerId)))
    .limit(1)
  return Boolean(row)
}
