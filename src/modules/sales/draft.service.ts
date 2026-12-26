import { randomUUID } from 'node:crypto'
import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { withDisposableWorkerDb } from '@/shared/db/client'
import { courts, sellers, tenantHandoffs, tenantSellers, tenants } from '@/shared/db/schema'
import { insertAuditLog } from '@/shared/db/audit'
import {
  DEFAULT_SETTINGS,
  coordinateToColumn,
  getTenantById,
} from '@/modules/tenants/tenant.service'
import type { TenantRow } from '@/modules/tenants/tenant.types'
import { actorOwnsTenant, auditActor, type SalesActor } from './sales-actor'

/**
 * Borradores del modo venta (docs/producto/vendedores-y-referidos.md): el complejo
 * que arma TurnoGol en la visita, antes de que exista un dueño.
 *
 * Crear un borrador y sacarlo de ese estado va SIEMPRE por el pool worker: el
 * trigger `tenants_draft_guard` (migr. 128) le prohíbe las dos cosas al rol web.
 * Lo que se carga adentro (canchas, horarios, precios, perfil) usa los mismos
 * servicios del alta por toques, que escriben con el rol web y no tocan el estado.
 *
 * Un borrador nace sin teléfono ni mail del complejo (las dos columnas son NOT NULL,
 * van vacías): son del dueño y se completan al entregarlo.
 *
 * Lo que va por el rol worker usa un cliente descartable (`withDisposableWorkerDb`),
 * no el pool compartido: un cuelgue acá no le puede comer conexiones al panel de
 * los complejos.
 *
 * Lo arman el super admin o un vendedor (`SalesActor`). El del vendedor nace con
 * su fila en `tenant_sellers` en la misma transacción, y desde ahí todo lo que
 * lee o toca un borrador pasa por `actorOwnsTenant`: un vendedor no ve ni toca
 * los borradores de otro.
 */

/**
 * Reglas de los borradores de un vendedor (decisión 2026-11-30, pendiente 5).
 * `null` = el dueño todavía no lo decidió. No inventar los números.
 */
const SELLER_DRAFT_POLICY = {
  /** PENDIENTE del dueño: cuántos borradores sin entregar puede tener abiertos un vendedor. */
  maxOpenDrafts: null as number | null,
  /**
   * Decidido por el dueño el 2026-12-12: un borrador sin entregar se borra a los 30 días.
   * El barrido que lo aplica todavía no existe (diseño §4.5): hasta entonces no se borra nada.
   */
  expiryDays: 30 as number | null,
}

const WORKER_TIMEOUT_MS = 10_000

export type DraftIdentity = {
  name: string
  address: string
  city: string
  province: string
  latitude?: number | null
  longitude?: number | null
  locationIsApproximate?: boolean
}

export type DraftListItem = {
  id: string
  name: string
  city: string
  courtCount: number
  createdAt: Date
  /** Quién lo armó, si fue un vendedor. Solo lo usa la lista del super admin. */
  sellerName: string | null
}

export class DraftLimitReachedError extends Error {
  constructor() {
    super('createDraftTenant: el vendedor llegó al tope de borradores abiertos')
  }
}

/** Slug provisorio: el real se genera al entregar, con el nombre definitivo. */
function draftSlug(id: string): string {
  return `borrador-${id}`
}

/** `id`: solo lo elige quien necesita que repetir el pedido no cree dos (el setter). */
export async function createDraftTenant(
  input: DraftIdentity,
  actor: SalesActor,
  id: string = randomUUID(),
): Promise<string> {
  await withDisposableWorkerDb(WORKER_TIMEOUT_MS, (db) =>
    db.transaction(async (tx) => {
      const limit = SELLER_DRAFT_POLICY.maxOpenDrafts
      if (actor.kind === 'seller' && limit !== null) {
        const [open] = await tx
          .select({ n: count() })
          .from(tenantSellers)
          .innerJoin(tenants, eq(tenants.id, tenantSellers.tenantId))
          .where(and(eq(tenantSellers.sellerId, actor.sellerId), eq(tenants.status, 'draft')))
        if ((open?.n ?? 0) >= limit) throw new DraftLimitReachedError()
      }
      await tx.insert(tenants).values({
        id,
        slug: draftSlug(id),
        name: input.name,
        address: input.address,
        city: input.city,
        province: input.province,
        phone: '',
        email: '',
        latitude: coordinateToColumn(input.latitude ?? null),
        longitude: coordinateToColumn(input.longitude ?? null),
        locationIsApproximate:
          input.latitude == null ? false : (input.locationIsApproximate ?? false),
        status: 'draft',
        // Paso 1 (nombre y dirección) hecho: la carga sigue por Canchas.
        settings: { ...DEFAULT_SETTINGS, onboarding_step: 1 } as unknown as Record<string, unknown>,
      })
      // La atribución nace con el borrador, en la misma transacción.
      if (actor.kind === 'seller') {
        await tx.insert(tenantSellers).values({ tenantId: id, sellerId: actor.sellerId })
      }
      await insertAuditLog(tx, {
        tenantId: id,
        ...auditActor(actor),
        action: 'sales.draft.created',
        resourceType: 'tenant',
        resourceId: id,
      })
    }),
  )
  return id
}

/**
 * El complejo, solo si sigue en borrador y el actor lo puede ver. Cualquier otro
 * caso es "no existe" acá: a un vendedor, el borrador de otro le da 404.
 */
export async function getDraftTenant(id: string, actor: SalesActor): Promise<TenantRow | null> {
  // El id viene de la URL: uno que no es UUID haría fallar la consulta (500).
  if (!z.uuid().safeParse(id).success) return null
  if (actor.kind === 'seller') {
    const owns = await withDisposableWorkerDb(WORKER_TIMEOUT_MS, (db) =>
      actorOwnsTenant(db, id, actor),
    )
    if (!owns) return null
  }
  const tenant = await getTenantById(id)
  return tenant?.status === 'draft' ? tenant : null
}

/** Los borradores abiertos: todos para el super admin, los propios para un vendedor. */
export async function listDraftTenants(actor: SalesActor): Promise<DraftListItem[]> {
  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, async (db) => {
    const drafts = await db
      .select({
        id: tenants.id,
        name: tenants.name,
        city: tenants.city,
        createdAt: tenants.createdAt,
        sellerFirstName: sellers.firstName,
        sellerLastName: sellers.lastName,
      })
      .from(tenants)
      .leftJoin(tenantSellers, eq(tenantSellers.tenantId, tenants.id))
      .leftJoin(sellers, eq(sellers.id, tenantSellers.sellerId))
      .where(
        and(
          eq(tenants.status, 'draft'),
          actor.kind === 'seller' ? eq(tenantSellers.sellerId, actor.sellerId) : undefined,
        ),
      )
      .orderBy(desc(tenants.createdAt))
    if (drafts.length === 0) return []
    const counts = await db
      .select({ tenantId: courts.tenantId, n: count() })
      .from(courts)
      .where(
        inArray(
          courts.tenantId,
          drafts.map((d) => d.id),
        ),
      )
      .groupBy(courts.tenantId)
    const byTenant = new Map(counts.map((c) => [c.tenantId, c.n]))
    return drafts.map(({ sellerFirstName, sellerLastName, ...d }) => ({
      ...d,
      courtCount: byTenant.get(d.id) ?? 0,
      sellerName: sellerFirstName ? `${sellerFirstName} ${sellerLastName ?? ''}`.trim() : null,
    }))
  })
}

/**
 * "Descartar": el borrador pasa a `deleted`, como cualquier baja (la baja de un
 * complejo es un estado, no un DELETE). Solo actúa sobre un borrador: devuelve
 * `false` si ya no lo era (entregado o descartado en otra pestaña).
 */
export async function discardDraftTenant(id: string, actor: SalesActor): Promise<boolean> {
  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, (db) =>
    db.transaction(async (tx) => {
      if (!(await actorOwnsTenant(tx, id, actor))) return false
      const updated = await tx
        .update(tenants)
        .set({ status: 'deleted', updatedAt: new Date() })
        .where(and(eq(tenants.id, id), eq(tenants.status, 'draft')))
        .returning({ id: tenants.id })
      if (updated.length === 0) return false
      // Un link de entrega abierto deja de valer con el borrador.
      await tx
        .update(tenantHandoffs)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(tenantHandoffs.tenantId, id),
            isNull(tenantHandoffs.consumedAt),
            isNull(tenantHandoffs.revokedAt),
          ),
        )
      await insertAuditLog(tx, {
        tenantId: id,
        ...auditActor(actor),
        action: 'sales.draft.discarded',
        resourceType: 'tenant',
        resourceId: id,
      })
      return true
    }),
  )
}
