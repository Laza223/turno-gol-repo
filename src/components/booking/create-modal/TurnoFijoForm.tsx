'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { MoneyIcon, RepeatIcon } from '@phosphor-icons/react/ssr'
import { toast } from '@/hooks/use-toast'
import { formatArs } from '@/lib/format'
import type { MethodKey } from '@/lib/payment-method'
import { DialogBody } from '@/components/ui/dialog'
import { lostAltaMessage } from '@/lib/unconfirmed-message'
import { priceForRange } from '@/lib/booking/pricing'
import type { AbonadoBillingMode } from '@/modules/settlements/settlement.types'
import type { InitialSettlementMode } from './AbonadoBillingFields'
import { CompactBillingFields } from './CompactBillingFields'
import { ContactField } from './ContactField'
import { FormFooter } from './FormFooter'
import { TimeRangeRow } from './TimeRangeRow'
import { VigenciaLine } from './VigenciaLine'
import { usePlayerSearch } from './use-player-search'
import { abonadoPriceChecks, useHighPriceConfirm } from '../use-high-price-confirm'
import { durationHours, endTimeOptions, everyWeekdayLabel, toDdMm, weekdayOf } from './time-options'
import type { TypeFormProps } from './types'

/** Turno fijo — abonado semanal (mismo día y hora, todas las semanas). */
export function TurnoFijoForm({
  slot,
  timeStart,
  onTimeStartChange,
  startOptions,
  courtBookings,
  daySlots,
  pricing,
  searchPlayersAction,
  createAbonadoAction,
  onClose,
  onSuccess,
  trackConfirmed,
}: TypeFormProps) {
  const endOptions = endTimeOptions({ slots: daySlots, startTime: timeStart, courtBookings })
  const [timeEnd, setTimeEnd] = useState(endOptions[0]!)

  const dayOfWeek = weekdayOf(slot.date)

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

  const suggestedPrice = priceForRange(pricing, slot.date, timeStart, timeEnd)
  const [manualPriceCents, setManualPriceCents] = useState<number | null>(null)
  const [priceEditing, setPriceEditing] = useState(false)
  const effectivePrice = manualPriceCents ?? suggestedPrice
  const priceMissing = effectivePrice == null || effectivePrice <= 0

  const [startsOn, setStartsOn] = useState(slot.date)
  const [endsOn, setEndsOn] = useState('')

  const [billingMode, setBillingMode] = useState<AbonadoBillingMode>('per_session')
  const [agreedAmountCents, setAgreedAmountCents] = useState<number | null>(null)
  const [initialSettlement, setInitialSettlement] = useState<InitialSettlementMode>('later')
  const [packCredits, setPackCredits] = useState(4)
  const [settlementMonth, setSettlementMonth] = useState(() => slot.date.slice(0, 7))
  const [method, setMethod] = useState<MethodKey>('cash')
  // La misma mientras dure el formulario: un reintento tras un corte la repite.
  const [altaKey] = useState(() => crypto.randomUUID())
  const charging =
    billingMode !== 'per_session' && initialSettlement === 'caja' && (agreedAmountCents ?? 0) > 0

  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const { confirmIfHigh, highPriceDialog } = useHighPriceConfirm()

  useEffect(() => {
    nameInputRef.current?.focus()
  }, [])

  function resetPrice() {
    setManualPriceCents(null)
    setPriceEditing(false)
  }

  /**
   * El mes y el pack se calculan con el precio del horario (4 turnos, o los del pack). Si cambia la
   * hora, ese monto se rehace con el precio nuevo: si no, se cobraba el del horario anterior.
   */
  function resyncAgreed(start: string, end: string) {
    // En "Por cada turno" se borra: al volver a "Por mes" se propone de nuevo con el precio nuevo.
    if (billingMode === 'per_session') {
      setAgreedAmountCents(null)
      return
    }
    const unit = priceForRange(pricing, slot.date, start, end)
    // Sin precio en el horario nuevo, mejor el campo vacío y obligatorio que el monto del anterior.
    setAgreedAmountCents(unit == null ? null : unit * (billingMode === 'pack' ? packCredits : 4))
  }

  function handleStartChange(next: string) {
    onTimeStartChange(next)
    const nextEnds = endTimeOptions({ slots: daySlots, startTime: next, courtBookings })
    setTimeEnd(nextEnds[0]!)
    resetPrice()
    resyncAgreed(next, nextEnds[0]!)
  }

  function handleEndChange(next: string) {
    setTimeEnd(next)
    resetPrice()
    resyncAgreed(timeStart, next)
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isPending) return
    const trimmedName = name.trim()
    const trimmedPhone = phone.trim()
    if (!trimmedName) {
      setError('Ingresá el nombre de contacto.')
      return
    }
    if (billingMode !== 'monthly' && !trimmedPhone) {
      setError('Ingresá un teléfono de contacto.')
      return
    }
    if (billingMode !== 'monthly' && priceMissing) {
      setError('Ingresá el precio por turno.')
      return
    }
    const settledAmount = agreedAmountCents ?? 0
    if (billingMode !== 'per_session' && initialSettlement === 'caja' && settledAmount <= 0) {
      setError('Ingresá cuánto cobrás.')
      return
    }

    const data = {
      courtId: slot.courtId,
      ...(playerId ? { playerId } : {}),
      contactName: trimmedName,
      ...(trimmedPhone ? { contactPhone: trimmedPhone } : {}),
      dayOfWeek,
      timeStart,
      timeEnd,
      pricePerSession: billingMode === 'monthly' ? 0 : (effectivePrice ?? 0),
      billingMode,
      agreedAmount: billingMode === 'per_session' ? 0 : settledAmount,
      ...(billingMode !== 'per_session' && initialSettlement !== 'later'
        ? {
            initialSettlement: {
              kind: (billingMode === 'monthly' ? 'monthly' : 'pack') as 'monthly' | 'pack',
              paymentOrigin: initialSettlement as 'caja' | 'already_settled',
              amount: settledAmount,
              ...(billingMode === 'pack'
                ? { creditsTotal: packCredits }
                : { month: settlementMonth }),
              ...(initialSettlement === 'caja'
                ? {
                    charges: [{ amount: settledAmount, method }],
                  }
                : {}),
              clientIdempotencyKey: altaKey,
            },
          }
        : {}),
      clientIdempotencyKey: altaKey,
      startsOn,
      ...(endsOn ? { endsOn } : {}),
    }

    setError(null)
    const save = () =>
      startTransition(async () => {
        try {
          const result = await createAbonadoAction(data)
          if (!result.success) {
            // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
            // render antes de que `pending` bajara, con los controles todavía deshabilitados.
            startTransition(() => setError(result.error))
            return
          }
          trackConfirmed({
            withPlayer: !!playerId,
            withDeposit: billingMode !== 'per_session' && initialSettlement === 'caja',
          })
          const conflicts = result.conflictDates ?? []
          toast({
            title: 'Turno fijo creado',
            description:
              `${result.slotsGenerated ?? 0} turnos agendados.` +
              (conflicts.length > 0
                ? ` Se saltearon por estar ocupadas: ${conflicts.map(toDdMm).join(', ')}.`
                : ''),
            variant: 'success',
          })
          onSuccess()
        } catch (err) {
          captureClientException(err)
          const cajaCents = charging ? settledAmount : 0
          startTransition(() => setError(lostAltaMessage('turno fijo', trimmedName, cajaCents)))
        }
      })
    confirmIfHigh(
      abonadoPriceChecks({
        billingMode,
        sessionCents: manualPriceCents,
        agreedCents: agreedAmountCents,
        referenceCents: suggestedPrice,
        packCredits,
        hours: durationHours(timeStart, timeEnd),
      }),
      save,
    )
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="gap-3">
          <ContactField
            ref={nameInputRef}
            idBase="fijo-contacto"
            nameLabel="Nombre de contacto"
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
            phoneRequired={billingMode !== 'monthly'}
          />

          <div className="space-y-1.5">
            <VigenciaLine
              heading={everyWeekdayLabel(dayOfWeek)}
              idPrefix="fijo"
              startsOn={startsOn}
              onStartsOnChange={(next) => {
                setStartsOn(next)
                if (next.length >= 7) setSettlementMonth(next.slice(0, 7))
              }}
              endsOn={endsOn}
              onEndsOnChange={setEndsOn}
              min={slot.date}
              dayOfWeek={dayOfWeek}
            />
            <TimeRangeRow
              idBase="fijo"
              timeStart={timeStart}
              startOptions={startOptions}
              onStartChange={handleStartChange}
              timeEnd={timeEnd}
              endOptions={endOptions}
              onEndChange={handleEndChange}
            />
          </div>

          <CompactBillingFields
            idPrefix="fijo"
            billingMode={billingMode}
            onBillingModeChange={setBillingMode}
            pricePerSessionCents={manualPriceCents}
            suggestedPriceCents={suggestedPrice}
            priceEditing={priceEditing}
            onPriceEditingChange={setPriceEditing}
            onPricePerSessionChange={setManualPriceCents}
            agreedAmountCents={agreedAmountCents}
            onAgreedAmountChange={setAgreedAmountCents}
            initialSettlement={initialSettlement}
            onInitialSettlementChange={setInitialSettlement}
            packCredits={packCredits}
            onPackCreditsChange={setPackCredits}
            month={settlementMonth}
            onMonthChange={setSettlementMonth}
            baseYearMonth={startsOn.slice(0, 7)}
            method={method}
            onMethodChange={setMethod}
          />
        </DialogBody>

        <FormFooter
          label={
            charging ? `Crear y cobrar ${formatArs(agreedAmountCents ?? 0)}` : 'Crear turno fijo'
          }
          icon={charging ? <MoneyIcon aria-hidden /> : <RepeatIcon aria-hidden />}
          onCancel={onClose}
          isPending={isPending}
          disabled={isPending || (billingMode !== 'monthly' && priceMissing)}
          error={error}
        />
      </form>
      {highPriceDialog}
    </>
  )
}
