import { eq } from 'drizzle-orm'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { buildMetadata } from '@/lib/seo/metadata'
import { captureException } from '@/lib/sentry'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { signOutAction } from '@/modules/auth/sign-out.action'
import { listVisibleFavorites } from '@/modules/favorites/favorite.service'
import {
  computeStreakWeeks,
  getPlayerActivity,
  isoMondayOf,
  listRecentCompletedBookingIds,
  mergePlayerActivity,
} from '@/modules/players/activity.service'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { getMyCard, syncCardAwards } from '@/modules/rival/card.service'
import { getBookingMatchesMap } from '@/modules/rival/matchday.service'
import { listMyAlerts } from '@/modules/rival/rival-alerts.service'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { listBlocked } from '@/modules/rival/safety.service'
import { artTodayStr } from '@/shared/dates/art'
import { withPlayerContext } from '@/shared/db/client'
import { players } from '@/shared/db/schema'
import { isR2Configured } from '@/shared/storage/r2-config'
import { updateProfileAction } from '../configuracion/actions'
import type { FavoriteRow } from '../configuracion/FavoritesList'
import { unsubscribeMyRivalAlertAction } from '../rival/actions'
import { removeRivalPhotoAction, uploadRivalPhotoAction } from '../rival/photo-actions'
import { unblockPersonAction } from '../rival/safety-actions'
import { UnifiedPerfilView } from './UnifiedPerfilView'

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: 'Mi perfil',
    description: 'Tu perfil TurnoGol: tus datos, tu Carta, complejos guardados y privacidad.',
    path: '/perfil',
    noIndex: true,
  })
}

async function loadFavorites(playerId: string): Promise<FavoriteRow[]> {
  const favorites = await listVisibleFavorites(playerId)
  return favorites.map((t) => ({ id: t.id, slug: t.slug, name: t.name, city: t.city }))
}

/**
 * `/perfil`: cuenta unificada del jugador en vidrio Nocturna (IA-RIVAL.md Fase 4).
 * Reemplaza `/configuracion` y `/rival/perfil` (ambas redirigen `308` acá).
 */
export default async function PerfilPage() {
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect(`/ingresar?next=${encodeURIComponent('/perfil')}`)
  await requireAcceptedTerms(user.playerId, '/perfil')

  const rivalOn = await isRivalEnabled().catch(() => false)
  if (rivalOn) {
    await syncCardAwards(user.playerId).catch((err: unknown) => {
      captureException(err, { tags: { module: 'rival-card', part: 'sync' } })
    })
  }

  const [rows, favorites, activityBundle, card, alerts, blocked] = await Promise.all([
    withPlayerContext(user.playerId, (tx) =>
      tx.select().from(players).where(eq(players.id, user.playerId)).limit(1),
    ),
    loadFavorites(user.playerId),
    withPlayerContext(user.playerId, async (tx) => {
      const [activityRaw, recentBookingIds] = await Promise.all([
        getPlayerActivity(user.playerId, tx),
        rivalOn ? listRecentCompletedBookingIds(user.playerId, tx) : Promise.resolve<string[]>([]),
      ])
      return { activityRaw, recentBookingIds }
    }),
    rivalOn
      ? getMyCard(user.playerId).catch((err: unknown) => {
          captureException(err, { tags: { module: 'rival-card', part: 'me' } })
          return null
        })
      : Promise.resolve(null),
    rivalOn ? listMyAlerts(user.playerId).catch(() => []) : Promise.resolve([]),
    rivalOn ? listBlocked(user.playerId) : Promise.resolve([]),
  ])

  const player = rows[0]
  if (!player) redirect(`/ingresar?next=${encodeURIComponent('/perfil')}`)

  // Deduplicación estricta por `booking_id` (últimos 12 meses) entre reservas completadas y RIVAL.
  const overlappingBookingCount =
    rivalOn && card && activityBundle.recentBookingIds.length > 0
      ? Object.values(
          await getBookingMatchesMap(user.playerId, activityBundle.recentBookingIds).catch(
            () => ({}),
          ),
        ).filter((link) => link.source === 'matchday').length
      : 0

  const bookingsStreakWeeks = computeStreakWeeks(
    activityBundle.activityRaw.weeksWithGames,
    isoMondayOf(artTodayStr()),
  )
  const activity = mergePlayerActivity({
    bookingsPlayed: activityBundle.activityRaw.played,
    bookingsVenues: activityBundle.activityRaw.venues,
    bookingsStreakWeeks,
    rivalPlayed: card?.played ?? 0,
    rivalVenues: card?.album.progress.venues ?? 0,
    rivalStreakWeeks: card?.weeks ?? 0,
    overlappingBookingCount,
  })

  return (
    <UnifiedPerfilView
      profile={{
        firstName: player.firstName,
        lastName: player.lastName,
        phone: player.phone ?? '',
        preferredArea: player.preferredArea ?? '',
      }}
      email={player.email}
      avatarUrl={player.avatarUrl}
      favorites={favorites}
      activity={activity}
      rivalEnabled={rivalOn}
      rivalCard={
        card
          ? {
              nickname: card.nickname,
              position: card.position,
              hasPhoto: Boolean(player.avatarUrl),
            }
          : null
      }
      blocked={blocked}
      updateProfileAction={updateProfileAction}
      signOutAction={signOutAction}
      rivalPhoto={
        rivalOn && isR2Configured()
          ? {
              url: player.avatarUrl,
              uploadAction: uploadRivalPhotoAction,
              removeAction: removeRivalPhotoAction,
            }
          : undefined
      }
      rivalAlerts={
        rivalOn ? { alerts, unsubscribeAction: unsubscribeMyRivalAlertAction } : undefined
      }
      unblockAction={rivalOn ? unblockPersonAction : undefined}
    />
  )
}
