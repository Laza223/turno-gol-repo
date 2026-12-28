import Image from 'next/image'
import Link from 'next/link'
import {
  ArrowRightIcon,
  CalendarCheckIcon,
  ChartBarIcon,
  ClockClockwiseIcon,
  LinkSimpleIcon,
  MoneyIcon,
  PlusIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import JsonLd from '@/components/seo/JsonLd'
import { contactWhatsappUrl } from '@/lib/contact'
import { buildSoftwareApplication } from '@/lib/seo/structured-data'
import { courtCountListPricesCents, type PricingParams } from '@/modules/billing/pricing'
import { NO_SHOW_SOFTBAN_DAYS, NO_SHOW_STRIKE_WINDOW_DAYS } from '@/shared/constants'
import CalculadoraClavo from './CalculadoraClavo'
import PlanSelector from './PlanSelector'
import { StartTrialLink } from '../_components/StartTrialLink'
import './precios.css'

const FEATURES = [
  {
    icon: LinkSimpleIcon,
    title: 'Reservas online',
    detail: 'Tus clientes ven los horarios libres y reservan desde tu link, sin descargar una app.',
  },
  {
    icon: ClockClockwiseIcon,
    title: 'Turnos fijos',
    detail: 'Cargá el turno una vez y se repite cada semana. Ves quién pagó y cuánto falta cobrar.',
  },
  {
    icon: MoneyIcon,
    title: 'Caja y cantina',
    detail:
      'Controlá las ventas, el stock y los gastos. En Caja ves cuánto cobraste cada día por cada medio de pago.',
  },
  {
    icon: CalendarCheckIcon,
    title: 'Agenda y señas',
    detail:
      'Seguí las reservas desde el celular. Si querés pedir una seña online, elegís el porcentaje.',
  },
  {
    icon: ChartBarIcon,
    title: 'Ocupación e ingresos',
    detail: 'Consultá los horarios más pedidos y cuánto ingresó por cada cancha en el mes.',
  },
  {
    icon: UsersThreeIcon,
    title: 'Usuarios ilimitados',
    detail: 'Cada integrante de tu equipo entra con su cuenta y ve la misma agenda actualizada.',
  },
]

const FAQ = [
  {
    q: '¿Qué pasa al terminar la prueba?',
    a: 'Durante la prueba tenés acceso a todas las funciones del plan. Si activás el abono, seguís con los turnos y datos que cargaste. Si no lo activás, tu cuenta queda con acceso limitado y no pagás nada.',
  },
  {
    q: '¿Cómo cuento una cancha divisible?',
    a: 'Contá cuántos partidos se pueden jugar al mismo tiempo. Si una cancha grande se divide en dos de fútbol 5, contá dos canchas.',
  },
  {
    q: '¿Cómo se paga el abono anual?',
    a: 'Pagás los 12 meses juntos, en un solo pago. Al elegir la opción anual podés ver el total y cuánto te ahorrás frente a pagar mes a mes.',
  },
  {
    q: '¿Puedo tomar reservas por WhatsApp?',
    a: 'Sí. Anotás esos turnos en la agenda y los horarios dejan de aparecer como disponibles en tu link de reservas. También recibís un mail por cada reserva online.',
  },
  {
    q: '¿Qué pasa si un equipo no se presenta?',
    a: `Si registrás dos ausencias del mismo jugador en ${NO_SHOW_STRIKE_WINDOW_DAYS} días, no puede reservar online en tu complejo durante ${NO_SHOW_SOFTBAN_DAYS} días. También podés pedir una seña al reservar. El dinero va directo a tu cuenta.`,
    calculator: true,
  },
  {
    q: '¿TurnoGol emite facturas para ARCA?',
    a: 'No. La caja te permite llevar el control interno de ingresos y gastos. Para emitir facturas fiscales, seguís usando tu sistema habitual.',
  },
  {
    q: '¿Puedo exportar mis datos?',
    a: 'Sí. Podés descargar un archivo CSV con los movimientos de caja del período que elijas, incluso durante la prueba.',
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
  const legacy = pricing && !pricing.byCourtCount
  return (
    <div className="pricing">
      <JsonLd
        data={[
          faqJsonLd,
          buildSoftwareApplication(
            pricing?.byCourtCount && !pricing.quotedCourtCount
              ? courtCountListPricesCents()
              : undefined,
          ),
        ]}
      />
      <section className="pr-hero" aria-labelledby="pricing-title">
        <div className={legacy ? 'pr-wrap' : 'pr-wrap pr-intro'}>
          <div className="pr-pitch">
            <p className="pr-eyebrow">Precios para complejos</p>
            <h1 id="pricing-title">
              Más reservas, <span>mismo abono.</span>
            </h1>
            <p className="pr-sub">
              Pagás según cuántas canchas tenés. <strong>No cobramos comisión por reserva.</strong>
            </p>
            {!legacy && (
              <Image
                src="/precios-cancha.webp"
                alt=""
                width={1220}
                height={508}
                unoptimized
                loading="eager"
              />
            )}
          </div>
          {pricing && !pricing.quotedCourtCount ? (
            <PlanSelector pricing={pricing} />
          ) : (
            <div className="pr-box pr-request">
              <h2>Consultá el precio para tu complejo</h2>
              <p>Decinos cuántas canchas tenés y te pasamos el valor del abono por WhatsApp.</p>
              <a
                href={contactWhatsappUrl('Hola, quiero consultar el precio de TurnoGol.')}
                className="pr-button"
              >
                <WhatsappIcon aria-hidden /> Consultar por WhatsApp
              </a>
              <StartTrialLink source="precios" className="pr-link">
                Probar 30 días gratis
              </StartTrialLink>
            </div>
          )}
        </div>
      </section>

      <section className="pr-wrap pr-included" aria-labelledby="included-title">
        <div className="pr-heading">
          <h2 id="included-title">
            {legacy ? '¿Qué incluyen los planes?' : '¿Qué incluye el plan?'}
          </h2>
          <Link className="pr-link" href="/para-complejos#features">
            Ver cómo funciona <ArrowRightIcon aria-hidden />
          </Link>
        </div>
        <ul className="pr-benefits">
          {FEATURES.map(({ icon: Icon, title, detail }) => (
            <li key={title}>
              <Icon weight="duotone" aria-hidden />
              <h3>{title}</h3>
              <p>{detail}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="pr-wrap pr-questions" aria-labelledby="faq-title">
        <div>
          <h2 id="faq-title">Preguntas frecuentes</h2>
          <p>¿Te quedó alguna duda?</p>
          <a
            href={contactWhatsappUrl('Hola, tengo una consulta sobre los precios de TurnoGol.')}
            className="pr-link"
          >
            <WhatsappIcon aria-hidden /> Escribinos por WhatsApp
          </a>
        </div>
        <div>
          {FAQ.map(({ q, a, calculator }) => (
            <details key={q} className="pr-qa">
              <summary>
                {q} <PlusIcon aria-hidden />
              </summary>
              <p>{a}</p>
              {calculator && <CalculadoraClavo />}
            </details>
          ))}
        </div>
      </section>

      <section className="pr-wrap pr-end">
        <div>
          <h2>¿Ya tenés turnos anotados?</h2>
          <p>
            <a
              href={contactWhatsappUrl(
                'Hola, quiero probar TurnoGol. ¿Me ayudan a cargar los turnos de mi agenda?',
              )}
            >
              Mandanos una foto de tu agenda por WhatsApp
            </a>{' '}
            y te ayudamos a cargarlos en TurnoGol.
          </p>
        </div>
        <StartTrialLink source="precios" className="pr-button">
          Probar 30 días gratis <ArrowRightIcon aria-hidden />
        </StartTrialLink>
      </section>
    </div>
  )
}
