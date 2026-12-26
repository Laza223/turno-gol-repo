import { capitalizeFirst } from '@/lib/format'
import { SITE_URL } from '@/lib/seo/metadata'
import type { MatchCallPlateModel } from '@/lib/story-image/match-call-plate'
import { artTimeOf, weekdayOf } from '@/modules/rival/rival-display'
import { sanitizeName } from '@/modules/tenants/story-summary'
import { artDateOf } from '@/shared/time/art-date'
import { needLabel } from './match-call-display'
import type { PublicMatchCall } from './match-call.types'

/**
 * Lo que dibuja la imagen. "Hoy" solo si se juega hoy: nunca "Mañana", porque un estado se ve
 * durante 24 horas y al otro día mentiría. La vista previa del link no lo usa (`today: false`):
 * WhatsApp la guarda.
 */
export function matchCallPlateModel(
  call: PublicMatchCall,
  { now = new Date(), today = true } = {},
): MatchCallPlateModel {
  const date = artDateOf(call.startsAt)
  const day = `${weekdayOf(date)} ${date.slice(8, 10)}/${date.slice(5, 7)}`
  return {
    tenantName: sanitizeName(call.tenantName, 'Tu complejo'),
    need: needLabel(call).toUpperCase(),
    time: artTimeOf(call.startsAt),
    day: today && date === artDateOf(now) ? `Hoy ${day}` : capitalizeFirst(day),
    format: `Fútbol ${call.format}`,
    host: `${SITE_URL.replace(/^https?:\/\//, '')}/${call.tenantSlug}`,
  }
}
