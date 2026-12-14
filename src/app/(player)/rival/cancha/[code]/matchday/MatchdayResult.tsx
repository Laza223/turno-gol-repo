import { cn } from '@/lib/utils'
import { TEAM_LABEL } from '@/modules/rival/matchday-display'
import type { MatchdayResult as Result, MatchdayRosterEntry } from '@/modules/rival/matchday.types'
import { scorersText } from '@/modules/rival/post-match'
import { OriginSeal } from './PostMatchParts'

/**
 * El resultado guardado en La cancha (maqueta 3E), solo con sesión: marcador, sello, goles y
 * Figura. Nunca quién hizo un gol en contra. "Corregir resultado" para quien gestiona, dentro de
 * las 24 h; "Compartir" para cualquiera con sesión.
 */
export function MatchdayResultCard({
  result,
  roster,
  onCorrect,
  onShare,
}: {
  result: Result
  roster: MatchdayRosterEntry[]
  onCorrect: (() => void) | null
  onShare: () => void
}) {
  const figura = result.figuraEntryId
    ? (roster.find((e) => e.entryId === result.figuraEntryId)?.displayName ?? null)
    : null
  const goals = result.split ? scorersText(result, roster) : null
  return (
    <section className="rs-card rs-result" aria-labelledby="md-result">
      <h2 id="md-result">Resultado</h2>
      <div className="rs-result-score">
        {(['white', 'bib'] as const).map((side) => (
          <div key={side}>
            {result.split ? (
              <small>
                <i
                  className={cn('rs-ring', side === 'white' ? 'rs-ring--white' : 'rs-ring--bib')}
                />
                {TEAM_LABEL[side]}
              </small>
            ) : null}
            <b>{side === 'white' ? result.whiteScore : result.bibScore}</b>
          </div>
        ))}
      </div>
      <OriginSeal verified={result.verified} />
      {goals ? (
        <p className="rs-hint">
          <b>Goles</b> {goals}
        </p>
      ) : null}
      {figura ? (
        <p className="rs-figura-line">
          <span aria-hidden="true">★ </span>Figura · {figura}
        </p>
      ) : null}
      <div className="rs-stack">
        <button type="button" className="rs-cta" onClick={onShare}>
          Compartir en WhatsApp o Instagram
        </button>
        {onCorrect ? (
          <button type="button" className="rs-ghost" onClick={onCorrect}>
            Corregir resultado
          </button>
        ) : null}
      </div>
    </section>
  )
}
