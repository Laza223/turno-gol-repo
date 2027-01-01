'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { CalendarPlusIcon, MoneyIcon, PlusIcon, RepeatIcon, XIcon } from '@phosphor-icons/react/ssr'
import { toast } from '@/hooks/use-toast'
import { formatArs } from '@/lib/format'
import type { MethodKey } from '@/lib/payment-method'
import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/components/ui/button'
import DatePicker from '@/components/ui/date-picker'
import { DialogBody } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { lostAltaMessage } from '@/lib/unconfirmed-message'
import { PaymentMethodChips } from '@/components/ui/payment-method-chips'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { priceForRange } from '@/lib/booking/pricing'
import { addDays } from '@/lib/booking/grid-cells'
import type { AbonadoBillingMode } from '@/modules/settlements/settlement.types'
import type { InitialSettlementMode } from './AbonadoBillingFields'
import { ChargeSection, ChargeToggle } from './ChargeSection'
import { CompactBillingFields } from './CompactBillingFields'
import { ContactField } from './ContactField'
import { FormFooter } from './FormFooter'
import { PriceLine } from './PriceLine'
import { METHOD_ROW, tickChip } from './styles'
import { TimeRangeRow } from './TimeRangeRow'
import { VigenciaLine } from './VigenciaLine'
import { usePlayerSearch } from './use-player-search'
import { abonadoPriceChecks, slotsSubject, useHighPriceConfirm } from '../use-high-price-confirm'
import { useSlotAvailability } from './use-slot-availability'
import { durationHours, endTimeOptions, everyWeekdayLabel, toDdMm, weekdayOf } from './time-options'
import type { ChargeChoice, DepositMethod, TypeFormProps } from './types'

const EVENT_TYPES = ['Escuelita', 'Torneo', 'Cumpleaños', 'Clase', 'Otro'] as const
type EventType = (typeof EVENT_TYPES)[number]

/** El ejemplo del nombre cambia con el tipo elegido. */
const NAME_PLACEHOLDER: Record<EventType, string> = {
  Escuelita: 'Ej: Escuelita de los sábados',
  Torneo: 'Ej: Torneo de los jueves',
  Cumpleaños: 'Ej: Cumple de Mateo',
  Clase: 'Ej: Clase de arqueros',
  Otro: 'Ej: Partido de exalumnos',
}

type PriceMode = 'priced' | 'free'
type RepeatMode = 'once' | 'dates' | 'weekly'
type MultiDatePaymentMode = 'unpaid' | 'caja' | 'already_settled'

/** Evento — varias horas cobrables (escuelita, torneo, cumpleaños): `spontaneous`, N horas. */
export function EventoForm({
  slot,
  timeStart,
  onTimeStartChange,
  startOptions,
  courtBookings,
  daySlots,
  pricing,
  checkAvailabilityAction,
  searchPlayersAction,
  createBookingAction,
  createAbonadoAction,
  createMultiDateEventAction,
  onClose,
  onSuccess,
  trackConfirmed,
}: TypeFormProps) {
  const endOptions = endTimeOptions({ slots: daySlots, startTime: timeStart, courtBookings })
  const [timeEnd, setTimeEnd] = useState(endOptions[1] ?? endOptions[0]!)

  const [eventType, setEventType] = useState<EventType | null>(null)
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('once')
  const dayOfWeek = weekdayOf(slot.date)
  const [startsOn, setStartsOn] = useState(slot.date)
  const [endsOn, setEndsOn] = useState('')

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

  const [priceMode, setPriceMode] = useState<PriceMode>('priced')
  const suggestedPrice = priceForRange(pricing, slot.date, timeStart, timeEnd)
  const [manualPriceCents, setManualPriceCents] = useState<number | null>(null)
  const [priceEditing, setPriceEditing] = useState(false)
  const effectivePrice = priceMode === 'free' ? 0 : (manualPriceCents ?? suggestedPrice)
  const priceMissing = priceMode === 'priced' && effectivePrice == null

  const [chargeChoice, setChargeChoice] = useState<ChargeChoice>('none')
  const [chargeMethod, setChargeMethod] = useState<DepositMethod | null>(null)
  const [chargeAmount, setChargeAmount] = useState<number | null>(null)
  const charging = chargeChoice === 'partial' || chargeChoice === 'full'

  // Modo "Varias fechas"
  const [multiDates, setMultiDates] = useState<string[]>(() => [slot.date])
  const [multiTotalOverride, setMultiTotalOverride] = useState<number | null>(null)
  const [multiTotalEditing, setMultiTotalEditing] = useState(false)
  const [multiPaymentMode, setMultiPaymentMode] = useState<MultiDatePaymentMode>('unpaid')
  const [multiMethod, setMultiMethod] = useState<MethodKey>('cash')
  const [multiKey] = useState(() => crypto.randomUUID())

  // Modo "Cada semana" (acuerdo recurrente / escuelita)
  const [weeklyBillingMode, setWeeklyBillingMode] = useState<AbonadoBillingMode>('per_session')
  const [weeklyAgreedCents, setWeeklyAgreedCents] = useState<number | null>(null)
  const [weeklyInitialSettlement, setWeeklyInitialSettlement] =
    useState<InitialSettlementMode>('later')
  const [weeklyPackCredits, setWeeklyPackCredits] = useState(4)
  const [weeklyMonth, setWeeklyMonth] = useState(() => slot.date.slice(0, 7))
  const [weeklyMethod, setWeeklyMethod] = useState<MethodKey>('cash')
  const [weeklyKey] = useState(() => crypto.randomUUID())

  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const multiDefaultTotal = multiDates.reduce((sum, d) => {
    const p = priceForRange(pricing, d, timeStart, timeEnd)
    return sum + (p ?? 0)
  }, 0)
  const effectiveMultiTotal = priceMode === 'free' ? 0 : (multiTotalOverride ?? multiDefaultTotal)

  const { confirmIfHigh, highPriceDialog } = useHighPriceConfirm()

  useEffect(() => {
    nameInputRef.current?.focus()
  }, [])

  function resetCharge() {
    setChargeChoice('none')
    setChargeMethod(null)
    setChargeAmount(null)
  }

  function resetPrices() {
    setManualPriceCents(null)
    setPriceEditing(false)
    setMultiTotalOverride(null)
    setMultiTotalEditing(false)
    resetCharge()
  }

  /** Igual que en Turno fijo: el mes o el pack del evento semanal se rehacen con el precio nuevo. */
  function resyncWeeklyAgreed(start: string, end: string) {
    // "Sin costo" no tiene precio que rehacer.
    if (priceMode === 'free') return
    if (weeklyBillingMode === 'per_session') {
      setWeeklyAgreedCents(null)
      return
    }
    const unit = priceForRange(pricing, slot.date, start, end)
    setWeeklyAgreedCents(
      unit == null ? null : unit * (weeklyBillingMode === 'pack' ? weeklyPackCredits : 4),
    )
  }

  function handleStartChange(next: string) {
    onTimeStartChange(next)
    const nextEnds = endTimeOptions({ slots: daySlots, startTime: next, courtBookings })
    const nextEnd = nextEnds[1] ?? nextEnds[0]!
    setTimeEnd(nextEnd)
    resetPrices()
    resyncWeeklyAgreed(next, nextEnd)
  }

  function handleEndChange(next: string) {
    setTimeEnd(next)
    resetPrices()
    resyncWeeklyAgreed(timeStart, next)
  }

  function handlePriceModeChange(next: PriceMode) {
    setPriceMode(next)
    if (next === 'free') {
      resetCharge()
      setMultiPaymentMode('unpaid')
    }
  }

  /** Escuelita + Cada semana: la propuesta es cobrar por mes, con 4 turnos de precio. */
  function suggestMonthly() {
    setWeeklyBillingMode('monthly')
    setWeeklyAgreedCents((prev) => prev ?? (suggestedPrice != null ? suggestedPrice * 4 : 0))
  }

  function handleRepeatModeChange(next: RepeatMode) {
    setRepeatMode(next)
    setError(null)
    if (next !== 'once') resetCharge()
    if (next === 'weekly' && eventType === 'Escuelita' && weeklyBillingMode === 'per_session') {
      suggestMonthly()
    }
  }

  function pickEventType(next: EventType) {
    setEventType(next)
    nameInputRef.current?.focus()
    if (next === 'Escuelita' && repeatMode === 'weekly' && weeklyBillingMode === 'per_session') {
      suggestMonthly()
    }
  }

  function addMultiDate(dateStr: string) {
    if (!dateStr || multiDates.includes(dateStr) || multiDates.length >= 15) return
    setMultiDates([...multiDates, dateStr].sort())
  }

  function removeMultiDate(dateStr: string) {
    if (multiDates.length <= 1) return
    setMultiDates(multiDates.filter((d) => d !== dateStr))
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isPending || (repeatMode === 'once' && taken)) return
    // Con el nombre vacío se guarda el tipo elegido ("Cumpleaños"); "Otro" exige nombre.
    const trimmedName = name.trim() || (eventType && eventType !== 'Otro' ? eventType : '')
    if (!playerId && !trimmedName) {
      setError('Poné el nombre del evento.')
      return
    }
    if (repeatMode === 'once' && priceMissing) {
      setError('Ingresá el precio del evento.')
      return
    }
    if (
      repeatMode === 'once' &&
      charging &&
      (!chargeMethod || !chargeAmount || chargeAmount <= 0)
    ) {
      setError('Ingresá cuánto cobraste.')
      return
    }

    const trimmedPhone = phone.trim()
    setError(null)

    if (repeatMode === 'dates') {
      if (!createMultiDateEventAction) {
        setError('Esta pantalla no admite crear eventos de varias fechas.')
        return
      }
      if (multiPaymentMode === 'caja' && effectiveMultiTotal <= 0) {
        setError('Ingresá cuánto cobrás.')
        return
      }

      const saveDates = () =>
        startTransition(async () => {
          try {
            const result = await createMultiDateEventAction({
              courtId: slot.courtId,
              dates: multiDates,
              timeStart,
              timeEnd,
              ...(playerId ? { playerId } : { guestName: trimmedName }),
              ...(!playerId && trimmedPhone ? { guestPhone: trimmedPhone } : {}),
              totalAmount: effectiveMultiTotal,
              paymentMode: multiPaymentMode,
              ...(multiPaymentMode === 'caja'
                ? {
                    charges: [{ amount: effectiveMultiTotal, method: multiMethod }],
                    clientIdempotencyKey: multiKey,
                  }
                : {}),
            })
            if (!result.success) {
              startTransition(() => setError(result.error))
              return
            }
            trackConfirmed({ withPlayer: !!playerId, withDeposit: multiPaymentMode === 'caja' })
            toast({
              title: `${multiDates.length} fechas agendadas`,
              description:
                multiPaymentMode === 'caja'
                  ? `Cobro registrado por ${formatArs(effectiveMultiTotal)}.`
                  : multiPaymentMode === 'already_settled'
                    ? 'Quedan pagas sin sumar plata a Caja.'
                    : `${slot.courtName} · ${timeStart}–${timeEnd}`,
              variant: 'success',
            })
            onSuccess(result.bookings[0])
          } catch (err) {
            captureClientException(err)
            startTransition(() =>
              setError('No pudimos guardar el evento. Revisá tu internet y probá de nuevo.'),
            )
          }
        })
      // Con una fecha sin precio cargado el total no se puede calcular: no se pregunta.
      const allPriced = multiDates.every(
        (d) => priceForRange(pricing, d, timeStart, timeEnd) != null,
      )
      confirmIfHigh(
        [
          {
            cents: priceMode === 'free' ? null : multiTotalOverride,
            referenceCents: allPriced ? multiDefaultTotal : null,
            unit: ' en total',
            subject:
              multiDates.length === 1 ? 'esa fecha sale' : `las ${multiDates.length} fechas salen`,
          },
        ],
        saveDates,
      )
      return
    }

    if (repeatMode === 'weekly') {
      const weeklyAmount = weeklyAgreedCents ?? 0
      if (
        weeklyBillingMode !== 'per_session' &&
        weeklyInitialSettlement === 'caja' &&
        weeklyAmount <= 0
      ) {
        setError('Ingresá cuánto cobrás.')
        return
      }
      const sessionPrice =
        weeklyBillingMode === 'monthly' ? 0 : priceMode === 'free' ? 0 : (effectivePrice ?? 0)

      const weeklyData = {
        courtId: slot.courtId,
        ...(playerId ? { playerId } : {}),
        contactName: trimmedName,
        ...(trimmedPhone ? { contactPhone: trimmedPhone } : {}),
        viaWeeklyEvent: true,
        dayOfWeek,
        timeStart,
        timeEnd,
        pricePerSession: sessionPrice,
        billingMode: weeklyBillingMode,
        agreedAmount: weeklyBillingMode === 'per_session' ? 0 : weeklyAmount,
        ...(weeklyBillingMode !== 'per_session' && weeklyInitialSettlement !== 'later'
          ? {
              initialSettlement: {
                kind: (weeklyBillingMode === 'monthly' ? 'monthly' : 'pack') as 'monthly' | 'pack',
                paymentOrigin: weeklyInitialSettlement as 'caja' | 'already_settled',
                amount: weeklyAmount,
                ...(weeklyBillingMode === 'pack'
                  ? { creditsTotal: weeklyPackCredits }
                  : { month: weeklyMonth }),
                ...(weeklyInitialSettlement === 'caja'
                  ? {
                      charges: [{ amount: weeklyAmount, method: weeklyMethod }],
                    }
                  : {}),
                clientIdempotencyKey: weeklyKey,
              },
            }
          : {}),
        clientIdempotencyKey: weeklyKey,
        startsOn,
        ...(endsOn ? { endsOn } : {}),
      }

      const saveWeekly = () =>
        startTransition(async () => {
          try {
            const result = await createAbonadoAction(weeklyData)
            if (!result.success) {
              // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
              // render antes de que `pending` bajara, con los controles todavía deshabilitados.
              startTransition(() => setError(result.error))
              return
            }
            trackConfirmed({
              withPlayer: !!playerId,
              withDeposit:
                weeklyBillingMode !== 'per_session' && weeklyInitialSettlement === 'caja',
            })
            const conflicts = result.conflictDates ?? []
            toast({
              title: 'Evento semanal creado',
              description:
                `${result.slotsGenerated ?? 0} fechas agendadas.` +
                (conflicts.length > 0
                  ? ` Se saltearon por estar ocupadas: ${conflicts.map(toDdMm).join(', ')}.`
                  : ''),
              variant: 'success',
            })
            onSuccess()
          } catch (err) {
            captureClientException(err)
            const cajaCents =
              weeklyBillingMode !== 'per_session' && weeklyInitialSettlement === 'caja'
                ? weeklyAmount
                : 0
            startTransition(() =>
              setError(lostAltaMessage('evento semanal', trimmedName, cajaCents)),
            )
          }
        })
      confirmIfHigh(
        abonadoPriceChecks({
          billingMode: weeklyBillingMode,
          sessionCents: priceMode === 'free' ? null : manualPriceCents,
          agreedCents: weeklyAgreedCents,
          referenceCents: suggestedPrice,
          packCredits: weeklyPackCredits,
          hours: durationHours(timeStart, timeEnd),
        }),
        saveWeekly,
      )
      return
    }

    const data = {
      courtId: slot.courtId,
      date: slot.date,
      timeStart,
      timeEnd,
      type: 'spontaneous' as const,
      ...(playerId ? { playerId } : { guestName: trimmedName }),
      ...(!playerId && trimmedPhone ? { guestPhone: trimmedPhone } : {}),
      ...(priceMode === 'free'
        ? { priceOverride: 0 }
        : manualPriceCents != null
          ? { priceOverride: manualPriceCents }
          : {}),
      ...(priceMode === 'priced' && chargeChoice === 'already_settled'
        ? { markAlreadySettled: true }
        : priceMode === 'priced' && charging && chargeMethod && chargeAmount
          ? {
              depositMethod: chargeMethod,
              depositAmount: chargeAmount,
              depositStatus: 'paid' as const,
            }
          : {}),
    }

    const save = () =>
      startTransition(async () => {
        try {
          const result = await createBookingAction(data)
          if (!result.success) {
            startTransition(() => setError(result.error))
            return
          }
          trackConfirmed({
            withPlayer: !!playerId,
            withDeposit: priceMode === 'priced' && charging,
          })
          toast({
            title: 'Evento agendado',
            description: `${slot.courtName} · ${timeStart}–${timeEnd}`,
            variant: 'success',
          })
          onSuccess(result.booking)
        } catch (err) {
          captureClientException(err)
          startTransition(() =>
            setError('No pudimos guardar el evento. Revisá tu internet y probá de nuevo.'),
          )
        }
      })
    confirmIfHigh(
      [
        {
          cents: priceMode === 'free' ? null : manualPriceCents,
          referenceCents: suggestedPrice,
          subject: slotsSubject(durationHours(timeStart, timeEnd)),
        },
      ],
      save,
    )
  }

  const weeklyCharging =
    weeklyBillingMode !== 'per_session' &&
    weeklyInitialSettlement === 'caja' &&
    (weeklyAgreedCents ?? 0) > 0
  const multiCharging = multiPaymentMode === 'caja' && effectiveMultiTotal > 0

  const primaryLabel =
    repeatMode === 'weekly'
      ? weeklyCharging
        ? `Crear y cobrar ${formatArs(weeklyAgreedCents ?? 0)}`
        : 'Crear evento semanal'
      : repeatMode === 'dates'
        ? multiCharging
          ? `Agendar y cobrar ${formatArs(effectiveMultiTotal)}`
          : `Agendar ${multiDates.length} ${multiDates.length === 1 ? 'fecha' : 'fechas'}`
        : charging && chargeAmount && chargeAmount > 0
          ? `Agendar y cobrar ${formatArs(chargeAmount)}`
          : priceMode === 'free' || effectivePrice == null
            ? 'Agendar evento'
            : `Agendar evento · ${formatArs(effectivePrice)}`

  const primaryIcon =
    (repeatMode === 'weekly' && weeklyCharging) ||
    (repeatMode === 'dates' && multiCharging) ||
    (repeatMode === 'once' && charging) ? (
      <MoneyIcon aria-hidden />
    ) : repeatMode === 'weekly' ? (
      <RepeatIcon aria-hidden />
    ) : (
      <CalendarPlusIcon aria-hidden />
    )

  // "Sin costo" va como link en el renglón del precio y no como un renglón propio: el evento casi
  // siempre se cobra y así el modal entra sin scroll en una notebook.
  const freeLink = (
    <button
      type="button"
      onClick={() => handlePriceModeChange('free')}
      className={buttonVariants({ variant: 'link', size: 'sm' })}
    >
      Sin costo
    </button>
  )
  const freeLine = (
    <div className="flex min-h-10 items-center gap-2 text-sm">
      <span className="text-base font-semibold text-foreground">Sin costo</span>
      <button
        type="button"
        onClick={() => handlePriceModeChange('priced')}
        className={buttonVariants({ variant: 'link', size: 'sm' })}
      >
        Ponerle precio
      </button>
    </div>
  )

  return (
    <>
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="gap-3">
          <SegmentedControl
            className="flex flex-wrap gap-1.5"
            aria-label="Tipo de evento"
            value={eventType ?? undefined}
            onValueChange={pickEventType}
            itemClassName={(active) => cn(tickChip(active), 'px-3')}
            options={EVENT_TYPES.map((t) => ({ value: t, label: t }))}
          />

          <ContactField
            ref={nameInputRef}
            idBase="evento-contacto"
            nameLabel="Nombre del evento"
            namePlaceholder={NAME_PLACEHOLDER[eventType ?? 'Escuelita']}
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

          <SegmentedControl
            className="grid grid-cols-3 gap-1.5"
            aria-label="Cada cuánto"
            value={repeatMode}
            onValueChange={handleRepeatModeChange}
            itemClassName={(active) => cn(tickChip(active), 'px-2')}
            options={[
              { value: 'once', label: 'Una vez' },
              { value: 'dates', label: 'Varias fechas' },
              { value: 'weekly', label: 'Cada semana' },
            ]}
          />

          <div className="space-y-1.5">
            {repeatMode === 'weekly' && (
              <VigenciaLine
                heading={everyWeekdayLabel(dayOfWeek)}
                idPrefix="evento"
                startsOn={startsOn}
                onStartsOnChange={(next) => {
                  setStartsOn(next)
                  if (next.length >= 7) setWeeklyMonth(next.slice(0, 7))
                }}
                endsOn={endsOn}
                onEndsOnChange={setEndsOn}
                min={slot.date}
                dayOfWeek={dayOfWeek}
              />
            )}
            <TimeRangeRow
              idBase="evento"
              timeStart={timeStart}
              startOptions={startOptions}
              onStartChange={handleStartChange}
              timeEnd={timeEnd}
              endOptions={endOptions}
              onEndChange={handleEndChange}
            />
          </div>
          {repeatMode === 'once' && taken && (
            <Notice tone="warning" role="alert">
              Ese horario ya se ocupó. Elegí otro para seguir.
            </Notice>
          )}
          {repeatMode === 'dates' && (
            // Las fechas elegidas y los botones para sumar más, en un mismo renglón.
            <div className="flex flex-wrap items-center gap-1.5">
              {multiDates.map((d) => (
                <span
                  key={d}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground tabular-nums"
                >
                  {toDdMm(d)}
                  {multiDates.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Quitar ${toDdMm(d)}`}
                      onClick={() => removeMultiDate(d)}
                      className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                    >
                      <XIcon className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}
              <div className="w-40">
                {/* Siempre vacío: elegir un día lo suma a la lista y el campo vuelve a "Agregar fecha". */}
                <DatePicker
                  id="evento-agregar-fecha"
                  value=""
                  min={slot.date}
                  clearable={false}
                  disabled={multiDates.length >= 15}
                  placeholder="Agregar fecha"
                  onChange={addMultiDate}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="px-2.5"
                onClick={() => addMultiDate(addDays(multiDates[multiDates.length - 1]!, 7))}
                disabled={multiDates.length >= 15}
              >
                <PlusIcon aria-hidden />1 semana
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="px-2.5"
                onClick={() => addMultiDate(addDays(multiDates[multiDates.length - 1]!, 1))}
                disabled={multiDates.length >= 15}
              >
                <PlusIcon aria-hidden />1 día
              </Button>
            </div>
          )}

          {repeatMode !== 'weekly' && priceMode === 'free' && freeLine}

          {repeatMode === 'once' && priceMode === 'priced' && (
            <>
              <PriceLine
                extra={freeLink}
                inputId="evento-precio"
                inputLabel="Precio del evento"
                prefix="Precio"
                suggestedCents={suggestedPrice}
                manualCents={manualPriceCents}
                onManualChange={setManualPriceCents}
                editing={priceEditing}
                onEditingChange={setPriceEditing}
                missingHint="Este horario no tiene precio cargado en la grilla."
                aside={
                  <ChargeToggle
                    open={chargeChoice !== 'none'}
                    onOpen={() => {
                      setChargeChoice('full')
                      setChargeMethod('cash')
                      setChargeAmount(effectivePrice ?? null)
                    }}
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
            </>
          )}

          {repeatMode === 'dates' && priceMode === 'priced' && (
            <>
              <PriceLine
                extra={freeLink}
                inputId="evento-multi-total"
                inputLabel={
                  multiDates.length === 1
                    ? 'Total por la fecha'
                    : `Total por las ${multiDates.length} fechas`
                }
                prefix="Total"
                suggestedCents={multiDefaultTotal}
                manualCents={multiTotalOverride}
                onManualChange={setMultiTotalOverride}
                editing={multiTotalEditing}
                onEditingChange={setMultiTotalEditing}
                aside={
                  <ChargeToggle
                    open={multiPaymentMode !== 'unpaid'}
                    onOpen={() => setMultiPaymentMode('caja')}
                    onClose={() => setMultiPaymentMode('unpaid')}
                  />
                }
              />
              {multiPaymentMode !== 'unpaid' && (
                <div className="space-y-2">
                  <SegmentedControl
                    className="flex flex-wrap gap-1.5"
                    aria-label="Cómo quedan las fechas"
                    value={multiPaymentMode}
                    onValueChange={setMultiPaymentMode}
                    itemClassName={tickChip}
                    options={[
                      { value: 'caja', label: 'Cobrar todo' },
                      { value: 'already_settled', label: 'Ya lo pagó antes' },
                    ]}
                  />
                  {multiPaymentMode === 'caja' ? (
                    <PaymentMethodChips
                      aria-label="Medio de pago"
                      value={multiMethod}
                      onValueChange={setMultiMethod}
                      dot={false}
                      className={METHOD_ROW}
                    />
                  ) : (
                    <p className="text-[13px] leading-snug text-muted-foreground">
                      Las fechas quedan pagas y no suman plata a Caja hoy.
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {repeatMode === 'weekly' && (
            <>
              <CompactBillingFields
                idPrefix="evento-semanal"
                billingMode={weeklyBillingMode}
                onBillingModeChange={setWeeklyBillingMode}
                pricePerSessionCents={priceMode === 'free' ? 0 : manualPriceCents}
                suggestedPriceCents={priceMode === 'free' ? 0 : suggestedPrice}
                priceEditing={priceEditing}
                onPriceEditingChange={setPriceEditing}
                onPricePerSessionChange={setManualPriceCents}
                agreedAmountCents={weeklyAgreedCents}
                onAgreedAmountChange={setWeeklyAgreedCents}
                initialSettlement={weeklyInitialSettlement}
                onInitialSettlementChange={setWeeklyInitialSettlement}
                packCredits={weeklyPackCredits}
                onPackCreditsChange={setWeeklyPackCredits}
                month={weeklyMonth}
                onMonthChange={setWeeklyMonth}
                baseYearMonth={startsOn.slice(0, 7)}
                method={weeklyMethod}
                onMethodChange={setWeeklyMethod}
                perSessionPriceVisible={priceMode === 'priced'}
                perSessionExtra={freeLink}
                perSessionFallback={freeLine}
              />
              {/* Por mes o pack con "Sin costo": que siga a mano la salida a "Ponerle precio". */}
              {priceMode === 'free' && weeklyBillingMode !== 'per_session' && freeLine}
            </>
          )}
        </DialogBody>

        <FormFooter
          label={primaryLabel}
          icon={primaryIcon}
          onCancel={onClose}
          isPending={isPending}
          disabled={
            isPending ||
            (repeatMode === 'once' && (taken || priceMissing)) ||
            (repeatMode === 'weekly' &&
              weeklyBillingMode !== 'monthly' &&
              priceMode !== 'free' &&
              priceMissing)
          }
          error={error}
        />
      </form>
      {highPriceDialog}
    </>
  )
}
