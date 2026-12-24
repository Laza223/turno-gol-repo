import { captureException } from '@/lib/sentry'
import { absoluteUrl } from '@/lib/seo/metadata'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'
import { canCreateAnyMatchday } from '@/modules/rival/rival.flags'
import { getBoardPublishPrefill } from '@/modules/rival/rival.service'
import { getMatchSearch, getSearchApplicants } from '@/modules/rival/search.service'
import type { MatchSearchData } from './MatchSearchPanel'

/**
 * Lo de "Se busca" para La cancha, solo para quien maneja el partido. `null` = no hay nada que
 * mostrar. Si no se puede leer, el partido sale igual (y va a Sentry).
 */
export async function loadMatchSearch(
  player: { playerId: string; email: string },
  match: MatchdayPublic,
  { canRun, needsRival }: { canRun: boolean; needsRival: boolean },
): Promise<MatchSearchData | null> {
  const club = match.kind === 'club'
  if (!canRun || match.status !== 'open' || match.startsAt.getTime() <= Date.now()) return null
  try {
    const search = await getMatchSearch(player.playerId, match.code)
    const freeSlots = Math.max(0, match.maxStarters - match.startersCount)
    const canPublish =
      canCreateAnyMatchday(player.email) &&
      match.bookingState === 'verified' &&
      (club ? needsRival : freeSlots > 0)
    if (!search && !canPublish) return null
    const [applicants, prefill] = await Promise.all([
      search && search.pending > 0
        ? getSearchApplicants(player.playerId, search.id)
        : Promise.resolve([]),
      canPublish ? getBoardPublishPrefill(player.playerId) : Promise.resolve({ whatsapp: null }),
    ])
    return {
      code: match.code,
      tenantName: match.tenantName,
      startsAt: match.startsAt,
      format: match.format,
      freeSlots,
      // Si rotan el arco no se busca arquero: como si ya estuvieran los dos.
      goalkeepers: match.rotatingGoal ? 2 : match.goalkeepersCount,
      club,
      canPublish,
      search,
      applicants,
      defaultPhone: prefill.whatsapp ?? '',
      avisoBase: absoluteUrl('/rival/aviso/'),
    }
  } catch (err) {
    captureException(err, { tags: { module: 'rival-search', step: 'match' } })
    return null
  }
}
