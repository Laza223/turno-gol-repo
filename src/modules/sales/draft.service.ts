import { randomUUID } from 'node:crypto'
import { and, count, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { withDisposableWorkerDb } from '@/shared/db/client'
import {
  analyticsEvents,
  auditLogs,
  courts,
  featureFlags,
  notifications,
  tenantHandoffs,
  tenants,
} from '@/shared/db/schema'
import { insertAuditLog } from '@/shared/db/audit'
import {
  DEFAULT_SETTINGS,
  coordinateToColumn,
  getTenantById,
} from '@/modules/tenants/tenant.service'
import type { TenantRow } from '@/modules/tenants/tenant.types'

/**
 * Borradores del modo venta (docs/decisions/2026-11-30-vendedores.md): el complejo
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
 */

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
}

type Actor = { systemAdminId: string }

/** Slug provisorio: el real se genera al entregar, con el nombre definitivo. */
function draftSlug(id: string): string {
  return `borrador-${id}`
}

export async function createDraftTenant(input: DraftIdentity, actor: Actor): Promise<string> {
  const id = randomUUID()
  await withDisposableWorkerDb(WORKER_TIMEOUT_MS, (db) =>
    db.transaction(async (tx) => {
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
      await insertAuditLog(tx, {
        tenantId: id,
        actorId: actor.systemAdminId,
        actorType: 'system',
        action: 'sales.draft.created',
        resourceType: 'tenant',
        resourceId: id,
      })
    }),
  )
  return id
}

/** El complejo, solo si sigue en borrador. Cualquier otro estado es "no existe" acá. */
export async function getDraftTenant(id: string): Promise<TenantRow | null> {
  // El id viene de la URL: uno que no es UUID haría fallar la consulta (500).
  if (!z.uuid().safeParse(id).success) return null
  const tenant = await getTenantById(id)
  return tenant?.status === 'draft' ? tenant : null
}

export async function listDraftTenants(): Promise<DraftListItem[]> {
  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, async (db) => {
    const drafts = await db
      .select({
        id: tenants.id,
        name: tenants.name,
        city: tenants.city,
        createdAt: tenants.createdAt,
      })
      .from(tenants)
      .where(eq(tenants.status, 'draft'))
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
    return drafts.map((d) => ({ ...d, courtCount: byTenant.get(d.id) ?? 0 }))
  })
}

/**
 * "Descartar": borra el borrador de verdad, con lo que se le cargó (canchas, link de
 * entrega y su rastro de auditoría). La excepción a "la baja de un complejo es un
 * estado, no un DELETE" es a propósito y vale SOLO acá: un borrador no tiene
 * reservas, cobros, jugadores, dueño ni suscripción, así que no hay nada que retener
 * (Ley 25.326) ni nada de MercadoPago que cancelar.
 *
 * Solo actúa sobre un borrador: devuelve `false` si ya no lo era (entregado o
 * descartado en otra pestaña). La fila se lockea primero: si en ese instante el dueño
 * canjea el link de entrega, uno de los dos espera al otro y no pasa los dos.
 *
 * Si el borrador tuviera algo más colgado (una tabla nueva con FK a `tenants`), el
 * DELETE falla por la FK y la transacción se deshace entera: no deja un borrador a
 * medio borrar. El rastro (`sales.draft.discarded`) queda sin `tenant_id` porque el
 * complejo ya no existe; el id va en `resource_id`.
 */
export async function discardDraftTenant(id: string, actor: Actor): Promise<boolean> {
  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, (db) =>
    db.transaction(async (tx) => {
      const [draft] = await tx
        .select({ name: tenants.name })
        .from(tenants)
        .where(and(eq(tenants.id, id), eq(tenants.status, 'draft')))
        .for('update')
      if (!draft) return false

      const [{ n: courtCount } = { n: 0 }] = await tx
        .select({ n: count() })
        .from(courts)
        .where(eq(courts.tenantId, id))

      await tx.delete(tenantHandoffs).where(eq(tenantHandoffs.tenantId, id))
      await tx.delete(courts).where(eq(courts.tenantId, id))
      await tx.delete(featureFlags).where(eq(featureFlags.tenantId, id))
      await tx.delete(analyticsEvents).where(eq(analyticsEvents.tenantId, id))
      await tx.delete(notifications).where(eq(notifications.tenantId, id))
      await tx.delete(auditLogs).where(eq(auditLogs.tenantId, id))
      await tx.delete(tenants).where(eq(tenants.id, id))

      await tx.insert(auditLogs).values({
        tenantId: null,
        actorId: actor.systemAdminId,
        actorType: 'system',
        action: 'sales.draft.discarded',
        resourceType: 'tenant',
        resourceId: id,
        metadata: { name: draft.name, court_count: courtCount },
      })
      return true
    }),
  )
}
