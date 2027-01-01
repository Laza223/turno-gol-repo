import { createHash } from 'node:crypto'
import { and, desc, eq, gte, isNotNull, isNull, ne, sql } from 'drizzle-orm'
import { withDisposableWorkerDb } from '@/shared/db/client'
import { leadInquiries } from '@/shared/db/schema'
import type {
  LeadAdminStatus,
  LeadCapturePayload,
  LeadCourtBucket,
  LeadCurrentSystem,
  LeadEntrySource,
} from './lead.schema'

const WORKER_TIMEOUT_MS = 10_000

export type LeadInquiryFilter = 'all' | 'abandoned' | 'whatsapp' | 'managed'

export type LeadInquiryRow = {
  id: string
  courts: LeadCourtBucket | null
  currentSystem: LeadCurrentSystem | null
  complexName: string | null
  origin: 'ig' | null
  entrySource: LeadEntrySource | null
  referralCode: string | null
  demoInteracted: boolean
  whatsappClickedAt: Date | null
  adminStatus: LeadAdminStatus
  createdAt: Date
  updatedAt: Date
}

type LeadInquirySummary = {
  /** Total de interesados en los últimos 30 días. */
  total30d: number
  /** Empezaron el modal y no tocaron WhatsApp en los últimos 30 días. */
  abandoned30d: number
  /** Tocaron "Seguir por WhatsApp" en los últimos 30 días. */
  whatsappClicked30d: number
  /** Llegaron desde Instagram (`?o=ig`) en los últimos 30 días. */
  fromInstagram30d: number
  /** Interactuaron con la demo de 10 segundos antes de abrir el modal. */
  demoInteracted30d: number
}

export type LeadInquiryListResult = {
  summary: LeadInquirySummary
  items: LeadInquiryRow[]
}

function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/**
 * Registra o actualiza un interesado que empezó el modal de pre-alta por WhatsApp.
 *
 * Corre en un cliente worker descartable (`withDisposableWorkerDb`): `lead_inquiries` es deny-all
 * para `turnogol_app` y un tráfico viral en la landing no puede agotar el pool del panel.
 */
export async function upsertLeadInquiry(input: LeadCapturePayload): Promise<void> {
  const tokenHash = hashSessionToken(input.sessionToken)
  const now = new Date()
  const whatsappClickedAt = input.whatsappClicked ? now : null

  await withDisposableWorkerDb(WORKER_TIMEOUT_MS, async (db) => {
    await db
      .insert(leadInquiries)
      .values({
        sessionTokenHash: tokenHash,
        courts: input.courts ?? null,
        currentSystem: input.currentSystem ?? null,
        complexName: input.complexName ?? null,
        origin: input.origin ?? null,
        entrySource: input.entrySource ?? null,
        referralCode: input.referralCode ?? null,
        demoInteracted: Boolean(input.demoInteracted),
        whatsappClickedAt,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: leadInquiries.sessionTokenHash,
        set: {
          courts: sql`COALESCE(excluded.courts, ${leadInquiries.courts})`,
          currentSystem: sql`COALESCE(excluded.current_system, ${leadInquiries.currentSystem})`,
          complexName: sql`COALESCE(excluded.complex_name, ${leadInquiries.complexName})`,
          origin: sql`COALESCE(${leadInquiries.origin}, excluded.origin)`,
          entrySource: sql`COALESCE(${leadInquiries.entrySource}, excluded.entry_source)`,
          referralCode: sql`COALESCE(${leadInquiries.referralCode}, excluded.referral_code)`,
          demoInteracted: sql`${leadInquiries.demoInteracted} OR excluded.demo_interacted`,
          whatsappClickedAt: sql`COALESCE(${leadInquiries.whatsappClickedAt}, excluded.whatsapp_clicked_at)`,
          updatedAt: now,
        },
        // Ventana de 7 días para el mismo token de navegador: evita resucitar filas viejas.
        setWhere: sql`${leadInquiries.createdAt} > NOW() - INTERVAL '7 days'`,
      })
  })
}

/** Lectura para SuperAdmin: KPIs de 30 días + listado filtrado por estado del embudo. */
export async function listLeadInquiries(
  filter: LeadInquiryFilter = 'all',
  limit = 100,
): Promise<LeadInquiryListResult> {
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, async (db) => {
    const [summaryRow] = await db
      .select({
        total30d: sql<number>`count(*)::int`,
        abandoned30d: sql<number>`count(*) FILTER (WHERE ${leadInquiries.whatsappClickedAt} IS NULL)::int`,
        whatsappClicked30d: sql<number>`count(*) FILTER (WHERE ${leadInquiries.whatsappClickedAt} IS NOT NULL)::int`,
        fromInstagram30d: sql<number>`count(*) FILTER (WHERE ${leadInquiries.origin} = 'ig')::int`,
        demoInteracted30d: sql<number>`count(*) FILTER (WHERE ${leadInquiries.demoInteracted})::int`,
      })
      .from(leadInquiries)
      .where(gte(leadInquiries.createdAt, since30d))

    const whereClause =
      filter === 'abandoned'
        ? and(isNull(leadInquiries.whatsappClickedAt), eq(leadInquiries.adminStatus, 'new'))
        : filter === 'whatsapp'
          ? isNotNull(leadInquiries.whatsappClickedAt)
          : filter === 'managed'
            ? ne(leadInquiries.adminStatus, 'new')
            : undefined

    const rows = await db
      .select({
        id: leadInquiries.id,
        courts: leadInquiries.courts,
        currentSystem: leadInquiries.currentSystem,
        complexName: leadInquiries.complexName,
        origin: leadInquiries.origin,
        entrySource: leadInquiries.entrySource,
        referralCode: leadInquiries.referralCode,
        demoInteracted: leadInquiries.demoInteracted,
        whatsappClickedAt: leadInquiries.whatsappClickedAt,
        adminStatus: leadInquiries.adminStatus,
        createdAt: leadInquiries.createdAt,
        updatedAt: leadInquiries.updatedAt,
      })
      .from(leadInquiries)
      .where(whereClause)
      .orderBy(desc(leadInquiries.updatedAt))
      .limit(limit)

    return {
      summary: {
        total30d: summaryRow?.total30d ?? 0,
        abandoned30d: summaryRow?.abandoned30d ?? 0,
        whatsappClicked30d: summaryRow?.whatsappClicked30d ?? 0,
        fromInstagram30d: summaryRow?.fromInstagram30d ?? 0,
        demoInteracted30d: summaryRow?.demoInteracted30d ?? 0,
      },
      items: rows as LeadInquiryRow[],
    }
  })
}

/** Actualiza el estado interno del interesado desde SuperAdmin. */
export async function updateLeadInquiryStatus(
  id: string,
  adminStatus: LeadAdminStatus,
): Promise<boolean> {
  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, async (db) => {
    const updated = await db
      .update(leadInquiries)
      .set({ adminStatus, updatedAt: new Date() })
      .where(eq(leadInquiries.id, id))
      .returning({ id: leadInquiries.id })
    return updated.length > 0
  })
}
