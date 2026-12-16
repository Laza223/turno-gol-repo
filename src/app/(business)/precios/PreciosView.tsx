import type { CSSProperties, ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRightIcon, CaretDownIcon, CheckIcon } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import Reveal from '@/components/site/Reveal'
import CalculadoraClavo from './CalculadoraClavo'
import PlanSelector from './PlanSelector'
import {
  courtCountListPricesCents,
  monthlyListAmount,
  type PricingParams,
} from '@/modules/billing/pricing'
import { contactWhatsappUrl } from '@/lib/contact'
import JsonLd from '@/components/seo/JsonLd'
import { buildSoftwareApplication } from '@/lib/seo/structured-data'
import './precios.css'

const HERO_CHIPS = [
  '30 días de prueba gratis, sin tarjeta',
  'Pago mensual o anual con descuento',
  'Sin comisión por reserva',
]

/** Solo features que existen en el producto (regla GTM: nada que no esté construido). */
const INCLUDED = [
  'Reservas online 24/7 con tu link propio, sin que el jugador baje ninguna app',
  'Grilla en vivo desde el celular',
  'Te llega un mail con cada reserva online',
  'Caja de la noche con turnos, cantina con stock y gastos, separada por forma de pago',
  'Abonados y fijos que se repiten solos, con control de pagos',
  'Ficha de cada jugador: historial, stats y ausencias',
  'Estadísticas de ocupación y facturación',
  'Usuarios para tu equipo, sin límite',
  'Tus datos exportables cuando quieras',
  'Soporte directo por WhatsApp, no un 0800',
  'El que reserva online y no viene, si reincide, queda 14 días sin poder reservarte',
  'Si querés, seña online (viene apagada): la prendés vos y lo que cobrás va directo a vos',
]

const STEPS = [
  {
    n: '01',
    t: 'Probalo 30 días gratis',
    d: 'Sin tarjeta. Cargás canchas, horarios y precios desde el celular, y si te trabás, mandanos una foto de tu cuaderno y te lo dejamos andando.',
  },
  {
    n: '02',
    t: 'Compartí tu link',
    d: 'Tus clientes reservan solos a cualquier hora y el turno aparece en tu grilla, sin esperar que les contesten por WhatsApp.',
  },
  {
    n: '03',
    t: 'Elegís tu plan al terminar la prueba',
    d: 'Pasados los 30 días elegís pago mensual o anual según la cantidad de canchas de tu complejo. Si no te sirve, lo dejás sin compromiso.',
  },
]

const FAQ = [
  {
    q: '¿Mis clientes tienen que bajarse una app?',
    a: 'No. Reservan desde un link que abre una página, como ver un menú por QR. Tus fijos y los de siempre siguen igual: los cargás vos o tu encargado en dos toques. El link es para el que te escribe a las 11 de la noche preguntando si tenés cancha.',
  },
  {
    q: '¿Tengo que cobrar seña?',
    a: 'No. Viene apagada y TurnoGol funciona igual: reservas, grilla y caja. Si algún día querés, la prendés y elegís el porcentaje.',
  },
  {
    q: '¿Qué pasa con mis fijos de toda la vida?',
    a: 'Se cargan una vez y se repiten solos todas las semanas. Ves quién pagó y quién debe, y nadie pierde su horario. El cobro lo registrás vos cuando te pagan, como siempre.',
  },
  {
    q: '¿Cómo se cobra el abono?',
    a: 'El importe depende de cuántas canchas tenés. Podés pagar mes a mes o adelantar los 12 meses con descuento. TurnoGol no cobra comisión por reserva.',
  },
  {
    q: '¿Me hace la factura? ¿Sirve para ARCA (ex AFIP)?',
    a: 'No, facturación fiscal no hace. Eso sigue con tu contador, como hoy. Lo que te da es el control interno: cuánto entró, cuánto salió y por dónde.',
  },
  {
    q: '¿Qué pasa con mis datos si dejo de usarlo?',
    a: 'Tus datos son tuyos y los exportás cuando quieras. La plata nunca pasa por nosotros: lo que cobrás va directo a vos. Si algún día dejás de usar TurnoGol, tu plata y tus clientes siguen siendo tuyos.',
  },
  {
    q: '¿Qué incluye la prueba de 30 días?',
    a: 'Incluye todo desde el primer día: reservas online con tu link, turnos fijos que se repiten solos, caja con cantina y usuarios para tu equipo. Como no te pedimos tarjeta para empezar, no hay ningún cobro sorpresa.',
  },
  {
    q: '¿Qué pasa cuando terminan los 30 días gratis?',
    a: 'Elegís si seguís con el abono mensual o anual según cuántas canchas tenés. Si decidís no seguir, lo dejás sin cargo y podés exportar lo que cargaste.',
  },
]

const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map(({ q, a }) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a },
  })),
}

export function PreciosView({ pricing }: { pricing: PricingParams | null }) {
  return (
    <>
      <JsonLd
        data={[
          faqJsonLd,
          // El rango solo si lo que muestra la página es la lista por cantidad de canchas.
          buildSoftwareApplication(
            pricing?.byCourtCount && !pricing.quotedCourtCount
              ? courtCountListPricesCents()
              : undefined,
          ),
        ]}
      />
      <Hero />
      <Planes pricing={pricing} />
      <CuentaDelClavo pricing={pricing} />
      <TodoIncluido />
      <RiesgoCero />
      <Faq />
      <FinalCta />
    </>
  )
}

/** Cabecera de cada sección: eyebrow en verde de lugar, título y, si hay, la bajada. */
function SectionHead({ eyebrow, title, lead }: { eyebrow: string; title: string; lead?: string }) {
  return (
    <Reveal>
      <div className="bz-head">
        <p className="bz-eyebrow">{eyebrow}</p>
        <h2 className="bz-h2">{title}</h2>
        {lead && <p className="bz-lead2">{lead}</p>}
      </div>
    </Reveal>
  )
}

function Section({ children, wide = true }: { children: ReactNode; wide?: boolean }) {
  return (
    <section className="bz-sec">
      <div className={wide ? 'bz-wrap' : 'bz-wrap bz-wrap--m'}>{children}</div>
    </section>
  )
}

function Hero() {
  return (
    <section className="bz-hero bz-hero--short">
      <p className="bz-eyebrow bz-rise">Precios claros</p>
      <h1 className="bz-title">
        <span className="bz-title__line" style={{ '--l': 0 } as CSSProperties}>
          <span>Un precio para</span>
        </span>{' '}
        <span className="bz-title__line" style={{ '--l': 1 } as CSSProperties}>
          <em>tu complejo.</em>
        </span>
      </h1>
      <p className="bz-lead bz-rise" style={{ '--i': 1 } as CSSProperties}>
        El importe depende de cuántas canchas tenés.{' '}
        <strong>Sin comisión por reserva y sin sorpresas.</strong> Probalo 30 días gratis, sin
        tarjeta.
      </p>
      <ul className="bz-feats bz-rise justify-center" style={{ '--i': 2 } as CSSProperties}>
        {HERO_CHIPS.map((t) => (
          <li key={t} className="bz-feat">
            <CheckIcon aria-hidden />
            {t}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Planes({ pricing }: { pricing: PricingParams | null }) {
  return (
    <section className="bz-sec">
      <div className="bz-wrap">
        <Reveal>
          {pricing ? (
            <PlanSelector pricing={pricing} />
          ) : (
            <a
              href={contactWhatsappUrl('Hola, quiero consultar el precio de TurnoGol.')}
              className={buttonVariants({ variant: 'pill', size: 'pill' })}
            >
              Consultar por WhatsApp
            </a>
          )}
        </Reveal>
      </div>
    </section>
  )
}

function CuentaDelClavo({ pricing }: { pricing: PricingParams | null }) {
  return (
    <Section>
      <SectionHead
        eyebrow="Hacé tu cuenta"
        title="¿Cuánto te cuesta el que no viene?"
        lead="Con tus números, no con los nuestros."
      />
      <Reveal delay={80}>
        {pricing && <CalculadoraClavo monthlyCents={monthlyListAmount(1, pricing)} />}
      </Reveal>
    </Section>
  )
}

function TodoIncluido() {
  return (
    <Section>
      <SectionHead
        eyebrow="Sin letra chica"
        title="Qué incluye TurnoGol."
        lead="Para todas tus canchas. Pagás según la cantidad de canchas de tu complejo."
      />
      <Reveal>
        <div className="glass-painted rounded-[32px] p-6 sm:p-8">
          <ul className="bz-ticks pr-ticks2">
            {INCLUDED.map((item) => (
              <li key={item}>
                <CheckIcon aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </Section>
  )
}

function RiesgoCero() {
  return (
    <Section>
      <SectionHead eyebrow="Riesgo cero" title="Probalo 30 días sin compromiso." />
      <Reveal>
        <ol className="pr-trio">
          {STEPS.map((step) => (
            <li key={step.n} className="glass-painted">
              <i>{step.n}</i>
              <h3>{step.t}</h3>
              <p>{step.d}</p>
            </li>
          ))}
        </ol>
      </Reveal>
    </Section>
  )
}

function Faq() {
  return (
    <Section wide={false}>
      <SectionHead
        eyebrow="Preguntas frecuentes"
        title="Lo que preguntan todos antes de arrancar."
      />
      <div className="pr-faq">
        {FAQ.map(({ q, a }, i) => (
          <Reveal key={q} delay={Math.min(i * 50, 250)}>
            <details className="pr-qa glass-painted">
              <summary>
                {q}
                <CaretDownIcon aria-hidden />
              </summary>
              <p>{a}</p>
            </details>
          </Reveal>
        ))}
      </div>
    </Section>
  )
}

function FinalCta() {
  return (
    <Section>
      <Reveal>
        <div className="bz-cta glass-painted">
          <div>
            <h2 className="bz-h2">Probalo 30 días gratis</h2>
            <p className="bz-lead2">
              Cargás tus canchas y tenés la grilla andando y el link de reservas listo para mandar
              por WhatsApp. Si no te sirve, lo dejás y no pasó nada.
            </p>
            <p className="bz-fine">
              No te pedimos tarjeta · Lo dejás cuando quieras · Tus datos son tuyos
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href="/para-complejos/armar"
              className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'whitespace-nowrap')}
            >
              Probar 30 días gratis
              <ArrowRightIcon aria-hidden />
            </Link>
            <Link
              href="/para-complejos"
              className={cn(
                buttonVariants({ variant: 'pill-glass', size: 'pill' }),
                'whitespace-nowrap',
              )}
            >
              Ver cómo funciona
            </Link>
          </div>
        </div>
      </Reveal>
    </Section>
  )
}
