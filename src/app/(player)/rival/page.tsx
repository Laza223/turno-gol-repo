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
import { isMatchdayPublic, isRivalEnabled } from '@/modules/rival/rival.flags'
import { listBoard, listBoardTenants, listEligibleTenants } from '@/modules/rival/rival.service'
import { listOpenSearches } from '@/modules/rival/search.service'
import { listMyAlerts } from '@/modules/rival/rival-alerts.service'
import { uuid } from '@/shared/validation/primitives'
import { subscribeRivalAlertAction, unsubscribeMyRivalAlertAction } from './actions'
import { BoardView } from './BoardView'
import { encodeBoardCursor, parseBoardCursor } from './board-cursor'
import { sendRivalMagicLinkAction, startGoogleLoginFromRivalAction } from './p/[code]/login-actions'

export function generateMetadata(): Metadata {
  // Sin `openGraph` ni `twitter` a propósito (no `buildMetadata`): la imagen de vista previa la
  // ponen `opengraph-image.tsx` y `twitter-image.tsx` de esta carpeta (URL con hash, no se puede
  // escribir a mano) y cualquier `openGraph` propio de la página las pisa. Igual que `p/[code]`.
  return {
    title: { absolute: 'RIVAL: partidos para sumarte | TurnoGol' },
    description: 'Armá tu partido o sumate a uno en los complejos de TurnoGol.',
    alternates: { canonical: absoluteUrl('/rival') },
  }
}

// Sin loading.tsx en todo /rival: abriría un <Suspense> y el notFound() de abajo quedaría en
// 200 (soft-404). Ver "loading.tsx" en .claude/skills/convenciones-stack.

const PAGE_SIZE = 20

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
  despues,
  playerId,
}: {
  selectedTenantId: string | null
  despues: string | undefined
  playerId: string | null
}) {
  // Un cursor inválido se ignora: es la primera página.
  const cursor = parseBoardCursor(despues)
  const [boardTenants, searches, board, eligible, mine, requestHeaders] = await Promise.all([
    listBoardTenants(),
    // Los avisos nuevos van todos en la primera página: el cursor es de los partidos de v1.
    cursor || !isMatchdayPublic() ? [] : listOpenSearches({ playerId, limit: 100 }),
    listBoard({
      tenantId: selectedTenantId,
      after: cursor,
      limit: PAGE_SIZE,
      viewerId: playerId,
    }),
    listEligibleTenants(),
    playerId ? listMyAlerts(playerId) : Promise.resolve([]),
    headers(),
  ])

  // El selector suma los complejos que solo tienen avisos nuevos.
  const byId = new Map(boardTenants.map((t) => [t.id, t.name]))
  for (const s of searches) byId.set(s.tenantId, s.tenantName)
  const tenants = [...byId]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))

  const next = new URLSearchParams()
  if (selectedTenantId) next.set('complejo', selectedTenantId)
  if (board.nextCursor) next.set('despues', encodeBoardCursor(board.nextCursor))

  // El tablón se arma entero en el servidor (BoardView es Server Component): la hora es la del pedido.
  const now = new Date()

  return (
    <BoardView
      items={board.items}
      searches={searches.filter((s) => !selectedTenantId || s.tenantId === selectedTenantId)}
      tenants={tenants}
      selectedTenantId={selectedTenantId}
      nextHref={board.nextCursor ? `/rival?${next.toString()}` : null}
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

/** El tablón de RIVAL: la portada. Se indexa; sin el flag, 404 antes del `<Suspense>`. */
export default async function RivalPage(props: {
  searchParams: Promise<{ complejo?: string; despues?: string }>
}) {
  if (!(await isRivalEnabled())) notFound()
  const { complejo, despues } = await props.searchParams
  const tenantFilter = uuid.safeParse(complejo)
  const selectedTenantId = tenantFilter.success ? tenantFilter.data : null

  const user = await extractAuthUser()
  const playerId = user?.type === 'player' ? user.playerId : null
  if (playerId) await requireAcceptedTerms(playerId, pathWithQuery('/rival', { complejo, despues }))

  return (
    <Suspense fallback={<RivalBoardSkeleton />}>
      <RivalBoardContent
        selectedTenantId={selectedTenantId}
        despues={despues}
        playerId={playerId}
      />
    </Suspense>
  )
}
