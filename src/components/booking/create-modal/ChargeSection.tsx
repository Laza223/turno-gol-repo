'use client'

import { useEffect } from 'react'
import { Plus, X } from 'lucide-react'
import { MoneyInput } from '@/components/ui/money-input'
import { choiceChipClass, SegmentedControl } from '@/components/ui/segmented-control'
import { PaymentMethodChips } from '@/components/ui/payment-method-chips'
import { cn } from '@/lib/utils'
import type { ChargeChoice, DepositMethod } from './types'

/** Los medios en un renglón con el ancho de su texto en la compu, de a dos en el teléfono (como Caja Rápida). */
export const METHOD_ROW =
  'grid grid-cols-2 gap-1.5 md:flex md:flex-nowrap md:[&>*]:flex-auto md:[&>*]:whitespace-nowrap'

/** De a tres o más en fila, sin circulito y con tilde la elegida. */
export const tickChip = (active: boolean) => choiceChipClass(active, { dot: false })

/**
 * "+ Cobrar ahora": cerrado es un botón chico al lado del precio; abierto, una píldora verde con
 * su × para volver a "sin cobrar". Casi siempre el turno se anota sin cobrar (regla 80/20 del
 * dueño, 2026-12-06), así que el cobro no ocupa lugar hasta que hace falta.
 */
export function ChargeToggle({
  open,
  onOpen,
  onClose,
  disabled,
}: {
  open: boolean
  onOpen: () => void
  onClose: () => void
  disabled?: boolean
}) {
  if (!open) {
    return (
      <button
        type="button"
        onClick={onOpen}
        disabled={disabled}
        className="inline-flex h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border-[1.5px] border-foreground/30 bg-card px-3.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 md:h-10"
      >
        <Plus className="size-4" aria-hidden />
        Cobrar ahora
      </button>
    )
  }
  return (
    <span className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full border-[1.5px] border-primary bg-primary/10 pr-1.5 pl-3.5 text-[13px] font-semibold text-emerald-800 md:h-10 dark:bg-primary/15 dark:text-emerald-300">
      Cobrar ahora
      <button
        type="button"
        onClick={onClose}
        aria-label="No cobrar ahora"
        className={cn(
          'grid size-9 cursor-pointer place-items-center rounded-full bg-primary/15 transition-colors hover:bg-primary/25 md:size-7',
          'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
        )}
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </span>
  )
}

const CHOICES: Array<{ value: Exclude<ChargeChoice, 'none'>; label: string }> = [
  { value: 'partial', label: 'Una parte' },
  { value: 'full', label: 'Todo' },
  { value: 'already_settled', label: 'Ya lo pagó antes' },
]

/**
 * El cobro abierto de Turno y Evento: "Una parte · Todo · Ya lo pagó antes" y el medio en un
 * toque. "Todo" toma el total; "Una parte" arranca sin monto (nunca se inventa uno) y se anota como
 * seña. "Ya lo pagó antes" deja el turno pago sin sumar plata a Caja hoy. Se monta solo con el
 * cobro abierto (`choice !== 'none'`).
 */
export function ChargeSection({
  totalCents,
  choice,
  method,
  amountCents,
  onChoiceChange,
  onMethodChange,
  onAmountChange,
}: {
  totalCents: number
  choice: Exclude<ChargeChoice, 'none'>
  method: DepositMethod | null
  amountCents: number | null
  onChoiceChange: (c: ChargeChoice) => void
  onMethodChange: (m: DepositMethod) => void
  onAmountChange: (cents: number | null) => void
}) {
  function handleChoice(next: ChargeChoice) {
    onChoiceChange(next)
    if (next === 'full') {
      onMethodChange(method ?? 'cash')
      onAmountChange(totalCents)
    } else if (next === 'partial') {
      onMethodChange(method ?? 'cash')
      onAmountChange(null)
    } else {
      onAmountChange(null)
    }
  }

  // Hallazgo #1 (redesign booking modal, 2026-09-14): "Todo" toma el total DE ESE MOMENTO, pero
  // el precio se puede cambiar después. Sin este resync, bajar el precio dejaba una seña mayor al
  // precio que se manda al servidor (MoneyInput sólo topea su PROPIO valor al perder foco).
  useEffect(() => {
    if (choice === 'full' && amountCents !== totalCents) {
      onAmountChange(totalCents)
    } else if (choice === 'partial' && amountCents != null && amountCents > totalCents) {
      onAmountChange(totalCents)
    }
  }, [choice, totalCents, amountCents, onAmountChange])

  return (
    <div className="space-y-2">
      <SegmentedControl
        className="flex flex-wrap gap-1.5"
        aria-label="Cuánto cobrás ahora"
        value={choice}
        onValueChange={handleChoice}
        itemClassName={tickChip}
        options={CHOICES}
      />
      {choice === 'partial' && (
        <MoneyInput
          aria-label="Monto cobrado"
          valueCents={amountCents}
          onValueChange={onAmountChange}
          minCents={1}
          maxCents={totalCents}
          placeholder="Cuánto te dieron"
        />
      )}
      {choice === 'already_settled' ? (
        <p className="text-[13px] leading-snug text-muted-foreground">
          Queda pago y no suma plata a Caja hoy.
        </p>
      ) : (
        <PaymentMethodChips<DepositMethod>
          aria-label="Medio de pago"
          value={method ?? 'cash'}
          onValueChange={onMethodChange}
          dot={false}
          className={METHOD_ROW}
        />
      )}
    </div>
  )
}
