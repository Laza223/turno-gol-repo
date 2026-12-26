import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { captureException } from '@/lib/sentry'
import { buildMetadata } from '@/lib/seo/metadata'
import { getClubHome } from '@/modules/rival/club-match.service'
import { myMatchdayRows, playedRows, type AfterRow } from '@/modules/rival/hoy-display'
import { getHome } from '@/modules/rival/hoy.service'
import { isMatchdayEnabled, isRivalEnabled } from '@/modules/rival/rival.flags'
import { listMyMatches } from '@/modules/rival/rival.service'
import { listPlayed } from '@/modules/rival/safety.service'
import { MyMatchesView } from './MyMatchesView'

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: 'Mis partidos · RIVAL',
    description: 'Los partidos que organizás y en los que jugás.',
    path: '/rival/mis-partidos',
    noIndex: true,
  })
}

function nowDate(): Date {
  return new Date()
}

/**
 * Los partidos nuevos (Fase 1) en los que estoy. Quien se sumó por el link y no está en la lista de
 * RIVAL no tiene Hoy: sin esto leía "Todavía no tenés partidos". Si falla, la pantalla sale igual.
 */
async function matchdays(playerId: string): Promise<{
  rows: AfterRow[]
  played: AfterRow[]
  hasFijos: boolean
}> {
  const none = { rows: [], played: [], hasFijos: false }
  try {
    if (!(await isMatchdayEnabled())) return none
    const [home, club, last] = await Promise.all([
      getHome(playerId),
      getClubHome(playerId),
      listPlayed(playerId),
    ])
    const rows = myMatchdayRows(home, club)
    return { rows, played: playedRows(last, rows), hasFijos: home.fijos.length > 0 }
  } catch (err) {
    captureException(err, { tags: { module: 'rival', step: 'mis-partidos-matchdays' } })
    return none
  }
}

/** Mis partidos es una ruta propia (no `?tab=`): el guard de sesión de `(player)` la lista tal cual. */
export default async function MisPartidosPage() {
  if (!(await isRivalEnabled())) notFound()
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') {
    redirect(`/ingresar?next=${encodeURIComponent('/rival/mis-partidos')}`)
  }
  await requireAcceptedTerms(user.playerId, '/rival/mis-partidos')
  const [matches, mine] = await Promise.all([
    listMyMatches(user.playerId),
    matchdays(user.playerId),
  ])
  return (
    <MyMatchesView
      matches={matches}
      matchdays={mine.rows}
      played={mine.played}
      hasFijos={mine.hasFijos}
      now={nowDate()}
    />
  )
}
