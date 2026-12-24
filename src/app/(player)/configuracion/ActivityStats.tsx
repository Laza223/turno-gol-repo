import './account.css'
import { SoccerBallIcon, FireIcon } from '@phosphor-icons/react/ssr'
import { PitchIcon } from '@/components/site/PitchIcon'
import '@/components/booking/reserva.css'
import '@/components/world/portal-app.css'

/**
 * Lo que jugaste: partidos, complejos y racha de semanas seguidas con al menos un partido.
 * Solo presentación (los números salen de getPlayerActivity/computeStreakWeeks). Neutro a
 * propósito: sin puntajes, sin colores por logro, sin ranking.
 */
export default function ActivityStats({
  played,
  venues,
  streakWeeks,
}: {
  played: number
  venues: number
  streakWeeks: number
}) {
  const rows = [
    { Icon: SoccerBallIcon, label: 'Partidos jugados', value: String(played), unit: '' },
    { Icon: PitchIcon, label: 'Complejos visitados', value: String(venues), unit: '' },
    {
      Icon: FireIcon,
      label: 'Racha',
      value: String(streakWeeks),
      unit: streakWeeks === 1 ? ' semana' : ' semanas',
    },
  ]

  return (
    <section id="actividad" aria-labelledby="actividad-titulo" className="scroll-mt-20 grid gap-3">
      <h2 id="actividad-titulo" className="rv-h2">
        Tu actividad
      </h2>
      <dl className="acct-log">
        {rows.map(({ Icon, label, value, unit }) => (
          <div key={label}>
            <dt>
              <Icon aria-hidden />
              {label}
            </dt>
            <dd>
              {value}
              {unit && <span>{unit}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {played === 0 && (
        <p className="rv-sub mt-0">Cuando juegues tu primer partido, lo vas a ver acá.</p>
      )}
    </section>
  )
}
