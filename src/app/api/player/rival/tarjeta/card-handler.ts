import { NextResponse } from 'next/server'
import { captureException } from '@/lib/sentry'
import { renderClubResultCardPng, renderResultCardPng } from '@/lib/rival-result-image/render'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { needsTermsAcceptance } from '@/modules/players/terms-gate'
import {
  getMatchdayPublic,
  getMatchdayResult,
  getMatchdayRoster,
} from '@/modules/rival/matchday.service'
import { getClubMatchRoster, getClubMatchView } from '@/modules/rival/club-match.service'
import {
  buildClubCardModel,
  buildResultCardModel,
  type ResultCardMode,
} from '@/modules/rival/result-card'
import { RivalError } from '@/modules/rival/rival.errors'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { forbidden, internal, notFound, unauthorized } from '@/shared/api-error'
import { guard } from '@/shared/rate-limit/route-guard'

/**
 * La tarjeta 9:16 del resultado (Blueprint 4B), dibujada en el servidor con `next/og`: Safari/iOS
 * recibe un PNG terminado, sin canvas ni fuentes ni CORS del lado del cliente.
 *
 * Exige sesión de jugador en los DOS modos: las reglas publicadas dicen que marcador, goles y
 * Figura los ve quien tiene el link y una cuenta (revisión legal 2026-12-12, "manda el texto").
 * El modo va en la ruta (`/solo`, `/destacados`) y la respuesta es `private, no-store` con
 * `Vary: Cookie`: ningún CDN ni caché compartida guarda una tarjeta con nombres.
 *
 * Orden: código inválido (lo valida la ruta: `null`) o lista vacía → 404 (como si no existiera);
 * sin sesión → 401; términos sin aceptar → 403; tope por jugador → 429; sin resultado → 404.
 */
export async function handleResultCard(
  code: string | null,
  mode: ResultCardMode,
): Promise<NextResponse> {
  const res = await respond(code, mode)
  // Toda respuesta, no solo el PNG: un 401 o un 404 tampoco se guarda en una caché compartida.
  res.headers.set('Cache-Control', 'private, no-store')
  res.headers.set('Vary', 'Cookie')
  return res
}

async function respond(code: string | null, mode: ResultCardMode): Promise<NextResponse> {
  if (code === null || !(await isMatchdayEnabled())) {
    return notFound('No encontramos ese partido.')
  }
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') {
    return unauthorized('Ingresá a tu cuenta para ver el resultado.', { code: 'AUTH_REQUIRED' })
  }
  try {
    if (await needsTermsAcceptance(user.playerId)) {
      return forbidden('Para seguir tenés que aceptar los términos.', { code: 'TERMS_REQUIRED' })
    }
    const throttled = await guard('rivalCard', user.playerId)
    if (throttled) return throttled

    const matchday = await getMatchdayPublic(code, user.playerId)
    if (matchday?.kind === 'club') return await clubCard(user.playerId, code, matchday, mode)
    const [result, roster] = await Promise.all([
      getMatchdayResult(user.playerId, code),
      mode === 'destacados' ? getMatchdayRoster(user.playerId, code) : Promise.resolve([]),
    ])
    if (!matchday || !result) return notFound('Este partido todavía no tiene resultado.')

    const png = await renderResultCardPng(buildResultCardModel({ matchday, result, roster, mode }))
    return pngResponse(png, mode)
  } catch (err) {
    // Código bien formado pero sin partido (o purgado): como si no existiera.
    if (err instanceof RivalError && err.code === 'rival_not_found') {
      return notFound('No encontramos ese partido.')
    }
    captureException(err, { tags: { module: 'rival-card' } })
    return internal('No pudimos armar la imagen. Probá de nuevo en unos segundos.')
  }
}

/** Partido de club: solo con el resultado oficial (confirmado y con el turno vigente). */
async function clubCard(
  playerId: string,
  code: string,
  matchday: NonNullable<Awaited<ReturnType<typeof getMatchdayPublic>>>,
  mode: ResultCardMode,
): Promise<NextResponse> {
  const [view, roster] = await Promise.all([
    getClubMatchView(playerId, code),
    mode === 'destacados' ? getClubMatchRoster(playerId, code) : Promise.resolve([]),
  ])
  const model = view ? buildClubCardModel({ matchday, view, roster, mode }) : null
  if (!model) return notFound('Este partido todavía no tiene resultado oficial.')
  return pngResponse(await renderClubResultCardPng(model), mode)
}

function pngResponse(png: ArrayBuffer, mode: ResultCardMode): NextResponse {
  return new NextResponse(png, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'private, no-store',
        Vary: 'Cookie',
        'Content-Disposition': `inline; filename="rival-${mode}.png"`,
      },
  })
}
