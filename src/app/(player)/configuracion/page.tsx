import { nextPlayerBooking } from '@/modules/bookings/booking.player-list'
import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { signOutAction } from '@/modules/auth/sign-out.action'
import { withPlayerContext } from '@/shared/db/client'
import { players } from '@/shared/db/schema'
import { artTodayStr } from '@/shared/dates/art'
import { listVisibleFavorites } from '@/modules/favorites/favorite.service'
import {
  computeStreakWeeks,
  getPlayerActivity,
  isoMondayOf,
} from '@/modules/players/activity.service'
import { buildMetadata } from '@/lib/seo/metadata'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { listMyAlerts } from '@/modules/rival/rival-alerts.service'
import { isR2Configured } from '@/shared/storage/r2-config'
import { removeRivalPhotoAction, uploadRivalPhotoAction } from '../rival/photo-actions'
import { unsubscribeMyRivalAlertAction } from '../rival/actions'
import { ConfiguracionView } from './ConfiguracionView'
import type { FavoriteRow } from './FavoritesList'
import { updateProfileAction } from './actions'

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: 'Mi cuenta',
    description: 'Tu cuenta TurnoGol: tus datos, tus favoritos, tu actividad y la baja.',
    path: '/configuracion',
    noIndex: true,
  })
}

/** Los favoritos que se muestran (misma regla que la app: `listVisibleFavorites`). */
async function loadFavorites(playerId: string): Promise<FavoriteRow[]> {
  const favorites = await listVisibleFavorites(playerId)
  return favorites.map((t) => ({ id: t.id, slug: t.slug, name: t.name, city: t.city }))
}

export default async function ConfiguracionPage() {
  const user = await extractAuthUser()
  if (!user || user.type !== 'player')
    redirect(`/ingresar?next=${encodeURIComponent('/configuracion')}`)
  await requireAcceptedTerms(user.playerId, '/configuracion')

  const [rows, favorites, activityRaw, rivalOn, nextBooking] = await Promise.all([
    withPlayerContext(user.playerId, (tx) =>
      tx.select().from(players).where(eq(players.id, user.playerId)).limit(1),
    ),
    loadFavorites(user.playerId),
    withPlayerContext(user.playerId, (tx) => getPlayerActivity(user.playerId, tx)),
    isRivalEnabled(),
    nextPlayerBooking(user.playerId),
  ])

  const player = rows[0]
  if (!player) redirect(`/ingresar?next=${encodeURIComponent('/configuracion')}`)
  const alerts = rivalOn ? await listMyAlerts(user.playerId) : []

  return (
    <ConfiguracionView
      profile={{
        firstName: player.firstName,
        lastName: player.lastName,
        phone: player.phone ?? '',
        preferredArea: player.preferredArea ?? '',
      }}
      email={player.email}
      nextBooking={nextBooking}
      favorites={favorites}
      // Día actual en ART (UTC-3) para anclar la semana de la racha.
      activity={{
        played: activityRaw.played,
        venues: activityRaw.venues,
        streakWeeks: computeStreakWeeks(activityRaw.weeksWithGames, isoMondayOf(artTodayStr())),
      }}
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
    />
  )
}
