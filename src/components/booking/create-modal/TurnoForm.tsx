'use client'

import { ModalSection } from '@/components/ui/form-field'
import { buttonVariants } from '@/components/ui/button'
import { useEffect, useRef, useState, useTransition } from 'react'
import * as Sentry from '@sentry/nextjs'
import { toast } from '@/hooks/use-toast'
import { formatArs, formatDateLong } from '@/lib/format'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Notice } from '@/components/ui/notice'
import { priceForDateSlot } from '@/lib/booking/pricing'
import { endLabelFromMins, hhmmToMins } from '@/shared/time/operating-day'
import { ContactField } from './ContactField'
import { ChargeSection } from './ChargeSection'
import { Summary } from './Summary'
import { usePlayerSearch } from './use-player-search'
import { useSlotAvailability } from './use-slot-availability'
import { freeStartTimes } from './time-options'
import { readOnlyFieldClass, selectClass, flushSection } from './styles'
import type { ChargeChoice, DepositMethod, TypeFormProps } from './types'

/**
 * Turno — una hora de cancha para alguien: `spontaneous`, 60 min fijo.
 */
export function TurnoForm({
  slot,
  courtBookings,
  daySlots,
  pricing,
  isSlotPast,
  checkAvailabilityAction,
  searchPlayersAction,
  createBookingAction,
  onClose,
  onSuccess,
  trackConfirmed,
}: TypeFormProps) {
  const [timeStart, setTimeStart] = useState(slot.timeStart)
  const timeEnd = endLabelFromMins(hhmmToMins(timeStart) + 60)

  const {
    name,
    playerId,
    results,
    handleNameChange,
    pickPlayer,
    clear: clearPlayer,
  } = usePlayerSearch({ searchPlayersAction })
  const [phone, setPhone] = useState('')
  const nameInputRef = useRef<HTMLInputElement>(null)

  const taken = useSlotAvailability({
    checkAvailabilityAction,
    slot: { courtId: slot.courtId, date: slot.date, timeStart },
  })

  const startOptions = freeStartTimes({ slots: daySlots, courtBookings, isPast: isSlotPast })

  const gridPrice = priceForDateSlot(pricing, slot.date, timeStart)
  const [manualPriceCents, setManualPriceCents] = useState<number | null>(null)
  const [priceEditing, setPriceEditing] = useState(gridPrice == null)
  const effectivePrice = manualPriceCents ?? gridPrice
  const priceMissing = effectivePrice == null

  const [chargeChoice, setChargeChoice] = useState<ChargeChoice>('none')
  const [chargeMethod, setChargeMethod] = useState<DepositMethod | null>(null)
  const [chargeAmount, setChargeAmount] = useState<number | null>(null)

  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    nameInputRef.current?.focus()
  }, [])

  function handleTimeStartChange(next: string) {
    setTimeStart(next)
    setManualPriceCents(null)
    setPriceEditing(priceForDateSlot(pricing, slot.date, next) == null)
    setChargeChoice('none')
    setChargeMethod(null)
    setChargeAmount(null)
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isPending || taken) return
    const trimmedName = name.trim()
    if (!playerId && !trimmedName) {
      setError('Poné a nombre de quién va el turno.')
      return
    }
    if (priceMissing) {
      setError('Ingresá el precio del turno.')
      return
    }
    if (
      (chargeChoice === 'partial' || chargeChoice === 'full') &&
      (!chargeMethod || !chargeAmount || chargeAmount <= 0)
    ) {
      setError('Ingresá cuánto cobraste.')
      return
    }

    const trimmedPhone = phone.trim()
    const data = {
      courtId: slot.courtId,
      date: slot.date,
      timeStart,
      timeEnd,
      type: 'spontaneous' as const,
      ...(playerId ? { playerId } : { guestName: trimmedName }),
      ...(!playerId && trimmedPhone ? { guestPhone: trimmedPhone } : {}),
      ...(manualPriceCents != null ? { priceOverride: manualPriceCents } : {}),
      ...(chargeChoice === 'already_settled'
        ? { markAlreadySettled: true }
        : (chargeChoice === 'partial' || chargeChoice === 'full') && chargeMethod && chargeAmount
          ? {
              depositMethod: chargeMethod,
              depositAmount: chargeAmount,
              depositStatus: 'paid' as const,
            }
          : {}),
    }

    setError(null)
    startTransition(async () => {
      try {
        const result = await createBookingAction(data)
        if (!result.success) {
          // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
          // render antes de que `pending` bajara, con los controles todavía deshabilitados.
          startTransition(() => setError(result.error))
          return
        }
        trackConfirmed({
          withPlayer: !!playerId,
          withDeposit: chargeChoice === 'partial' || chargeChoice === 'full',
        })
        toast({
          title: 'Turno agendado',
          description: `${slot.courtName} · ${timeStart}–${timeEnd}`,
          variant: 'success',
        })
        onSuccess(result.booking)
      } catch (err) {
        Sentry.captureException(err)
        startTransition(() =>
          setError('No pudimos crear la reserva. Revisá tu internet y probá de nuevo.'),
        )
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden lg:flex-row">
      {/* Modal A (formularios, 2026-12-04): cada parte con su título y una línea de lado a lado. */}
      <div className="flex-1 overflow-y-auto">
        <ModalSection title="Quién" className={flushSection}>
          <ContactField
            ref={nameInputRef}
            idBase="turno-contacto"
            nameLabel="¿A nombre de quién?"
            name={name}
            playerId={playerId}
            results={results}
            onNameChange={handleNameChange}
            onPickPlayer={pickPlayer}
            onClearPlayer={clearPlayer}
            phone={phone}
            onPhoneChange={setPhone}
          />
        </ModalSection>

        <ModalSection title="Horario" className={flushSection}>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="turno-start">Empieza</Label>
              <select
                id="turno-start"
                className={selectClass}
                value={timeStart}
                onChange={(e) => handleTimeStartChange(e.target.value)}
              >
                {startOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Termina</Label>
              <p className={readOnlyFieldClass}>hasta {timeEnd} · 1 h</p>
            </div>
          </div>
          {taken && (
            <Notice tone="warning" role="alert">
              Ese horario ya se ocupó. Elegí otro para seguir.
            </Notice>
          )}
        </ModalSection>

        <ModalSection title="Precio y cobro" className={flushSection}>
          {gridPrice == null ? (
            <div className="space-y-1.5">
              <Label htmlFor="turno-precio">Precio del turno</Label>
              <MoneyInput
                id="turno-precio"
                valueCents={manualPriceCents}
                onValueChange={setManualPriceCents}
                minCents={1}
                required
                aria-describedby="turno-precio-ayuda"
              />
              {/* La ayuda va debajo del campo (formularios, 2026-12-04). */}
              <p id="turno-precio-ayuda" className="text-[13px] leading-snug text-muted-foreground">
                Este horario no tiene precio cargado. Ingresalo para seguir.
              </p>
            </div>
          ) : priceEditing ? (
            <div className="space-y-1.5">
              <Label htmlFor="turno-precio">Precio del turno</Label>
              <MoneyInput
                id="turno-precio"
                valueCents={manualPriceCents ?? gridPrice}
                onValueChange={setManualPriceCents}
                minCents={0}
              />
            </div>
          ) : (
            <p className="flex items-center gap-2 text-sm">
              <span className="font-semibold tabular-nums text-foreground">
                {formatArs(gridPrice)}
              </span>
              <button
                type="button"
                onClick={() => setPriceEditing(true)}
                className={buttonVariants({ variant: 'link', size: 'sm' })}
              >
                Cambiar
              </button>
            </p>
          )}

          <ChargeSection
            totalCents={effectivePrice ?? 0}
            choice={chargeChoice}
            method={chargeMethod}
            amountCents={chargeAmount}
            onChoiceChange={setChargeChoice}
            onMethodChange={setChargeMethod}
            onAmountChange={setChargeAmount}
          />
        </ModalSection>
      </div>

      <Summary
        courtName={slot.courtName}
        dateLabel={formatDateLong(slot.date)}
        timeStart={timeStart}
        timeEnd={timeEnd}
        durationLabel="1 h"
        totalCents={effectivePrice}
        collectedCents={
          chargeChoice === 'already_settled'
            ? (effectivePrice ?? 0)
            : chargeChoice === 'partial' || chargeChoice === 'full'
              ? (chargeAmount ?? 0)
              : 0
        }
        primaryLabel="Agendar turno"
        onCancel={onClose}
        isPending={isPending}
        disabled={isPending || taken || priceMissing}
        error={error}
      />
    </form>
  )
}
