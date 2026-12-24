import { NextResponse } from 'next/server'
import { captureException } from '@/lib/sentry'
import { loadPlayerPhoto } from '@/lib/rival-result-image/player-photo'
import { renderPlayerCardPng } from '@/lib/rival-result-image/render'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { needsTermsAcceptance } from '@/modules/players/terms-gate'
import { buildPlayerCardModel } from '@/modules/rival/card-image'
import { getMyCard } from '@/modules/rival/card.service'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { hasOutdatedRivalTerms } from '@/modules/rival/rival-terms'
import { forbidden, internal, notFound, unauthorized } from '@/shared/api-error'
import { guard } from '@/shared/rate-limit/route-guard'

/**
 * La imagen 9:16 de Tu Carta. Siempre la de la sesión: la ruta no recibe a quién. El modo va en la
 * ruta (`/solo` con la cara dibujada o la inicial, `/foto` con la foto propia) y toda respuesta es `private, no-store`.
 *
 * Orden: lista vacía → 404; sin sesión → 401; términos o reglas de RIVAL sin aceptar → 403; tope por
 * jugador → 429; sin partidos que cuenten → 404 (no hay nada que compartir).
 */
export async function handlePlayerCard(mode: 'solo' | 'foto'): Promise<NextResponse> {
  const res = await respond(mode)
  res.headers.set('Cache-Control', 'private, no-store')
  res.headers.set('Vary', 'Cookie')
  return res
}

async function respond(mode: 'solo' | 'foto'): Promise<NextResponse> {
  if (!(await isMatchdayEnabled())) return notFound('No encontramos tu Carta.')
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') {
    return unauthorized('Ingresá a tu cuenta para ver tu Carta.', { code: 'AUTH_REQUIRED' })
  }
  try {
    if (await needsTermsAcceptance(user.playerId)) {
      return forbidden('Para seguir tenés que aceptar los términos.', { code: 'TERMS_REQUIRED' })
    }
    const throttled = await guard('rivalCard', user.playerId)
    if (throttled) return throttled

    const card = await getMyCard(user.playerId)
    if (!card || card.played === 0) return notFound('Tu Carta todavía no tiene partidos.')
    if (hasOutdatedRivalTerms(card)) {
      return forbidden('Para seguir tenés que aceptar las reglas de RIVAL.', {
        code: 'RIVAL_TERMS_REQUIRED',
      })
    }

    const photo = mode === 'foto' && !card.album.face ? await loadPlayerPhoto(card.photoUrl) : null
    const png = await renderPlayerCardPng(buildPlayerCardModel(card, photo))
    return new NextResponse(png, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Content-Disposition': 'inline; filename="mi-carta-rival.png"',
        // La hoja lo dice en vez de compartir en silencio algo distinto de lo que se pidió.
        ...(mode === 'foto' ? { 'X-Rival-Photo': photo ? 'ok' : 'missing' } : {}),
      },
    })
  } catch (err) {
    captureException(err, { tags: { module: 'rival-player-card' } })
    return internal('No pudimos armar la imagen. Probá de nuevo en unos segundos.')
  }
}
