'use client'

import { FormField, FormQuestion } from '@/components/ui/form-field'
import { MoneyInput } from '@/components/ui/money-input'
import { IntegerInput } from '@/components/ui/integer-input'
import { choiceChipClass, SegmentedControl } from '@/components/ui/segmented-control'
import {
  SplitPaymentFields,
  newChargeLine,
  type ChargeLine,
} from '@/components/admin/SplitPaymentFields'
import { formatArs } from '@/lib/format'
import { listUpcomingYearMonths } from '@/lib/month-bounds'
import type { AbonadoBillingMode } from '@/modules/settlements/settlement.types'
import { selectClass, threeInARow } from './styles'
import { buttonVariants } from '@/components/ui/button'

export type InitialSettlementMode = 'later' | 'caja' | 'already_settled'

type Props = {
  idPrefix: string
  billingMode: AbonadoBillingMode
  onBillingModeChange: (next: AbonadoBillingMode) => void
  /** Precio por turno (`per_session` y fallback luego del pack). */
  pricePerSessionCents: number | null
  suggestedPriceCents: number | null
  priceEditing: boolean
  onPriceEditingChange: (editing: boolean) => void
  onPricePerSessionChange: (cents: number | null) => void
  /** Monto mensual o total del pack. */
  agreedAmountCents: number | null
  onAgreedAmountChange: (cents: number | null) => void
  /** Si el alta también deja pago/saldado el primer mes o pack. */
  initialSettlement: InitialSettlementMode
  onInitialSettlementChange: (next: InitialSettlementMode) => void
  packCredits: number
  onPackCreditsChange: (n: number) => void
  month: string
  onMonthChange: (ym: string) => void
  baseYearMonth: string
  chargeLines: ChargeLine[]
  onChargeLinesChange: (lines: ChargeLine[]) => void
  /** Para Evento > Cada semana: permite ocultar el costo unitario cuando viene en modo "Sin costo". */
  allowFreeMonthly?: boolean
  /** Mensaje cuando no hay precio sugerido de grilla; pasar `null` para ocultarlo (ej. /abonados/nuevo). */
  emptyPriceHint?: string | null
  /** Etiqueta del campo precio por turno (ej. mantener "Precio por turno (pesos)" en /abonados/nuevo). */
  perSessionLabel?: string
}

const BILLING_MODES: Array<{ value: AbonadoBillingMode; label: string }> = [
  { value: 'per_session', label: 'Por cada turno' },
  { value: 'monthly', label: 'Por mes' },
  { value: 'pack', label: 'Pack de turnos' },
]

const INITIAL_PACK_MODES: Array<{ value: 'caja' | 'already_settled'; label: string }> = [
  { value: 'caja', label: 'Cobrar ahora' },
  { value: 'already_settled', label: 'Ya estaba saldado' },
]

const INITIAL_MONTH_MODES: Array<{ value: InitialSettlementMode; label: string }> = [
  { value: 'later', label: 'Cobrar después' },
  { value: 'caja', label: 'Cobrar ahora' },
  { value: 'already_settled', label: 'Ya estaba saldado' },
]

const PACK_PRESETS = [4, 8] as const

/**
 * Selector unificado de modalidad de pago para Turnos fijos y Eventos semanales:
 * por cada turno, acuerdo mensual (ideal para escuelitas) o pack de N turnos.
 */
export function AbonadoBillingFields({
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
  chargeLines,
  onChargeLinesChange,
  allowFreeMonthly = true,
  emptyPriceHint = 'Esta cancha no tiene precio cargado para este horario.',
  perSessionLabel = 'Precio por turno',
}: Props) {
  const monthOptions = listUpcomingYearMonths(baseYearMonth, 6)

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
      chargeLines,
      onChargeLinesChange,
    })

  // Formularios (2026-12-04): rótulo arriba, ayuda debajo y sin cajas adentro del bloque; el
  // mes y el pack suman sus campos sueltos debajo de "¿Cómo paga?".
  return (
    <div className="space-y-5">
      <FormQuestion label="¿Cómo paga?">
        <SegmentedControl
          className="grid grid-cols-3 gap-1.5"
          aria-label="¿Cómo paga?"
          value={billingMode}
          onValueChange={handleModeChange}
          itemClassName={threeInARow}
          options={BILLING_MODES}
        />
      </FormQuestion>

      {billingMode === 'per_session' &&
        (suggestedPriceCents == null ? (
          <FormField
            label={perSessionLabel}
            htmlFor={`${idPrefix}-precio`}
            hint={emptyPriceHint ?? undefined}
          >
            <MoneyInput
              id={`${idPrefix}-precio`}
              valueCents={pricePerSessionCents}
              onValueChange={onPricePerSessionChange}
              minCents={1}
              required
            />
          </FormField>
        ) : priceEditing ? (
          <FormField label="Precio por turno" htmlFor={`${idPrefix}-precio`}>
            <MoneyInput
              id={`${idPrefix}-precio`}
              valueCents={pricePerSessionCents ?? suggestedPriceCents}
              onValueChange={onPricePerSessionChange}
              minCents={1}
            />
          </FormField>
        ) : (
          <p className="flex items-center gap-2 text-sm">
            <span className="font-semibold tabular-nums text-foreground">
              {formatArs(pricePerSessionCents ?? suggestedPriceCents)}
            </span>
            <span className="text-[13px] text-muted-foreground">por turno</span>
            <button
              type="button"
              onClick={() => onPriceEditingChange(true)}
              className={buttonVariants({ variant: 'link', size: 'sm' })}
            >
              Cambiar
            </button>
          </p>
        ))}

      {billingMode === 'monthly' && (
        <>
          <FormField
            label={
              <>
                Precio del mes{' '}
                {allowFreeMonthly && (
                  <span className="font-normal text-muted-foreground">(o $ 0 si no se cobra)</span>
                )}
              </>
            }
            htmlFor={`${idPrefix}-mes-precio`}
            hint="Cada fecha semanal queda cubierta por el mes y no pide cobro por separado."
          >
            <MoneyInput
              id={`${idPrefix}-mes-precio`}
              valueCents={agreedAmountCents}
              onValueChange={handleAgreedChange}
              minCents={allowFreeMonthly ? 0 : 1}
              placeholder="Ej: 250000"
            />
          </FormField>

          <FormQuestion
            label="¿Cómo queda este mes?"
            hint={
              initialSettlement === 'already_settled'
                ? 'Los turnos del mes quedan marcados como saldados sin sumar plata a Caja hoy.'
                : undefined
            }
          >
            <SegmentedControl
              className="grid grid-cols-3 gap-1.5"
              aria-label="¿Cómo queda este mes?"
              value={initialSettlement}
              onValueChange={handleInitialSettlement}
              itemClassName={threeInARow}
              options={INITIAL_MONTH_MODES}
            />
          </FormQuestion>

          {initialSettlement !== 'later' && (
            <FormField label="Mes que cubre" htmlFor={`${idPrefix}-mes-cubre`}>
              <select
                id={`${idPrefix}-mes-cubre`}
                value={month}
                onChange={(e) => onMonthChange(e.target.value)}
                className={selectClass}
              >
                {monthOptions.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </FormField>
          )}

          {initialSettlement === 'caja' && (
            <FormQuestion label="Cómo entra a Caja hoy">
              <SplitPaymentFields
                idPrefix={`${idPrefix}-mes`}
                lines={chargeLines}
                onChange={onChargeLinesChange}
                maxLines={5}
              />
            </FormQuestion>
          )}
        </>
      )}

      {billingMode === 'pack' && (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-3">
            <FormField label="Cantidad de turnos" htmlFor={`${idPrefix}-pack-cantidad`}>
              <div className="flex items-center gap-1.5">
                {PACK_PRESETS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handlePackCount(n)}
                    className={choiceChipClass(packCredits === n)}
                  >
                    {n}
                  </button>
                ))}
                <IntegerInput
                  id={`${idPrefix}-pack-cantidad`}
                  min={1}
                  max={52}
                  value={packCredits}
                  onValueChange={(n) => {
                    if (n != null) handlePackCount(n)
                  }}
                  className="w-20 px-2.5 text-center tabular-nums"
                />
              </div>
            </FormField>

            <FormField label="Total del pack" htmlFor={`${idPrefix}-pack-total`}>
              <MoneyInput
                id={`${idPrefix}-pack-total`}
                valueCents={agreedAmountCents}
                onValueChange={handleAgreedChange}
                minCents={initialSettlement === 'caja' ? 1 : 0}
                placeholder="Total"
              />
            </FormField>
          </div>

          <FormField
            label="Precio por turno cuando termine el pack"
            htmlFor={`${idPrefix}-pack-unitario`}
          >
            <MoneyInput
              id={`${idPrefix}-pack-unitario`}
              valueCents={pricePerSessionCents ?? suggestedPriceCents}
              onValueChange={onPricePerSessionChange}
              minCents={1}
            />
          </FormField>

          <FormQuestion
            label="¿Cómo registrás el pack?"
            hint={
              initialSettlement === 'already_settled'
                ? `Cubre los próximos ${packCredits} turnos como saldados sin sumar plata a Caja hoy. Si cancelan un turno con aviso, el crédito pasa al siguiente. Si no vienen, se consume.`
                : undefined
            }
          >
            <SegmentedControl
              className="grid grid-cols-2 gap-1.5"
              aria-label="¿Cómo registrás el pack?"
              value={initialSettlement === 'already_settled' ? 'already_settled' : 'caja'}
              onValueChange={(v) => handleInitialSettlement(v)}
              itemClassName={choiceChipClass}
              options={INITIAL_PACK_MODES}
            />
          </FormQuestion>

          {initialSettlement !== 'already_settled' && (
            <FormQuestion
              label="Cómo entra a Caja hoy"
              hint="Si cancelan un turno con aviso, el crédito pasa al siguiente. Si no vienen, se consume."
            >
              <SplitPaymentFields
                idPrefix={`${idPrefix}-pack`}
                lines={chargeLines}
                onChange={onChargeLinesChange}
                maxLines={5}
              />
            </FormQuestion>
          )}
        </>
      )}
    </div>
  )
}

/**
 * Las reglas de "Cómo paga" (por cada turno, por mes o pack), sin la pantalla: el formulario de
 * `/abonados/nuevo` (`AbonadoBillingFields`) y la Nueva reserva (`CompactBillingFields`) las
 * comparten, así que el mes propone 4 turnos, el pack se cobra o se marca pago al crearlo, y
 * volver a "por cada turno" deja el cobro para después en los dos lados por igual.
 *
 * `chargeLines`/`onChargeLinesChange` son opcionales: la Nueva reserva cobra con un solo medio
 * (decisión del dueño, 2026-12-06) y arma la línea al confirmar.
 */
export function useAbonadoBilling({
  onBillingModeChange,
  pricePerSessionCents,
  suggestedPriceCents,
  agreedAmountCents,
  onAgreedAmountChange,
  initialSettlement,
  onInitialSettlementChange,
  packCredits,
  onPackCreditsChange,
  chargeLines = [],
  onChargeLinesChange = () => {},
}: {
  onBillingModeChange: (next: AbonadoBillingMode) => void
  pricePerSessionCents: number | null
  suggestedPriceCents: number | null
  agreedAmountCents: number | null
  onAgreedAmountChange: (cents: number | null) => void
  initialSettlement: InitialSettlementMode
  onInitialSettlementChange: (next: InitialSettlementMode) => void
  packCredits: number
  onPackCreditsChange: (n: number) => void
  chargeLines?: ChargeLine[]
  onChargeLinesChange?: (lines: ChargeLine[]) => void
}) {
  function handleModeChange(next: AbonadoBillingMode) {
    onBillingModeChange(next)
    if (next === 'monthly') {
      if (agreedAmountCents == null) {
        onAgreedAmountChange(suggestedPriceCents != null ? suggestedPriceCents * 4 : 0)
      }
      if (initialSettlement === 'caja') {
        const target =
          agreedAmountCents ?? (suggestedPriceCents != null ? suggestedPriceCents * 4 : 0)
        onChargeLinesChange([newChargeLine(target > 0 ? target : null, 'cash')])
      }
    } else if (next === 'pack') {
      const unit = pricePerSessionCents ?? suggestedPriceCents ?? 0
      const total = unit > 0 ? unit * packCredits : null
      onAgreedAmountChange(total)
      if (initialSettlement === 'later') {
        onInitialSettlementChange('caja')
      }
      onChargeLinesChange([newChargeLine(total, 'cash')])
    } else {
      onInitialSettlementChange('later')
    }
  }

  function handlePackCount(nextCount: number) {
    const safe = Math.max(1, Math.min(52, Math.trunc(nextCount) || 1))
    onPackCreditsChange(safe)
    const unit = pricePerSessionCents ?? suggestedPriceCents ?? 0
    if (unit > 0) {
      const nextTotal = unit * safe
      onAgreedAmountChange(nextTotal)
      if (initialSettlement === 'caja') {
        onChargeLinesChange([newChargeLine(nextTotal, chargeLines[0]?.method ?? 'cash')])
      }
    }
  }

  function handleAgreedChange(cents: number | null) {
    onAgreedAmountChange(cents)
    if (initialSettlement === 'caja' && chargeLines.length <= 1) {
      onChargeLinesChange([newChargeLine(cents, chargeLines[0]?.method ?? 'cash')])
    }
  }

  function handleInitialSettlement(next: InitialSettlementMode) {
    onInitialSettlementChange(next)
    if (next === 'caja') {
      onChargeLinesChange([
        newChargeLine(
          agreedAmountCents && agreedAmountCents > 0 ? agreedAmountCents : null,
          chargeLines[0]?.method ?? 'cash',
        ),
      ])
    }
  }

  return { handleModeChange, handlePackCount, handleAgreedChange, handleInitialSettlement }
}
