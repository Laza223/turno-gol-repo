'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { CalendarPlusIcon, MoneyIcon } from '@phosphor-icons/react/ssr'
import { toast } from '@/hooks/use-toast'
import { formatArs } from '@/lib/format'
import { cn } from '@/lib/utils'
import { DialogBody } from '@/components/ui/dialog'
import { FIELD_BOX } from '@/components/ui/form-field'
import { Label } from '@/components/ui/label'
import { SelectMenu } from '@/components/ui/select-menu'
import { Notice } from '@/components/ui/notice'
import { priceForDateSlot } from '@/lib/booking/pricing'
import { endLabelFromMins, hhmmToMins } from '@/shared/time/operating-day'
import { ContactField } from './ContactField'
import { ChargeSection, ChargeToggle } from './ChargeSection'
import { FormFooter } from './FormFooter'
import { PriceLine } from './PriceLine'
import { usePlayerSearch } from './use-player-search'
import { slotsSubject, useHighPriceConfirm } from '../use-high-price-confirm'
import { useSlotAvailability } from './use-slot-availability'
import { readOnlyFieldClass, WHO_GRID } from './styles'
import type { ChargeChoice, DepositMethod, TypeFormProps } from './types'

/**
 * Turno — una hora de cancha para alguien: `spontaneous`, 60 min fijo. Quién, a qué hora y el
 * precio en una línea; el cobro queda cerrado hasta tocar "+ Cobrar ahora".
 */
export function TurnoForm({
  slot,
  timeStart,
  onTimeStartChange,
  startOptions,
  pricing,
  checkAvailabilityAction,
  searchPlayersAction,
  createBookingAction,
  onClose,
  onSuccess,
  trackConfirmed,
}: TypeFormProps) {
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

  const gridPrice = priceForDateSlot(pricing, slot.date, timeStart)
  const [manualPriceCents, setManualPriceCents] = useState<number | null>(null)
  const [priceEditing, setPriceEditing] = useState(false)
  const effectivePrice = manualPriceCents ?? gridPrice
  const priceMissing = effectivePrice == null

  const [chargeChoice, setChargeChoice] = useState<ChargeChoice>('none')
  const [chargeMethod, setChargeMethod] = useState<DepositMethod | null>(null)
  const [chargeAmount, setChargeAmount] = useState<number | null>(null)
  const charging = chargeChoice === 'partial' || chargeChoice === 'full'

  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const { confirmIfHigh, highPriceDialog } = useHighPriceConfirm()

  useEffect(() => {
    nameInputRef.current?.focus()
  }, [])

  function resetCharge() {
    setChargeChoice('none')
    setChargeMethod(null)
    setChargeAmount(null)
  }

  function handleTimeStartChange(next: string) {
    onTimeStartChange(next)
    setManualPriceCents(null)
    setPriceEditing(false)
    resetCharge()
  }

  function openCharge() {
    setChargeChoice('full')
    setChargeMethod('cash')
    setChargeAmount(effectivePrice ?? null)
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
    if (charging && (!chargeMethod || !chargeAmount || chargeAmount <= 0)) {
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
        : charging && chargeMethod && chargeAmount
          ? {
              depositMethod: chargeMethod,
              depositAmount: chargeAmount,
              depositStatus: 'paid' as const,
            }
          : {}),
    }

    setError(null)
    const save = () =>
      startTransition(async () => {
        try {
          const result = await createBookingAction(data)
          if (!result.success) {
            // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
            // render antes de que `pending` bajara, con los controles todavía deshabilitados.
            startTransition(() => setError(result.error))
            return
          }
          trackConfirmed({ withPlayer: !!playerId, withDeposit: charging })
          toast({
            title: 'Turno agendado',
            description: `${slot.courtName} · ${timeStart}–${timeEnd}`,
            variant: 'success',
          })
          onSuccess(result.booking)
        } catch (err) {
          captureClientException(err)
          startTransition(() =>
            setError('No pudimos crear la reserva. Revisá tu internet y probá de nuevo.'),
          )
        }
      })
    confirmIfHigh(
      [{ cents: manualPriceCents, referenceCents: gridPrice, subject: slotsSubject(1) }],
      save,
    )
  }

  const chargeLabel =
    charging && chargeAmount && chargeAmount > 0
      ? `Agendar y cobrar ${formatArs(chargeAmount)}`
      : 'Agendar turno'

  return (
    <>
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="gap-3.5">
          <ContactField
            ref={nameInputRef}
            idBase="turno-contacto"
            nameLabel="¿A nombre de quién?"
            name={name}
            playerId={playerId}
            results={results}
            onNameChange={(v) => {
              handleNameChange(v)
              // El aviso de "falta el nombre" se va apenas lo escriben, no recién al reenviar.
              setError(null)
            }}
            onPickPlayer={pickPlayer}
            onClearPlayer={clearPlayer}
            phone={phone}
            onPhoneChange={setPhone}
          />

          <div className={cn(WHO_GRID, 'gap-y-4')}>
            <div className="space-y-1.5">
              <Label htmlFor="turno-start">Empieza</Label>
              <SelectMenu
                id="turno-start"
                className={FIELD_BOX}
                value={timeStart}
                onChange={handleTimeStartChange}
                options={startOptions.map((t) => ({ value: t, label: t }))}
              />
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

          <PriceLine
            inputId="turno-precio"
            inputLabel="Precio del turno"
            prefix="Precio"
            suggestedCents={gridPrice}
            manualCents={manualPriceCents}
            onManualChange={setManualPriceCents}
            editing={priceEditing}
            onEditingChange={setPriceEditing}
            aside={
              <ChargeToggle
                open={chargeChoice !== 'none'}
                onOpen={openCharge}
                onClose={resetCharge}
                disabled={priceMissing}
              />
            }
          />

          {chargeChoice !== 'none' && (
            <ChargeSection
              totalCents={effectivePrice ?? 0}
              choice={chargeChoice}
              method={chargeMethod}
              amountCents={chargeAmount}
              onChoiceChange={setChargeChoice}
              onMethodChange={setChargeMethod}
              onAmountChange={setChargeAmount}
            />
          )}
        </DialogBody>

        <FormFooter
          label={chargeLabel}
          icon={charging ? <MoneyIcon aria-hidden /> : <CalendarPlusIcon aria-hidden />}
          onCancel={onClose}
          isPending={isPending}
          disabled={isPending || taken || priceMissing}
          error={error}
        />
      </form>
      {highPriceDialog}
    </>
  )
}
