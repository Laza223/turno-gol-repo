import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import Image from 'next/image'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import {
  ArrowRightIcon,
  ChartBarIcon,
  CheckIcon,
  GlobeIcon,
  LockIcon,
  RepeatIcon,
  ShieldWarningIcon,
  StorefrontIcon,
  UserGearIcon,
} from '@phosphor-icons/react/ssr'
import { buildMetadata } from '@/lib/seo/metadata'
import JsonLd from '@/components/seo/JsonLd'
import { buildSoftwareApplication } from '@/lib/seo/structured-data'
import { buttonVariants } from '@/components/ui/button'
import { HeroBackdrop } from '@/components/world/HeroBackdrop'
import { LucesNavidad } from '@/components/season/LucesNavidad'
import { contactWhatsappUrl } from '@/lib/contact'
import { cn } from '@/lib/utils'
import Reveal from '@/components/site/Reveal'
import { Escenas } from './Escenas'
import { AgendaFragment } from './fragments'
import './para-complejos.css'

export const metadata = buildMetadata({
  // La búsqueda adelante y la marca atrás (plan SEO, docs/tecnico/arquitectura.md).
  title: 'Sistema de gestión para complejos de fútbol | TurnoGol',
  titleAbsolute: true,
  description: `Turnos, fijos, cobro por equipo y caja con cantina, todo desde el celular. Y si querés, tus jugadores reservan online. Probalo 30 días gratis, sin cargar tarjeta.`,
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
        <WhatsappIcon className="text-portal-green" aria-hidden />
        Escribinos por WhatsApp
      </a>
    </div>
  )
}

export default function ParaComplejosPage() {
  return (
    <>
      <JsonLd data={buildSoftwareApplication()} />
      <Hero />
      <TeSuena />
      <Noche />
      <Cam />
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
        <h1 id="hero-title" className="bz-title">
          <span className="bz-title__line" style={{ '--l': 0 } as CSSProperties}>
            <span>Chau cuaderno,</span>
          </span>{' '}
          <span className="bz-title__line" style={{ '--l': 1 } as CSSProperties}>
            <em>chau WhatsApp.</em>
          </span>
        </h1>
        <p className="bz-lead bz-rise" style={{ '--i': 1 } as CSSProperties}>
          Turnos, cobros y caja de tu complejo, en el celular.
        </p>
        <Ctas className="bz-rise" style={{ '--i': 2 } as CSSProperties} />
        <p className="pc-fine bz-rise" style={{ '--i': 3 } as CSSProperties}>
          30 días de prueba gratis. No te pedimos tarjeta.
        </p>
        {/* Prueba de 30 días sin plan gratis (docs/producto/plan-y-suscripcion.md). */}
        <p className="pc-fine bz-rise" style={{ '--i': 3 } as CSSProperties}>
          Y aparecés donde los jugadores de tu zona buscan cancha.{' '}
          <Link href="/precios">Ver los planes</Link>
        </p>
      </section>
    </div>
  )
}

const CHIPS = [
  { icon: RepeatIcon, label: 'Turnos fijos' },
  { icon: StorefrontIcon, label: 'Cantina con stock' },
  { icon: LockIcon, label: 'Cierre de caja' },
  { icon: UserGearIcon, label: 'Usuario para tu encargado' },
  { icon: ChartBarIcon, label: 'Estadísticas del mes' },
  { icon: ShieldWarningIcon, label: 'Freno al que reserva y no viene' },
  { icon: GlobeIcon, label: 'Seña online, si querés' },
]

function TeSuena() {
  return (
    <section aria-labelledby="suena-title" className="bz-sec bz-sec--glow bz-sec--full">
      <div className="bz-wrap">
        <Reveal className="bz-head">
          <h2 id="suena-title" className="bz-h2">
            ¿Te suena?
          </h2>
        </Reveal>
        <Escenas />
      </div>
    </section>
  )
}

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
            Así se ve la noche de tu complejo.
          </h2>
          <p className="bz-lead2">En la PC del mostrador o en tu celular. Sin instalar nada.</p>
        </Reveal>
        <Reveal>
          <AgendaFragment />
        </Reveal>
        <ul className="bz-feats">
          {CHIPS.map(({ label }) => (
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
              Y pronto, los partidos grabados.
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
              Probalo 30 días gratis en tu complejo.
            </h2>
            <p className="bz-lead2">
              No te pedimos tarjeta. Mandanos una foto de tu cuaderno y te lo dejamos cargado.
            </p>
            <Ctas className="justify-start" style={{ marginTop: 24 }} />
          </div>
          <Link
            href="/precios"
            className={cn(buttonVariants({ variant: 'pill-link', size: 'pill-sm' }))}
          >
            Ver precios
            <ArrowRightIcon aria-hidden />
          </Link>
        </Reveal>
      </div>
    </section>
  )
}
