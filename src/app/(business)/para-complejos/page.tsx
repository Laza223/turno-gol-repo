import Image from 'next/image'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { ArrowRightIcon, CheckIcon } from '@phosphor-icons/react/ssr'
import { buildMetadata } from '@/lib/seo/metadata'
import JsonLd from '@/components/seo/JsonLd'
import { buildSoftwareApplication } from '@/lib/seo/structured-data'
import { buttonVariants } from '@/components/ui/button'
import { LucesNavidad } from '@/components/season/LucesNavidad'
import { cn } from '@/lib/utils'
import Reveal from '@/components/site/Reveal'
import { ChalkFilter } from './Chalk'
import { MandaseloAlDueno, Precio, Preguntas, RivalParaComplejos } from './Cierres'
import { Fijos, WhatsappIgual } from './Fijos'
import { InteractiveDemo } from './InteractiveDemo'
import { LandingStickyBar, StartTrialCtas } from './StartTrialCtas'
import { PensabaLoMismo, TurnoPerdido } from './TurnoPerdido'
import { AgendaFragment } from './fragments'
import ball from './cal/pelota.webp'
import './para-complejos.css'

export const metadata = buildMetadata({
  // La búsqueda adelante y la marca atrás (plan SEO, docs/tecnico/arquitectura.md).
  title: 'Sistema de gestión para complejos de fútbol | TurnoGol',
  titleAbsolute: true,
  description:
    'Cargá tus turnos fijos una vez, que tus jugadores reserven solos desde un link y mirá la caja desde tu casa. Solo fútbol. Probalo 30 días gratis.',
  path: '/para-complejos',
})

/**
 * La landing de venta para dueños ("La cancha pintada", 2026-12-17) combinada con la demo
 * interactiva de 10 segundos, los audios reales del dueño y el modal inferior de pre-alta a
 * WhatsApp (2026-12-27).
 */
export default function ParaComplejosPage() {
  return (
    <div className="pc">
      <JsonLd data={buildSoftwareApplication()} />
      <ChalkFilter />
      <Hero />
      <TurnoPerdido />
      <InteractiveDemo />
      <PensabaLoMismo />
      <Fijos />
      <WhatsappIgual />
      <RivalParaComplejos />
      <Cam />
      <Noche />
      <Precio />
      <MandaseloAlDueno />
      <Preguntas />
      <Cierre />
      <LandingStickyBar />
    </div>
  )
}

function Hero() {
  return (
    <section id="hero-section" className="pc-sec pc-hero" aria-labelledby="hero-title">
      <div className="pc-goal" aria-hidden />
      <div className="pc-area" aria-hidden />
      {/* Navidad 2026: la guirnalda, debajo de la cabecera (oculta fuera de fecha). */}
      <LucesNavidad className="top-[calc(10px+env(safe-area-inset-top))] lg:top-[36px]" />
      <div className="pc-hero__text">
        <p className="pc-eyebrow bz-rise">Hecho solo para complejos de fútbol</p>
        {/* Sin entrada animada: es lo primero que se lee y el filtro se redibujaría en cada cuadro. */}
        <h1 id="hero-title" className="pc-h1 pc-chalk">
          <span>Juegan en la cancha</span> <em>que contesta primero.</em>
        </h1>
        <p className="pc-lead bz-rise" style={{ '--i': 1 } as CSSProperties}>
          Te escribieron a vos y a otras dos. Con TurnoGol reservan solos desde tu link y a vos te
          suena una notificación con el turno ya agendado.
        </p>
        <StartTrialCtas
          source="hero"
          secondary="demo"
          className="bz-rise"
          style={{ '--i': 2 } as CSSProperties}
        />
        <p className="pc-fine bz-rise" style={{ '--i': 3 } as CSSProperties}>
          30 días gratis. Te lo dejamos armado nosotros hoy.
        </p>
      </div>
      <div className="pc-penalty pc-ball" aria-hidden>
        <Image src={ball} alt="" sizes="64px" />
      </div>
    </section>
  )
}

const CHIPS = [
  'Cobro por equipo o por jugador',
  'Lo que falta cobrar, a la vista',
  'Cantina con stock',
  'Cuánto entró en la noche',
  'Historias con tus horarios libres',
  'Freno al que reserva y no viene',
  'Seña online, si querés',
]

function Noche() {
  return (
    <section id="features" aria-labelledby="noche-title" className="pc-sec pc-sec--off scroll-mt-4">
      <Reveal className="pc-head">
        <h2 id="noche-title" className="pc-h2 pc-chalk">
          Tu equipo labura. Vos mirás desde tu casa.
        </h2>
        <p className="pc-lead">
          Le creás un usuario a cada empleado y cargan todo desde el celular o la compu del
          mostrador. Vos ves cómo viene la noche sin preguntarle a nadie.
        </p>
      </Reveal>
      <Reveal>
        <AgendaFragment />
      </Reveal>
      <ul className="pc-ticks pc-ticks--3 pc-chips">
        {CHIPS.map((label) => (
          <li key={label}>
            <CheckIcon weight="bold" aria-hidden />
            {label}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** TurnoGol Cam todavía no salió: la franja solo anuncia y lleva a su página. */
function Cam() {
  return (
    <section aria-labelledby="cam-title" className="pc-sec pc-cam">
      {/* La foto cubre un bloque alto: en el celular se dibuja mucho más ancha que la pantalla. */}
      <Image
        src="/cam/partido.webp"
        alt=""
        fill
        sizes="(width < 64rem) 1210px, (width < 1530px) 1530px, 100vw"
      />
      <Reveal className="pc-cam__text">
        <h2 id="cam-title" className="pc-h2">
          Los videos que te viven pidiendo.
        </h2>
        <p className="pc-lead">
          Una cámara fija graba cada turno y tus jugadores se llevan la jugada en el celular.
        </p>
        <Link href="/cam" className={cn(buttonVariants({ variant: 'pill-glass', size: 'pill' }))}>
          Ver TurnoGol Cam
          <ArrowRightIcon aria-hidden weight="bold" className="text-portal-green" />
        </Link>
        <p className="pc-cam__soon">Próximamente</p>
      </Reveal>
    </section>
  )
}

/** El otro arco: la pelota del punto penal termina adentro. */
function Cierre() {
  return (
    <section id="cierre-section" aria-labelledby="cierre-title" className="pc-sec pc-end">
      <div className="pc-area" aria-hidden />
      <Reveal className="pc-end__text">
        <h2 id="cierre-title" className="pc-h2 pc-chalk">
          El próximo que te escriba, que reserve solo.
        </h2>
        <p className="pc-lead">
          Probalo 30 días gratis. Te cargamos las canchas, los horarios y tus fijos por WhatsApp.
        </p>
        <StartTrialCtas source="cierre" secondary="whatsapp" />
      </Reveal>
      <div className="pc-goal" aria-hidden>
        <Reveal className="pc-cue pc-end__shot">
          <span className="pc-ball">
            <Image src={ball} alt="" sizes="74px" />
          </span>
        </Reveal>
      </div>
    </section>
  )
}
