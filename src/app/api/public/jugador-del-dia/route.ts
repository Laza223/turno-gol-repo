import { NextResponse } from 'next/server'
import { encodePuzzle } from '@/modules/daily-player/daily-player.codec'
import { dailyPuzzleFor } from '@/modules/daily-player/daily-player.service'
import { artTodayStr } from '@/shared/dates/art'

export const dynamic = 'force-dynamic'

/**
 * El jugador de hoy. Va por acá y no dentro de la página porque la página es estática: a la
 * medianoche mostraría el de ayer. Sin caché por lo mismo. El rate limit lo pone el middleware.
 */
export function GET() {
  return NextResponse.json(encodePuzzle(dailyPuzzleFor(artTodayStr())), {
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
