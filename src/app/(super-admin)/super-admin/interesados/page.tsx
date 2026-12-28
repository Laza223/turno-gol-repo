import { FunnelIcon } from '@phosphor-icons/react/ssr'
import { PageHeader } from '@/components/admin/PageHeader'
import { requireSystemAdmin } from '@/modules/auth/system-admin.guards'
import {
  listLeadInquiries,
  type LeadInquiryFilter,
  type LeadInquiryListResult,
} from '@/modules/leads/lead-inquiry.service'
import { logger } from '@/shared/lib/logger'
import { withTimeout } from '@/shared/utils/async'
import { PulsoUnavailable } from '../_components/pulso/pulso-unavailable'
import { updateLeadStatusAction } from './actions'
import { LeadsView } from './_components/leads-view'

export const dynamic = 'force-dynamic'

const READ_TIMEOUT_MS = 12_000

const VALID_FILTERS = new Set<LeadInquiryFilter>(['all', 'abandoned', 'whatsapp', 'managed'])

function parseFilter(raw: string | string[] | undefined): LeadInquiryFilter {
  const v = Array.isArray(raw) ? raw[0] : raw
  return v && VALID_FILTERS.has(v as LeadInquiryFilter) ? (v as LeadInquiryFilter) : 'all'
}

async function readLeads(filter: LeadInquiryFilter): Promise<LeadInquiryListResult | null> {
  try {
    return await withTimeout(
      listLeadInquiries(filter),
      READ_TIMEOUT_MS,
      'El listado de interesados tardó demasiado.',
    )
  } catch (err) {
    logger.error('super-admin interesados: lectura no disponible', {
      error: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

export default async function SuperAdminLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireSystemAdmin()
  const params = await searchParams
  const filter = parseFilter(params.filtro)
  const data = await readLeads(filter)

  return (
    <div className="space-y-3 lg:space-y-6">
      <PageHeader
        title="Interesados"
        subtitle="Complejos que empezaron el modal de alta por WhatsApp, enviaron o abandonaron antes."
        icon={<FunnelIcon className="h-6 w-6 text-emerald-700 dark:text-emerald-400" aria-hidden />}
      />
      {data ? (
        <LeadsView data={data} activeFilter={filter} onUpdateStatus={updateLeadStatusAction} />
      ) : (
        <PulsoUnavailable />
      )}
    </div>
  )
}
