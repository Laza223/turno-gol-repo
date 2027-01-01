import { Suspense } from 'react'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { Skeleton } from '@/components/ui/skeleton'
import '@/components/world/portal-app.css'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { pathWithQuery, requireAcceptedTerms } from '@/modules/players/terms-gate'
import { isInAppBrowser } from '@/lib/in-app-browser'
import { absoluteUrl } from '@/lib/seo/metadata'
import { isMatchCallsEnabled } from '@/modules/match-calls/match-call.flags'
import { listGlobalMatchCallFeed } from '@/modules/match-calls/match-call.service'
import {
  buildUnifiedBoardFeed,
  collectFeedTenants,
  filterUnifiedBoardFeed,
  parseRoleFilter,
  type RivalRoleFilter,
} from '@/modules/rival/board-unified'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { listEligibleTenants } from '@/modules/rival/rival.service'
import { listOpenSearches } from '@/modules/rival/search.service'
import { listMyAlerts } from '@/modules/rival/rival-alerts.service'
import { uuid } from '@/shared/validation/primitives'
import { subscribeRivalAlertAction, unsubscribeMyRivalAlertAction } from './actions'
import { BoardView } from './BoardView'
import { sendRivalMagicLinkAction, startGoogleLoginFromRivalAction } from './p/[code]/login-actions'

export function generateMetadata(): Metadata {
  // Sin `openGraph` ni `twitter` a propósito: `opengraph-image.tsx` y `twitter-image.tsx` de esta
  // carpeta generan las vistas previas.
  return {
    title: { absolute: 'RIVAL: partidos para sumarte | TurnoGol' },
    description: 'Sumate a partidos abiertos donde falta gente, arquero o rival en TurnoGol.',
    alternates: { canonical: absoluteUrl('/rival') },
  }
}

// Sin loading.tsx en todo /rival: abriría un <Suspense> y el notFound() de abajo quedaría en
// 200 (soft-404). Los `notFound()` corren ANTES del `<Suspense>` interno.

function RivalBoardSkeleton() {
  return (
    <div
      className="portal-ambient min-h-[88vh]"
      role="status"
      aria-label="Cargando…"
      aria-busy="true"
    >
      <div className="pa-col space-y-3.5">
        <Skeleton aria-hidden variant="glass" className="h-24 w-full" />
        <Skeleton aria-hidden variant="glass" className="h-11 w-full rounded-full" />
        <Skeleton aria-hidden variant="glass" className="h-36 w-full rounded-[28px]" />
        <Skeleton aria-hidden variant="glass" className="h-36 w-full rounded-[28px]" />
        <Skeleton aria-hidden variant="glass" className="h-36 w-full rounded-[28px]" />
      </div>
    </div>
  )
}

async function RivalBoardContent({
  selectedTenantId,
  selectedRole,
  playerId,
}: {
  selectedTenantId: string | null
  selectedRole: RivalRoleFilter
  playerId: string | null
}) {
  const [eligible, searches, matchCallsOn, mine, requestHeaders] = await Promise.all([
    listEligibleTenants(),
    listOpenSearches({ playerId, limit: 100 }),
    isMatchCallsEnabled().catch(() => false),
    playerId ? listMyAlerts(playerId) : Promise.resolve([]),
    headers(),
  ])

  const calls = matchCallsOn
    ? await listGlobalMatchCallFeed({
        tenantIds: eligible.map((t) => t.id),
        playerId,
        limit: 100,
      })
    : []

  const allItems = buildUnifiedBoardFeed(searches, calls)
  const tenants = collectFeedTenants(allItems)
  const filtered = filterUnifiedBoardFeed(allItems, {
    role: selectedRole,
    tenantId: selectedTenantId,
  })
  const now = new Date()

  return (
    <BoardView
      items={filtered}
      tenants={tenants}
      selectedTenantId={selectedTenantId}
      selectedRole={selectedRole}
      now={now}
      alert={{
        alertTenants: eligible.map((t) => ({ id: t.id, name: t.name })),
        signedIn: playerId !== null,
        subscribed: mine.map((a) => ({ tenantId: a.tenantId, onlyGoalkeeper: a.onlyGoalkeeper })),
        subscribeAction: subscribeRivalAlertAction,
        unsubscribeAction: unsubscribeMyRivalAlertAction,
      }}
      entry={{
        sendMagicLink: sendRivalMagicLinkAction,
        startGoogle: startGoogleLoginFromRivalAction,
        inAppBrowser: isInAppBrowser(requestHeaders.get('user-agent')),
      }}
    />
  )
}

/**
 * `/rival`: tablón único "Se busca" en vidrio Nocturna (IA-RIVAL.md Fase 3).
 * Unifica avisos publicados por jugadores (`rival_searches`) y avisos publicados por complejos
 * (`match_calls`), con filtros por rol y complejo y `Avisame por mail` inline.
 */
export default async function RivalPage(props: {
  searchParams: Promise<{ complejo?: string; rol?: string }>
}) {
  if (!(await isRivalEnabled())) notFound()
  const { complejo, rol } = await props.searchParams
  const tenantFilter = uuid.safeParse(complejo)
  const selectedTenantId = tenantFilter.success ? tenantFilter.data : null
  const selectedRole = parseRoleFilter(rol)

  const user = await extractAuthUser()
  const playerId = user?.type === 'player' ? user.playerId : null
  if (playerId) await requireAcceptedTerms(playerId, pathWithQuery('/rival', { complejo, rol }))

  return (
    <Suspense fallback={<RivalBoardSkeleton />}>
      <RivalBoardContent
        selectedTenantId={selectedTenantId}
        selectedRole={selectedRole}
        playerId={playerId}
      />
    </Suspense>
  )
}
