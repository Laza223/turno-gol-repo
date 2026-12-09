'use client'

import { useState } from 'react'
import { MoneyIcon } from '@phosphor-icons/react/ssr'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'
import { MoneyInput } from '@/components/ui/money-input'
import { QuickChargeRest } from '@/components/booking/slot-panel/QuickCharge'
import { formatArs } from '@/lib/format'

/**
 * "Otro monto" de una tarjeta de Cobrar varios: el campo, la pregunta del resto (G9,
 * docs/planning/2026-12-06-grilla-compu/) y el deslizable. Se monta al abrirlo y se
 * desmonta al cobrar o cerrarlo, así que siempre arranca vacío y en "Los cobro después".
 */
export function ChargeCardOtherAmount({
  name,
  pendingCents,
  disabled,
  slideRound,
  canWriteOffRest,
  onError,
  onArm,
  onSubmit,
}: {
  name: string
  /** Lo que falta del turno. */
  pendingCents: number
  disabled: boolean
  /** La vuelta del deslizable de la tarjeta: cambia para devolverlo al principio. */
  slideRound: number
  /** Hay con qué anotar el resto como "No pagó". */
  canWriteOffRest: boolean
  onError: (message: string | null) => void
  onArm: () => void
  /** Manda el cobro; `writeOffRest`: "No los van a pagar". */
  onSubmit: (amountCents: number, writeOffRest: boolean) => void
}) {
  const [cents, setCents] = useState<number | null>(null)
  const [rest, setRest] = useState<'later' | 'lost'>('later')

  const restCents = cents !== null && cents > 0 && cents < pendingCents ? pendingCents - cents : 0
  const offerRest = canWriteOffRest && restCents > 0
  const lost = offerRest && rest === 'lost'

  /** `false` = no se mandó: el deslizable vuelve al principio y el error lo muestra la tarjeta. */
  function submit(): boolean {
    if (cents === null || cents <= 0) {
      onError('Ingresá cuánto se cobra.')
      return false
    }
    if (cents > pendingCents) {
      onError(`Ese monto supera lo que falta (${formatArs(pendingCents)}).`)
      return false
    }
    onError(null)
    onSubmit(cents, lost)
    return true
  }

  return (
    <div className="flex flex-col gap-2">
      <MoneyInput
        valueCents={cents}
        onValueChange={(value) => {
          onError(null)
          setCents(value)
        }}
        minCents={1}
        placeholder="Monto"
        disabled={disabled}
        aria-label={`Otro monto para ${name}`}
        className="h-11 md:h-10"
      />
      {offerRest && (
        <QuickChargeRest
          value={rest}
          onChange={setRest}
          restCents={restCents}
          disabled={disabled}
        />
      )}
      <SlideToConfirm
        key={`otro-${slideRound}`}
        label={
          lost
            ? `Cobrar ${formatArs(cents ?? 0)} · no pagó ${formatArs(restCents)}`
            : `Cobrar ${cents ? formatArs(cents) : 'este monto'}`
        }
        icon={<MoneyIcon aria-hidden className="size-4.5" />}
        disabled={disabled || !cents}
        onConfirm={() => {
          onArm()
          return submit()
        }}
      />
    </div>
  )
}
