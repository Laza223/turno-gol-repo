import Link from 'next/link'
import { ArrowRightIcon, CheckIcon, PlusIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import Reveal from '@/components/site/Reveal'
import { buttonVariants } from '@/components/ui/button'
import { formatArs } from '@/lib/format'
import { absoluteUrl } from '@/lib/seo/metadata'
import { cn } from '@/lib/utils'
import { courtCountListPricesCents } from '@/modules/billing/pricing'
import { NO_SHOW_SOFTBAN_DAYS, NO_SHOW_STRIKE_WINDOW_DAYS, TRIAL_DAYS } from '@/shared/constants'
import { ExampleTag } from './ExampleTag'

/** Sin link a los partidos abiertos: la página es para el dueño, no para el jugador. */
export function RivalParaComplejos() {
  return (
    <section aria-labelledby="rival-title" className="bz-sec bz-sec--glow">
      <div className="bz-wrap pc-split pc-split--flip">
        <Reveal>
          <p className="bz-eyebrow">RIVAL, incluido con TurnoGol</p>
          <h2 id="rival-title" className="bz-h2">
            Se bajó uno y te quedó la cancha vacía.
          </h2>
          <p className="bz-lead2">
            Con RIVAL publican que les falta uno, otro se suma y el partido se juega. En tu cancha.
          </p>
          <ul className="bz-ticks pc-ticks">
            <li>
              <CheckIcon aria-hidden />
              También sirve para buscar arquero o encontrar equipo rival.
            </li>
            <li>
              <CheckIcon aria-hidden />
              Es gratis para tus jugadores y vos no tenés que hacer nada.
            </li>
          </ul>
        </Reveal>
        <Reveal>
          <figure
            role="img"
            aria-label="Ejemplo de un partido en RIVAL. Faltaba un jugador, se sumó otro y el partido se juega."
            className="pc-rival glass-painted"
          >
            <div aria-hidden>
              <div className="pc-night__bar">
                <b>Fútbol 5, hoy 21:00</b>
                <ExampleTag />
              </div>
              <p className="pc-rival__row">
                <span>18:10</span> Se bajó uno. <b>Falta 1</b>
              </p>
              <p className="pc-rival__row">
                <span>18:25</span> Publicado en RIVAL
              </p>
              <p className="pc-rival__row">
                <span>18:40</span> Se sumó Mati
              </p>
              <p className="pc-rival__ok">
                <CheckIcon />
                Son 10 de 10. Se juega en tu cancha.
              </p>
            </div>
          </figure>
        </Reveal>
      </div>
    </section>
  )
}

/** Los importes salen de la lista con la que se cobra, nunca escritos a mano. */
const PRECIOS = courtCountListPricesCents()
  .slice(0, 4)
  .map((cents, i) => ({ canchas: i + 1, cents, porCancha: cents / (i + 1) }))

export function Precio() {
  return (
    <section aria-labelledby="precio-title" className="bz-sec">
      <div className="bz-wrap pc-split">
        <Reveal>
          <h2 id="precio-title" className="bz-h2">
            Menos de lo que sale un turno.
          </h2>
          <p className="bz-lead2">
            Por cancha y por mes. Sin comisión por reserva y sin cobrarles nada a tus jugadores.
          </p>
          <Link
            href="/precios"
            className={cn(buttonVariants({ variant: 'pill-link', size: 'pill-sm' }), 'mt-6')}
          >
            Ver precios
            <ArrowRightIcon aria-hidden />
          </Link>
        </Reveal>
        <Reveal>
          <ul className="pc-prices glass-painted">
            {PRECIOS.map((p) => (
              <li key={p.canchas}>
                <span>
                  {p.canchas} {p.canchas === 1 ? 'cancha' : 'canchas'}
                </span>
                <span>
                  <b>{formatArs(p.cents)}</b> por mes
                  {p.canchas > 1 && <small>{formatArs(p.porCancha)} por cancha</small>}
                </span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  )
}

/** Muchas veces el que mira es el encargado: sin número, WhatsApp le pide a quién mandárselo. */
const DUENO_URL = `https://wa.me/?text=${encodeURIComponent(
  `Mirá esto para las canchas. Se cargan los fijos, los pibes reservan solos desde un link y ves todo desde tu casa. Son ${TRIAL_DAYS} días gratis y no piden tarjeta.\n${absoluteUrl('/para-complejos')}`,
)}`

export function MandaseloAlDueno() {
  return (
    <section aria-labelledby="dueno-title" className="bz-sec pc-dueno-sec">
      <div className="bz-wrap">
        <Reveal className="pc-dueno">
          <div>
            <h2 id="dueno-title">¿Lo tenés que hablar con el dueño?</h2>
            <p>Te abrimos WhatsApp con el mensaje escrito. Solo elegís a quién.</p>
          </div>
          <a
            href={DUENO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'pill-glass', size: 'pill' }))}
          >
            <WhatsappIcon className="size-5 shrink-0 text-portal-green" aria-hidden />
            Mandáselo al dueño
          </a>
        </Reveal>
      </div>
    </section>
  )
}

const PREGUNTAS = [
  {
    q: '¿Qué pasa si cancelan?',
    a: 'El horario se libera solo y vuelve a aparecer en tu link para que lo tome otro. Vos lo ves en la grilla.',
  },
  {
    q: '¿Y si reservan y no vienen?',
    a: `Si le marcás dos faltas en ${NO_SHOW_STRIKE_WINDOW_DAYS} días, ese jugador no puede reservar online en tu complejo durante ${NO_SHOW_SOFTBAN_DAYS} días. Y si querés, pedís una seña al reservar.`,
  },
  {
    q: '¿Tengo que cobrar con Mercado Pago?',
    a: 'No. Seguís cobrando en efectivo o por transferencia, como hoy. La seña online es opcional y viene apagada.',
  },
  {
    q: '¿Mi encargado ve mis números?',
    a: 'No ve los números del mes ni cambia tus tarifas. Con su usuario carga turnos, cobra y vende en la cantina.',
  },
  {
    q: `¿Y si a los ${TRIAL_DAYS} días no me convence?`,
    a: 'No hacés nada y listo. No hay ninguna tarjeta cargada, así que no se te cobra nada.',
  },
]

export function Preguntas() {
  return (
    <section aria-labelledby="preguntas-title" className="bz-sec">
      <div className="bz-wrap pc-faq">
        <h2 id="preguntas-title" className="bz-h2">
          Lo que nos pregunta todo el mundo.
        </h2>
        <div>
          {PREGUNTAS.map(({ q, a }) => (
            <details key={q}>
              <summary>
                {q} <PlusIcon aria-hidden />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
