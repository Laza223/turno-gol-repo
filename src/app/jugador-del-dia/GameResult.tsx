'use client'

import { useEffect, useRef, type CSSProperties } from 'react'
import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'
import { worldCupsLabel } from '@/modules/daily-player/daily-player.game'
import type { Stats } from '@/modules/daily-player/daily-player.progress'
import type { DailyPlayer } from '@/modules/daily-player/daily-player.types'

/** El final del día: quién era, los números de quien juega y el camino a reservar. */
export function GameResult({
  player,
  won,
  guessCount,
  stats,
  takeFocus,
  onNext,
}: {
  player: DailyPlayer
  won: boolean
  guessCount: number
  stats: Stats
  /** Terminó recién (no volvió a entrar): el foco va al resultado y el lector lo lee. */
  takeFocus: boolean
  /** Solo si ya pasó la medianoche y hay uno nuevo. */
  onNext?: () => void
}) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (takeFocus) title.current?.focus()
  }, [takeFocus])

  const most = Math.max(1, ...stats.byGuesses)
  return (
    <section className="jd-result" aria-labelledby="jd-result-title">
      <h2 id="jd-result-title" ref={title} tabIndex={-1}>
        {won ? `¡Lo sacaste en ${guessCount}!` : 'Esta vez no salió'}
      </h2>
      <p className="jd-who">
        Era <strong>{player.name}</strong>
        <span>
          {player.country} · {worldCupsLabel(player.worldCups)}
        </span>
      </p>
      {onNext ? (
        <Button variant="pill" size="pill-sm" className="mt-4" onClick={onNext}>
          Jugar el de hoy
        </Button>
      ) : (
        <p className="jd-next">Mañana hay otro.</p>
      )}

      <dl className="jd-stats">
        <div>
          <dd>{stats.won}</dd>
          <dt>Acertados</dt>
        </div>
        <div>
          <dd>{stats.streak}</dd>
          <dt>Seguidos</dt>
        </div>
        <div>
          <dd>{stats.best}</dd>
          <dt>Mejor serie</dt>
        </div>
      </dl>

      {stats.won > 0 && (
        <div className="jd-dist">
          <h3>En cuántos intentos los sacaste</h3>
          <ol>
            {stats.byGuesses.map((count, i) => (
              <li
                key={i}
                data-today={won && i === guessCount - 1 ? '' : undefined}
                style={{ '--w': count / most } as CSSProperties}
              >
                <span aria-hidden>{i + 1}</span>
                <i aria-hidden>{count}</i>
                <span className="sr-only">
                  En {i + 1}, {count === 1 ? '1 vez' : `${count} veces`}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="jd-play">
        <p>
          <strong>¿Jugás esta semana?</strong>
          Mirá los horarios libres de tu zona.
        </p>
        <Link href="/explorar" className={buttonVariants({ variant: 'pill', size: 'pill-sm' })}>
          Buscar canchas
        </Link>
      </div>
    </section>
  )
}
