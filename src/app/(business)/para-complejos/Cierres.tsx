import Image from 'next/image'
import Link from 'next/link'
import type { CSSProperties } from 'react'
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
import board from './cal/pizarra.webp'

/** Las chapitas del DT, en porcentaje de la pizarra. El décimo lugar es el que falta. */
const JUGADORES = [
  { x: 9, y: 50, equipo: 'blanco' },
  { x: 26, y: 24, equipo: 'blanco' },
  { x: 26, y: 76, equipo: 'blanco' },
  { x: 40, y: 30, equipo: 'blanco' },
  { x: 91, y: 50, equipo: 'naranja' },
  { x: 74, y: 24, equipo: 'naranja' },
  { x: 74, y: 76, equipo: 'naranja' },
  { x: 61, y: 34, equipo: 'naranja' },
  { x: 61, y: 68, equipo: 'naranja' },
]
const LUGAR = { '--x': '39%', '--y': '66%' } as CSSProperties

/** Sin link a los partidos abiertos: la página es para el dueño, no para el jugador. */
export function RivalParaComplejos() {
  return (
    <section aria-labelledby="rival-title" className="pc-sec pc-rival">
      <Reveal className="pc-rival__text">
        <p className="pc-eyebrow">RIVAL, incluido con TurnoGol</p>
        <h2 id="rival-title" className="pc-h2 pc-chalk">
          Se bajó uno y te quedó la cancha vacía.
        </h2>
        <p className="pc-lead">
          Con RIVAL publican que les falta uno, otro se suma y el partido se juega. En tu cancha.
        </p>
      </Reveal>
      <Reveal className="pc-rival__match">
        <figure
          role="img"
          aria-label="Ejemplo de un partido en RIVAL. Faltaba un jugador, se sumó otro y el partido se juega."
        >
          <div aria-hidden>
            <div className="pc-board">
              <Image src={board} alt="" fill sizes="(width < 1024px) 100vw, 620px" />
              {JUGADORES.map((j) => (
                <i
                  key={`${j.x}-${j.y}`}
                  data-team={j.equipo}
                  style={{ '--x': `${j.x}%`, '--y': `${j.y}%` } as CSSProperties}
                />
              ))}
              <i data-team="blanco" className="pc-board__sub" style={LUGAR} />
              <b style={LUGAR}>Falta 1</b>
            </div>
            <div className="pc-rival__log">
              <p className="pc-caption">
                <b>Fútbol 5, hoy 21:00</b>
                <ExampleTag className="pc-tag" />
              </p>
              <ol>
                <li>
                  <time>18:10</time> Se bajó uno.
                </li>
                <li>
                  <time>18:25</time> Publicado en RIVAL
                </li>
                <li>
                  <time>18:40</time> Se sumó Mati
                </li>
              </ol>
              <p className="pc-rival__ok">
                <CheckIcon weight="bold" />
                Son 10 de 10. Se juega en tu cancha.
              </p>
            </div>
          </div>
        </figure>
      </Reveal>
      <ul className="pc-ticks">
        <li>
          <CheckIcon weight="bold" aria-hidden />
          También sirve para buscar arquero o encontrar equipo rival.
        </li>
        <li>
          <CheckIcon weight="bold" aria-hidden />
          Es gratis para tus jugadores y vos no tenés que hacer nada.
        </li>
      </ul>
    </section>
  )
}

/** Los importes salen de la lista con la que se cobra, nunca escritos a mano. */
const PRECIOS = courtCountListPricesCents()
  .slice(0, 4)
  .map((cents, i) => ({ canchas: i + 1, cents, porCancha: cents / (i + 1) }))

export function Precio() {
  return (
    <section aria-labelledby="precio-title" className="pc-sec">
      <Reveal className="pc-head">
        <h2 id="precio-title" className="pc-h2 pc-chalk">
          Menos de lo que sale un turno.
        </h2>
        <div>
          <p className="pc-lead">
            Por cancha y por mes. Sin comisión por reserva y sin cobrarles nada a tus jugadores.
          </p>
          <Link
            href="/precios"
            className={cn(buttonVariants({ variant: 'pill-glass', size: 'pill-sm' }), 'mt-5 gap-2')}
          >
            Ver precios
            <ArrowRightIcon aria-hidden weight="bold" className="text-portal-green" />
          </Link>
        </div>
      </Reveal>
      <ul className="pc-prices">
        {PRECIOS.map((p) => (
          <li key={p.canchas} style={{ '--n': p.canchas } as CSSProperties}>
            <i aria-hidden />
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
    </section>
  )
}

/** Muchas veces el que mira es el encargado: sin número, WhatsApp le pide a quién mandárselo. */
const DUENO_URL = `https://wa.me/?text=${encodeURIComponent(
  `Mirá esto para las canchas. Se cargan los fijos, los pibes reservan solos desde un link y ves todo desde tu casa. Son ${TRIAL_DAYS} días gratis y no piden tarjeta.\n${absoluteUrl('/para-complejos')}`,
)}`

export function MandaseloAlDueno() {
  return (
    <section aria-labelledby="dueno-title" className="pc-sec pc-sec--off pc-owner">
      <Reveal>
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
    <section aria-labelledby="preguntas-title" className="pc-sec pc-sec--off pc-faq">
      <h2 id="preguntas-title" className="pc-h2 pc-chalk">
        Lo que nos pregunta todo el mundo.
      </h2>
      <div className="glass-painted">
        {PREGUNTAS.map(({ q, a }) => (
          <details key={q}>
            <summary>
              {q} <PlusIcon weight="bold" aria-hidden />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  )
}
