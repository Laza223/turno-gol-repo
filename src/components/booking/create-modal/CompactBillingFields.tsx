'use client'

import { useState, type ReactNode } from 'react'
import { buttonVariants } from '@/components/ui/button'
import { PaymentMethodChips } from '@/components/ui/payment-method-chips'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { listUpcomingYearMonths } from '@/lib/month-bounds'
import type { MethodKey } from '@/lib/payment-method'
import { cn } from '@/lib/utils'
import type { AbonadoBillingMode } from '@/modules/settlements/settlement.types'
import { useAbonadoBilling, type InitialSettlementMode } from './AbonadoBillingFields'
import { ChargeToggle } from './ChargeSection'
import { PriceLine } from './PriceLine'
import { METHOD_ROW, selectClass, tickChip } from './styles'

const BILLING_MODES: Array<{ value: AbonadoBillingMode; label: string }> = [
  { value: 'per_session', label: 'Por cada turno' },
  { value: 'monthly', label: 'Por mes' },
  { value: 'pack', label: 'Pack de turnos' },
]

const PACK_PRESETS = [4, 8] as const

type Props = {
  idPrefix: string
  billingMode: AbonadoBillingMode
  onBillingModeChange: (next: AbonadoBillingMode) => void
  /** Precio por turno escrito a mano (`null` = el de la grilla). */
  pricePerSessionCents: number | null
  suggestedPriceCents: number | null
  priceEditing: boolean
  onPriceEditingChange: (editing: boolean) => void
  onPricePerSessionChange: (cents: number | null) => void
  /** Precio del mes o total del pack. */
  agreedAmountCents: number | null
  onAgreedAmountChange: (cents: number | null) => void
  initialSettlement: InitialSettlementMode
  onInitialSettlementChange: (next: InitialSettlementMode) => void
  packCredits: number
  onPackCreditsChange: (n: number) => void
  month: string
  onMonthChange: (ym: string) => void
  baseYearMonth: string
  method: MethodKey
  onMethodChange: (m: MethodKey) => void
  /** El mes puede valer $ 0 (escuelita que no paga la cancha). */
  allowFreeMonthly?: boolean
  /** Evento semanal "Sin costo": no hay precio por turno que mostrar. */
  perSessionPriceVisible?: boolean
  /** Link extra en el renglón del precio por turno ("Sin costo" en el evento semanal). */
  perSessionExtra?: ReactNode
  /** Lo que va en lugar del precio por turno cuando no se muestra ("Sin costo · Ponerle precio"). */
  perSessionFallback?: ReactNode
}

/**
 * "Cómo paga" en la Nueva reserva (decisión del dueño, 2026-12-06): las mismas reglas que
 * `/abonados/nuevo` (`useAbonadoBilling`), en el lenguaje de Caja Rápida. El monto va en una línea
 * con "Cambiar"; el mes se cobra recién al tocar "+ Cobrar ahora"; el pack siempre se cobra o se
 * marca pago al crearlo, como hoy. Un solo medio de pago, de un toque.
 */
export function CompactBillingFields({
  idPrefix,
  billingMode,
  onBillingModeChange,
  pricePerSessionCents,
  suggestedPriceCents,
  priceEditing,
  onPriceEditingChange,
  onPricePerSessionChange,
  agreedAmountCents,
  onAgreedAmountChange,
  initialSettlement,
  onInitialSettlementChange,
  packCredits,
  onPackCreditsChange,
  month,
  onMonthChange,
  baseYearMonth,
  method,
  onMethodChange,
  allowFreeMonthly = true,
  perSessionPriceVisible = true,
  perSessionExtra,
  perSessionFallback,
}: Props) {
  const { handleModeChange, handlePackCount, handleAgreedChange, handleInitialSettlement } =
    useAbonadoBilling({
      onBillingModeChange,
      pricePerSessionCents,
      suggestedPriceCents,
      agreedAmountCents,
      onAgreedAmountChange,
      initialSettlement,
      onInitialSettlementChange,
      packCredits,
      onPackCreditsChange,
    })
  const [agreedEditing, setAgreedEditing] = useState(false)
  const [afterPackEditing, setAfterPackEditing] = useState(false)

  const monthOptions = listUpcomingYearMonths(baseYearMonth, 6)
  const monthName = (monthOptions.find((m) => m.value === month)?.label ?? '')
    .split(' ')[0]!
    .toLowerCase()

  const methods = (
    <PaymentMethodChips
      aria-label="Medio de pago"
      value={method}
      onValueChange={onMethodChange}
      dot={false}
      className={METHOD_ROW}
    />
  )

  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl
        className="grid grid-cols-3 gap-1.5"
        aria-label="Cómo paga"
        value={billingMode}
        onValueChange={(next) => {
          handleModeChange(next)
          setAgreedEditing(false)
        }}
        itemClassName={(active) => cn(tickChip(active), 'px-2')}
        options={BILLING_MODES}
      />

      {billingMode === 'per_session' && perSessionPriceVisible && (
        <PriceLine
          inputId={`${idPrefix}-precio`}
          inputLabel="Precio por turno"
          unit="por turno"
          suggestedCents={suggestedPriceCents}
          manualCents={pricePerSessionCents}
          onManualChange={onPricePerSessionChange}
          editing={priceEditing}
          onEditingChange={onPriceEditingChange}
          minCents={1}
          missingHint="Esta cancha no tiene precio cargado para este horario."
          extra={perSessionExtra}
        />
      )}
      {billingMode === 'per_session' && !perSessionPriceVisible && perSessionFallback}

      {billingMode === 'monthly' && (
        <>
          <PriceLine
            inputId={`${idPrefix}-mes-precio`}
            inputLabel="Precio del mes"
            unit="por mes"
            suggestedCents={agreedAmountCents}
            manualCents={null}
            onManualChange={handleAgreedChange}
            editing={agreedEditing}
            onEditingChange={setAgreedEditing}
            minCents={allowFreeMonthly ? 0 : 1}
            aside={
              <ChargeToggle
                open={initialSettlement !== 'later'}
                onOpen={() => handleInitialSettlement('caja')}
                onClose={() => handleInitialSettlement('later')}
              />
            }
          />
          {initialSettlement !== 'later' && (
            <MonthlySettlement
              settlement={initialSettlement}
              onSettlementChange={handleInitialSettlement}
              month={month}
              onMonthChange={onMonthChange}
              monthOptions={monthOptions}
              monthName={monthName}
              methods={methods}
            />
          )}
        </>
      )}

      {billingMode === 'pack' && (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
            <PackCount
              inputId={`${idPrefix}-pack-cantidad`}
              value={packCredits}
              onChange={handlePackCount}
            />
            {/* El total va al lado de la cantidad: se leen juntos ("4 turnos · $ 52.000 el pack").
                Al editarlo, o sin precio cargado, baja a su propio renglón. */}
            <div
              className={
                agreedAmountCents == null || agreedEditing ? 'basis-full' : 'ml-auto min-w-0'
              }
            >
              <PriceLine
                inputId={`${idPrefix}-pack-total`}
                inputLabel="Total del pack"
                unit="el pack"
                suggestedCents={agreedAmountCents}
                manualCents={null}
                onManualChange={handleAgreedChange}
                editing={agreedEditing}
                onEditingChange={setAgreedEditing}
                minCents={initialSettlement === 'caja' ? 1 : 0}
              />
            </div>
          </div>
          <PriceLine
            inputId={`${idPrefix}-pack-unitario`}
            inputLabel="Precio por turno cuando termine el pack"
            prefix="Después del pack"
            unit="por turno"
            compact
            suggestedCents={suggestedPriceCents}
            manualCents={pricePerSessionCents}
            onManualChange={onPricePerSessionChange}
            editing={afterPackEditing}
            onEditingChange={setAfterPackEditing}
            minCents={1}
          />
          <PackSettlement
            settlement={initialSettlement}
            onSettlementChange={handleInitialSettlement}
            packCredits={packCredits}
            methods={methods}
          />
        </>
      )}
    </div>
  )
}

/** Abierto "+ Cobrar ahora" en "Por mes": cobrar el mes o marcarlo pago, el mes que cubre y el medio. */
function MonthlySettlement({
  settlement,
  onSettlementChange,
  month,
  onMonthChange,
  monthOptions,
  monthName,
  methods,
}: {
  settlement: InitialSettlementMode
  onSettlementChange: (next: InitialSettlementMode) => void
  month: string
  onMonthChange: (ym: string) => void
  monthOptions: Array<{ value: string; label: string }>
  monthName: string
  methods: ReactNode
}) {
  const [monthOpen, setMonthOpen] = useState(false)
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <SegmentedControl
          className="flex flex-wrap gap-1.5"
          aria-label="Cómo queda el mes"
          value={settlement}
          onValueChange={onSettlementChange}
          itemClassName={tickChip}
          options={[
            { value: 'caja', label: `Cobrar ${monthName}` },
            { value: 'already_settled', label: 'Ya lo pagó antes' },
          ]}
        />
        {monthOpen ? (
          <select
            aria-label="Mes que cubre"
            value={month}
            onChange={(e) => onMonthChange(e.target.value)}
            className={cn(selectClass, 'ml-auto w-40')}
          >
            {monthOptions.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        ) : (
          <button
            type="button"
            onClick={() => setMonthOpen(true)}
            className={cn(buttonVariants({ variant: 'link', size: 'sm' }), 'ml-auto')}
          >
            Otro mes
          </button>
        )}
      </div>
      {settlement === 'caja' ? (
        methods
      ) : (
        <p className="text-[13px] leading-snug text-muted-foreground">
          Los turnos de {monthName} quedan pagos y no suman plata a Caja hoy.
        </p>
      )}
    </div>
  )
}

/** "4 · 8 · [n] turnos". */
function PackCount({
  inputId,
  value,
  onChange,
}: {
  inputId: string
  value: number
  onChange: (n: number) => void
}) {
  return (
    <div className="flex items-center gap-1.5">
      {PACK_PRESETS.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          onClick={() => onChange(n)}
          className={cn(tickChip(value === n), 'px-3')}
        >
          {n}
        </button>
      ))}
      <input
        id={inputId}
        type="number"
        min={1}
        max={52}
        value={value}
        onChange={(e) => {
          // Mientras lo borran para escribir otro número, no se toca la cantidad.
          const n = e.target.value ? Number(e.target.value) : Number.NaN
          if (Number.isNaN(n)) return
          onChange(n)
        }}
        aria-label="Cantidad de turnos del pack"
        className="h-12 w-14 rounded-lg border border-input bg-card px-2.5 text-center text-base tabular-nums md:h-10 md:text-sm"
      />
      <span className="text-sm text-muted-foreground">turnos</span>
    </div>
  )
}

/** El pack siempre se cobra o se marca pago al crearlo. */
function PackSettlement({
  settlement,
  onSettlementChange,
  packCredits,
  methods,
}: {
  settlement: InitialSettlementMode
  onSettlementChange: (next: InitialSettlementMode) => void
  packCredits: number
  methods: ReactNode
}) {
  return (
    <div className="space-y-2">
      <SegmentedControl
        className="flex flex-wrap gap-1.5"
        aria-label="Cómo queda el pack"
        value={settlement === 'already_settled' ? 'already_settled' : 'caja'}
        onValueChange={(v) => onSettlementChange(v)}
        itemClassName={tickChip}
        options={[
          { value: 'caja', label: 'Cobrar ahora' },
          { value: 'already_settled', label: 'Ya lo pagó antes' },
        ]}
      />
      {settlement === 'already_settled' ? (
        <p className="text-[13px] leading-snug text-muted-foreground">
          Cubre los próximos {packCredits} turnos sin sumar plata a Caja hoy.
        </p>
      ) : (
        methods
      )}
    </div>
  )
}
