'use client'

import { useState } from 'react'
import { ArrowRightIcon, CheckCircleIcon, CheckIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { usePointerGlow } from '@/components/world/use-pointer-glow'
import { formatArs } from '@/lib/format'
import { cn } from '@/lib/utils'
import { badgeVariants } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { GLASS_INPUT } from '@/components/world/portal-auth-styles'
import {
  buildPriceBreakdown,
  MAX_CATALOG_COURTS,
  PLUS_LIST_MONTHLY_CENTS,
  type PricingParams,
} from '@/modules/billing/pricing'
import { contactWhatsappUrl } from '@/lib/contact'
import { SUPPORT_WHATSAPP_URL } from '@/shared/constants'
import { StartTrialLink } from '../_components/StartTrialLink'
import {
  annualSavings,
  planForCourts,
  UNIFORM_PRICING,
  type BillingCycle,
  type PlanCard,
} from './plans-data'
import './precios.css'

/** Accesos rápidos; el campo permite cualquier cantidad exacta. */
const COURT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8] as const

const GLASS_TAG = badgeVariants({ variant: 'glass' })

const CYCLE_OPTIONS = [
  { value: 'monthly', label: 'Mensual' },
  {
    value: 'annual',
    // Un solo hijo: el control de vidrio pone cada opción en una grilla.
    label: (
      <span className="inline-flex items-center gap-2">
        Anual
        <span className={GLASS_TAG}>−10%</span>
      </span>
    ),
  },
] as const

/** Conserva los dos planes del catálogo anterior para las instalaciones que todavía lo usan. */
export default function PlanSelector({ pricing = UNIFORM_PRICING }: { pricing?: PricingParams }) {
  return pricing.byCourtCount ? (
    <CourtCountOffer pricing={pricing} />
  ) : (
    <LegacyPlanSelector pricing={pricing} />
  )
}

function CourtCountOffer({ pricing }: { pricing: PricingParams }) {
  const [courts, setCourts] = useState(1)
  const [cycle, setCycle] = useState<BillingCycle>('monthly')
  const annual = cycle === 'annual'
  const total =
    courts > MAX_CATALOG_COURTS
      ? null
      : buildPriceBreakdown({ ...pricing, billedCourts: courts, cycle, plusMonthlyCents: 0 })
  const count = courts === 1 ? '1 cancha' : `${courts} canchas`
  const price = total ? formatArs(total.chargePerCycleCents) : null
  const period = annual ? 'año' : 'mes'
  const message = total
    ? `Hola, tengo ${count} y vi el abono de ${price} por ${period}. ¿Me cuentan cómo funciona?`
    : 'Hola, quiero cotizar TurnoGol para un complejo de 8 canchas o más.'

  return (
    <div className="pr-box">
      <div role="group" aria-labelledby="court-count-offer" aria-describedby="court-count-hint">
        <p id="court-count-offer" className="pr-label">
          ¿Cuántas canchas tenés?
        </p>
        <p id="court-count-hint">Contá cuántos partidos pueden jugarse a la vez.</p>
        <div className="pr-count">
          {COURT_OPTIONS.map((n) => (
            <button key={n} type="button" aria-pressed={n === courts} onClick={() => setCourts(n)}>
              {n === MAX_CATALOG_COURTS + 1 ? '8+' : n}
            </button>
          ))}
        </div>
      </div>
      {total && (
        <fieldset className="pr-period">
          <legend className="pr-label">¿Cómo querés pagar?</legend>
          <div>
            {(['monthly', 'annual'] as const).map((option) => (
              <label key={option}>
                <Input
                  className="sr-only"
                  type="radio"
                  name="billing-cycle"
                  value={option}
                  checked={cycle === option}
                  onChange={() => setCycle(option)}
                />
                {option === 'monthly' ? 'Mensual' : 'Anual'}
                {option === 'annual' && pricing.annualDiscountBps > 0 && (
                  <span>−{pricing.annualDiscountBps / 100}%</span>
                )}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="pr-result" aria-live="polite" aria-atomic="true">
        {total ? (
          <>
            <p>Total para {count}</p>
            <p className="pr-amount">
              {price} <span>ARS por {period}</span>
            </p>
            <p>Precio final.</p>
            {annual && (
              <p className="pr-saving">
                Un solo pago. Equivale a {formatArs(total.monthlyEffectiveCents)} por mes.{' '}
                {total.annualSavingsCents > 0 && (
                  <strong>Ahorrás {formatArs(total.annualSavingsCents)} al año.</strong>
                )}
              </p>
            )}
          </>
        ) : (
          <>
            <h2>Precio a medida</h2>
            <p>Para 8 canchas o más, te pasamos una cotización por WhatsApp.</p>
          </>
        )}
      </div>
      {total ? (
        <>
          <StartTrialLink
            courts={String(courts) as '1' | '2' | '3' | '4' | '5' | '6' | '7'}
            source="precios"
            className="pr-button"
          >
            Probar 30 días gratis <ArrowRightIcon aria-hidden />
          </StartTrialLink>
          <p className="pr-terms">Vos decidís si seguís.</p>
          <a href={contactWhatsappUrl(message)} className="pr-link">
            <WhatsappIcon aria-hidden /> Consultar por WhatsApp
          </a>
        </>
      ) : (
        <>
          <a href={contactWhatsappUrl(message)} className="pr-button">
            <WhatsappIcon aria-hidden /> Pedir cotización
          </a>
          <StartTrialLink courts="8+" source="precios" className="pr-link">
            Probar 30 días gratis
          </StartTrialLink>
        </>
      )}
    </div>
  )
}

function LegacyPlanSelector({ pricing }: { pricing: PricingParams }) {
  const [courts, setCourts] = useState(3)
  const [courtInput, setCourtInput] = useState('3')
  const [cycle, setCycle] = useState<BillingCycle>('monthly')
  const active = planForCourts(courts, pricing)

  return (
    <div>
      {/* Controles */}
      <div className="pr-controls">
        <span id="courts-label" className="text-[15px] font-semibold text-portal-slot-ink">
          ¿Cuántas canchas tenés?
        </span>
        <div
          role="radiogroup"
          aria-labelledby="courts-label"
          className="flex flex-wrap justify-center gap-2"
        >
          {COURT_OPTIONS.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={courts === n}
              onClick={() => {
                setCourts(n)
                setCourtInput(String(n))
              }}
              className={cn(
                buttonVariants({ variant: 'pill-chip', size: 'pill-icon' }),
                'text-base tabular-nums',
              )}
            >
              {n}
            </button>
          ))}
        </div>
        <Input
          type="number"
          min={1}
          step={1}
          value={courtInput}
          aria-label="Cantidad exacta de canchas"
          onChange={(event) => {
            setCourtInput(event.target.value)
            const count = event.target.valueAsNumber
            if (Number.isInteger(count) && count >= 1) setCourts(count)
          }}
          className={cn(GLASS_INPUT, 'h-11 w-32 rounded-full text-center md:h-11')}
        />

        <SegmentedControl
          variant="glass"
          aria-label="Ciclo de facturación"
          className="w-[min(100%,340px)]"
          value={cycle}
          onValueChange={setCycle}
          options={CYCLE_OPTIONS}
        />

        {/* Anuncio del plan resultante (refuerzo + screen readers) */}
        <p aria-live="polite" className="text-center text-[15px] text-portal-muted">
          Precios finales para {courts} {courts === 1 ? 'cancha' : 'canchas'}.
        </p>
      </div>

      {/* Cards: Completo primero (es el que se vende). */}
      <div className="pr-plans">
        <PlanCardView plan={active} cycle={cycle} />
        <WhatsappCardView plan={active} cycle={cycle} />
      </div>

      <div className="mt-8 flex justify-center">
        <p className="glass-painted inline-flex max-w-[680px] items-center gap-3 rounded-3xl px-5 py-4 text-[15px] leading-snug text-portal-muted">
          <CheckCircleIcon className="h-5 w-5 shrink-0 text-portal-green" aria-hidden />
          <span>
            <span className="font-semibold text-portal-ink">Probalo 30 días gratis.</span> Después
            elegís Completo según tus canchas, con todo lo que ya cargaste.
          </span>
        </p>
      </div>
    </div>
  )
}

function FeatureList({ items }: { items: readonly string[] }) {
  return (
    <ul className="bz-ticks">
      {items.map((item) => (
        <li key={item}>
          <CheckIcon aria-hidden />
          {item}
        </li>
      ))}
    </ul>
  )
}

const FULL_FEATURES = [
  'Anotás quién pagó y ves lo que falta cobrar',
  'Cargás el fijo una vez y aparece solo en tu grilla todas las semanas',
  'Caja de la noche, cantina y jugadores',
  'Tu encargado entra con su usuario',
  'Estadísticas y soporte por WhatsApp',
] as const

const CTA_FULL = 'w-full whitespace-nowrap'

/** Precio grande: el nodo se vuelve a montar con cada monto (`key`) y entra por reemplazo. */
function Price({ value }: { value: string }) {
  return (
    <div className="pr-plan__p">
      <span key={value} className="pr-swap">
        {value}
      </span>
      <small>/mes</small>
    </div>
  )
}

function WhatsappCardView({
  plan,
  cycle,
  className,
}: {
  plan: PlanCard
  cycle: BillingCycle
  className?: string
}) {
  const monthly = cycle === 'monthly'
  const glow = usePointerGlow<HTMLDivElement>()
  return (
    <div ref={glow} className={cn('pr-plan glass-painted glow-follow', className)}>
      <div className="pr-plan__n">
        <h2>Completo + WhatsApp</h2>
      </div>
      <div className="grid gap-2">
        {monthly ? (
          <Price value={formatArs(plan.priceMonthly + PLUS_LIST_MONTHLY_CENTS)} />
        ) : (
          <div className="pr-swap text-xl font-bold">
            Completo + {formatArs(PLUS_LIST_MONTHLY_CENTS)}/mes
          </div>
        )}
        <div className="pr-small">
          {formatArs(PLUS_LIST_MONTHLY_CENTS)} más por mes, tengas las canchas que tengas
        </div>
      </div>
      <FeatureList
        items={[
          'Todo lo de Completo',
          'Un asistente atiende tu WhatsApp y toma reservas a cualquier hora',
          'Responde con tus horarios y precios reales',
        ]}
      />
      <div className="grid gap-3">
        <a
          href={SUPPORT_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: 'pill-glass', size: 'pill' }), CTA_FULL)}
        >
          Escribinos
        </a>
        <p className="pr-note">Lo sumás cuando quieras</p>
      </div>
    </div>
  )
}

function PlanCardView({
  plan,
  cycle,
  className,
}: {
  plan: PlanCard
  cycle: BillingCycle
  className?: string
}) {
  const annual = cycle === 'annual'
  const price = annual ? plan.priceAnnual : plan.priceMonthly
  const glow = usePointerGlow<HTMLDivElement>()

  return (
    <div ref={glow} className={cn('pr-plan pr-plan--top glass-painted glow-follow', className)}>
      <div className="pr-plan__n">
        <h2>Completo</h2>
      </div>
      <span className={cn(GLASS_TAG, 'absolute top-6 right-6')}>Recomendado</span>
      <div className="pr-small -mt-2">{plan.rangeLabel}</div>

      {annual ? (
        <div className="grid gap-2">
          <div className="pr-small">
            <s>{formatArs(plan.priceMonthly)}/mes</s>
          </div>
          <Price value={formatArs(price)} />
          <div className="pr-small">
            Total:{' '}
            <span className="font-semibold text-portal-ink">
              {formatArs(plan.priceAnnual * 12)}
            </span>{' '}
            /año (pago único)
          </div>
          <div className="text-[15px] font-semibold text-portal-slot-ink">
            Ahorrás {formatArs(annualSavings(plan))} al año
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          <Price value={formatArs(price)} />
          <div className="pr-small">Facturación mensual</div>
        </div>
      )}

      <FeatureList items={FULL_FEATURES} />

      <div className="grid gap-3">
        <StartTrialLink
          source="precios"
          className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), CTA_FULL)}
        >
          Probar 30 días gratis
          <ArrowRightIcon aria-hidden />
        </StartTrialLink>
      </div>
    </div>
  )
}
