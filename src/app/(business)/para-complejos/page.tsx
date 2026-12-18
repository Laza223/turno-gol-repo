import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import Image from 'next/image'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { ArrowRightIcon, CheckIcon } from '@phosphor-icons/react/ssr'
import { buildMetadata } from '@/lib/seo/metadata'
import JsonLd from '@/components/seo/JsonLd'
import { buildSoftwareApplication } from '@/lib/seo/structured-data'
import { buttonVariants } from '@/components/ui/button'
import { HeroBackdrop } from '@/components/world/HeroBackdrop'
import { LucesNavidad } from '@/components/season/LucesNavidad'
import { contactWhatsappUrl } from '@/lib/contact'
import { cn } from '@/lib/utils'
import Reveal from '@/components/site/Reveal'
import { MandaseloAlDueno, Precio, Preguntas, RivalParaComplejos } from './Cierres'
import { Fijos, WhatsappIgual } from './Fijos'
import { PensabaLoMismo, TurnoPerdido } from './TurnoPerdido'
import { AgendaFragment } from './fragments'
import './para-complejos.css'

export const metadata = buildMetadata({
  // La búsqueda adelante y la marca atrás (plan SEO, docs/tecnico/arquitectura.md).
  title: 'Sistema de gestión para complejos de fútbol | TurnoGol',
  titleAbsolute: true,
  description:
    'Cargá tus turnos fijos una vez, que tus jugadores reserven solos desde un link y mirá la caja desde tu casa. Solo fútbol. Probalo 30 días gratis, sin tarjeta.',
  path: '/para-complejos',
})

const WHATSAPP_URL = contactWhatsappUrl('Hola, quiero usar TurnoGol en mi complejo')

function Ctas({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <div className={cn('bz-ctas', className)} style={style}>
      <Link
        href="/para-complejos/armar"
        className={cn(buttonVariants({ variant: 'pill', size: 'pill' }))}
      >
        Probar 30 días gratis
        <ArrowRightIcon aria-hidden />
      </Link>
      <a
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants({ variant: 'pill-glass', size: 'pill' }))}
      >
        <WhatsappIcon className="size-5 shrink-0 text-portal-green" aria-hidden />
        Escribinos por WhatsApp
      </a>
    </div>
  )
}

/**
 * La landing de venta para dueños, y la referencia de cómo habla TurnoGol cuando vende
 * (docs/producto/diseno-y-textos.md, "Textos y voz"). El orden de los bloques es a propósito.
 */
export default function ParaComplejosPage() {
  return (
    <>
      <JsonLd data={buildSoftwareApplication()} />
      <Hero />
      <TurnoPerdido />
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
    </>
  )
}

function Hero() {
  return (
    <div className="bz-stage pc-stage">
      <HeroBackdrop />
      {/* Navidad 2026: la guirnalda, debajo de la cabecera (oculta fuera de fecha). */}
      <LucesNavidad className="top-[calc(66px+env(safe-area-inset-top))] md:top-[74px]" />
      <section className="bz-hero" aria-labelledby="hero-title">
        <p className="bz-eyebrow bz-rise">Hecho solo para complejos de fútbol</p>
        <h1 id="hero-title" className="bz-title pc-title">
          <span className="bz-title__line" style={{ '--l': 0 } as CSSProperties}>
            <span>Juegan en la cancha</span>
          </span>{' '}
          <span className="bz-title__line" style={{ '--l': 1 } as CSSProperties}>
            <em>que contesta primero.</em>
          </span>
        </h1>
        <p className="bz-lead bz-rise" style={{ '--i': 1 } as CSSProperties}>
          Te escribieron a vos y a otras dos. Con TurnoGol reservan solos desde tu link y a vos te
          suena una notificación con el turno ya agendado.
        </p>
        <Ctas className="bz-rise" style={{ '--i': 2 } as CSSProperties} />
        <p className="pc-fine bz-rise" style={{ '--i': 3 } as CSSProperties}>
          30 días gratis, sin tarjeta. Te cargamos los fijos.
        </p>
      </section>
    </div>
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
    <section
      id="features"
      aria-labelledby="noche-title"
      className="bz-sec bz-sec--glow bz-sec--glow-l bz-sec--full"
    >
      <div className="bz-wrap">
        <Reveal className="bz-head">
          <h2 id="noche-title" className="bz-h2">
            Tu equipo labura. Vos mirás desde tu casa.
          </h2>
          <p className="bz-lead2">
            Le creás un usuario a cada empleado y cargan todo desde el celular o la compu del
            mostrador. Vos ves cómo viene la noche sin preguntarle a nadie.
          </p>
        </Reveal>
        <Reveal>
          <AgendaFragment />
        </Reveal>
        <ul className="bz-feats">
          {CHIPS.map((label) => (
            <li key={label} className="bz-feat">
              <CheckIcon aria-hidden />
              {label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** TurnoGol Cam todavía no salió: la franja solo anuncia y lleva a su página. */
function Cam() {
  return (
    <section aria-labelledby="cam-title" className="bz-sec">
      <div className="bz-wrap">
        <Reveal className="pc-cam">
          <Image src="/cam/partido.webp" alt="" fill sizes="(width < 1200px) 100vw, 1120px" />
          <div className="pc-cam__t">
            <h2 id="cam-title" className="bz-h2">
              Los videos que te viven pidiendo.
            </h2>
            <p>
              Una cámara fija graba cada turno y tus jugadores se llevan la jugada en el celular.
            </p>
            <Link
              href="/cam"
              className={cn(buttonVariants({ variant: 'pill-glass', size: 'pill' }), 'pc-cam__go')}
            >
              Ver TurnoGol Cam
              <ArrowRightIcon aria-hidden />
            </Link>
            <p className="pc-cam__soon">Próximamente</p>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

function Cierre() {
  return (
    <section aria-labelledby="cierre-title" className="bz-sec">
      <div className="bz-wrap">
        <Reveal className="bz-cta glass-painted">
          <div>
            <h2 id="cierre-title" className="bz-h2">
              El próximo que te escriba, que reserve solo.
            </h2>
            <p className="bz-lead2">
              Probalo 30 días gratis, sin tarjeta. Mandanos una foto de tu cuaderno y te lo dejamos
              cargado.
            </p>
            <Ctas className="justify-start" style={{ marginTop: 24 }} />
          </div>
        </Reveal>
      </div>
    </section>
  )
}
