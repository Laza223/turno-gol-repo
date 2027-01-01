'use client'

import { useTransition, useState, useMemo, useRef, useEffect } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { captureClientException } from '@/lib/sentry-client'
import type {
  NewAbonadoState,
  PreviewAbonadoSlotsInput,
  PreviewAbonadoSlotsResult,
} from './actions'
import type { SearchAbonadoPlayersActionResult } from '../actions'
import type { PlayerSearchResult } from '@/modules/players/player-search.service'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Notice } from '@/components/ui/notice'
import { PhoneInput } from '@/components/ui/phone-input'
import Combobox, { type ComboboxOption } from '@/components/ui/combobox'
import DatePicker from '@/components/ui/date-picker'
import { newChargeLine, type ChargeLine } from '@/components/admin/SplitPaymentFields'
import { lostAltaMessage } from '@/lib/unconfirmed-message'
import {
  AbonadoBillingFields,
  type InitialSettlementMode,
} from '@/components/booking/create-modal/AbonadoBillingFields'
import {
  abonadoPriceChecks,
  useHighPriceConfirm,
} from '@/components/booking/use-high-price-confirm'
import { durationHours } from '@/components/booking/create-modal/time-options'
import { priceForWeekdayRange } from '@/lib/booking/pricing'
import type { CourtPricingData } from '@/modules/courts/court.types'
import type { AbonadoBillingMode } from '@/modules/settlements/settlement.types'
import { formatArs, formatDayHeader } from '@/lib/format'
import { todayART } from '@/shared/time/art-date'
import {
  END_OF_DAY_MINS,
  endLabelFromMins,
  hhmmToMins,
  startLabelFromMins,
} from '@/shared/time/operating-day'
import { ArrowRightIcon, CheckCircleIcon, CheckIcon, WarningIcon } from '@phosphor-icons/react/ssr'
import { DecisionButtons } from '@/components/actions/decision-buttons'
import { Button } from '@/components/ui/button'
import { FormField, FormSection } from '@/components/ui/form-field'

export type SubmitNewAbonadoAction = (
  prevState: NewAbonadoState,
  formData: FormData,
) => Promise<NewAbonadoState>

export type PreviewAbonadoSlotsAction = (
  input: PreviewAbonadoSlotsInput,
) => Promise<PreviewAbonadoSlotsResult>

export type SearchAbonadoPlayersAction = (
  input: unknown,
) => Promise<SearchAbonadoPlayersActionResult>

const DAYS: ComboboxOption[] = [
  { value: '1', label: 'Lunes' },
  { value: '2', label: 'Martes' },
  { value: '3', label: 'Miércoles' },
  { value: '4', label: 'Jueves' },
  { value: '5', label: 'Viernes' },
  { value: '6', label: 'Sábado' },
  { value: '0', label: 'Domingo' },
]

/** Horas enteras 00:00 a 23:00 — los turnos arrancan en hora en punto (SLOT_DURATION_MINUTES = 60). */
const START_TIME_OPTIONS: ComboboxOption[] = Array.from({ length: 24 }, (_, h) => {
  const value = startLabelFromMins(h * 60)
  return { value, label: value }
})

const initial: NewAbonadoState = { status: 'idle' }

/**
 * Plural correcto del nombre de un día. Lunes/Martes/Miércoles/Jueves/Viernes
 * ya terminan en "s" y son invariables en plural ("los Lunes"); Sábado/Domingo
 * suman "s" ("Sábados"/"Domingos").
 */
function pluralizeDayLabel(label: string): string {
  return label.endsWith('s') ? label : `${label}s`
}

function getNextMatchingDate(fromDateStr: string | null, targetDayOfWeek: number): string {
  let base: Date
  if (fromDateStr && /^\d{4}-\d{2}-\d{2}$/.test(fromDateStr)) {
    const [y, m, d] = fromDateStr.split('-').map(Number)
    base = new Date(y!, m! - 1, d!)
  } else {
    base = new Date()
  }

  if (base.getDay() === targetDayOfWeek) {
    const y = base.getFullYear()
    const m = String(base.getMonth() + 1).padStart(2, '0')
    const d = String(base.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  const next = new Date(base)
  while (next.getDay() !== targetDayOfWeek) {
    next.setDate(next.getDate() + 1)
  }
  const y = next.getFullYear()
  const m = String(next.getMonth() + 1).padStart(2, '0')
  const d = String(next.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

type PreviewData = {
  dates: string[]
  conflicts: string[]
}

type FormValues = {
  courtId: string
  playerId: string | null
  dayOfWeek: string
  timeStart: string
  timeEnd: string
  contactName: string
  contactPhone: string
  billingMode: AbonadoBillingMode
  pricePerSessionCents: number
  agreedAmountCents: number
  initialSettlementJson?: string
  clientIdempotencyKey: string
  startsOn: string
}

export function PreviewSlotsView({
  dates,
  conflicts,
  onBack,
  onConfirm,
  isConfirming,
  error = null,
}: {
  dates: string[]
  conflicts: string[]
  onBack: () => void
  onConfirm: () => void
  isConfirming: boolean
  /** Por qué no volvió (o rechazaron) la confirmación; "Crear turno fijo" reintenta. */
  error?: string | null
}) {
  const conflictSet = new Set(conflicts)
  const goodCount = dates.length - conflicts.length
  const noSlots = goodCount === 0

  return (
    // Un bloque por tema (formularios, 2026-12-04): las fechas en su tarjeta, sin otra caja
    // adentro, y los botones en la suya.
    <div className="space-y-3">
      <FormSection>
        {/* El contador va al lado del título, fuera del h2: el título se lee solo. */}
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 className="text-base font-semibold text-foreground">Vista previa de fechas</h2>
            <Badge
              className="whitespace-nowrap"
              variant={noSlots ? 'destructive' : conflicts.length > 0 ? 'warning' : 'success'}
            >
              {goodCount} turno{goodCount !== 1 ? 's' : ''} libre{goodCount !== 1 ? 's' : ''}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Estas son las fechas que se cargan ahora. Después el sistema suma más solo mientras el
            turno fijo siga activo.
          </p>
        </div>
        {conflicts.length > 0 && (
          <Notice tone="warning" title="Atención:">
            Hay {conflicts.length} fecha
            {conflicts.length !== 1 ? 's' : ''} que ya{' '}
            {conflicts.length === 1 ? 'está ocupada' : 'están ocupadas'} por otra reserva.{' '}
            {conflicts.length === 1 ? 'Esa fecha se saltea' : 'Esas fechas se saltean'} al crear el
            turno fijo.
          </Notice>
        )}

        {noSlots && (
          <Notice tone="error">
            No se creará ningún turno porque todas las fechas coinciden con reservas existentes.
            Elegí otro horario o cancha.
          </Notice>
        )}

        <ul className="max-h-80 divide-y divide-border overflow-y-auto">
          {dates.map((d) => {
            const isConflict = conflictSet.has(d)
            return (
              <li key={d} className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-sm font-medium text-foreground">{formatDayHeader(d)}</span>
                {isConflict ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-400">
                    <WarningIcon className="h-3 w-3" aria-hidden="true" />
                    Ocupado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                    <CheckCircleIcon className="h-3 w-3" aria-hidden="true" />
                    Libre
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </FormSection>

      {error && <Notice tone="error">{error}</Notice>}

      {/* Crear no cobra: es un sí o no (rediseño de botones 2026-12-03). */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-xs md:p-6">
        <DecisionButtons
          no={{ label: 'Volver a editar', onClick: onBack }}
          yes={{
            label: 'Crear turno fijo',
            onClick: onConfirm,
            disabled: noSlots,
            pending: isConfirming,
            pendingLabel: 'Creando turno fijo…',
          }}
        />
      </div>
    </div>
  )
}

export default function AbonadoForm({
  courts,
  submitAction,
  previewAction,
  searchPlayersAction,
}: {
  courts: { id: string; name: string; pricing?: CourtPricingData }[]
  submitAction: SubmitNewAbonadoAction
  previewAction: PreviewAbonadoSlotsAction
  searchPlayersAction: SearchAbonadoPlayersAction
}) {
  const [phase, setPhase] = useState<'form' | 'preview'>('form')
  const [previewData, setPreviewData] = useState<PreviewData | null>(null)
  const [formValues, setFormValues] = useState<FormValues | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [isPreviewing, startPreviewTransition] = useTransition()
  const [isConfirming, startConfirmTransition] = useTransition()
  const { confirmIfHigh, highPriceDialog } = useHighPriceConfirm()

  // Form State
  const [courtId, setCourtId] = useState('')
  const [dayOfWeek, setDayOfWeek] = useState('1')
  const [startsOn, setStartsOn] = useState('')
  const [timeStart, setTimeStart] = useState('19:00')
  const [timeEnd, setTimeEnd] = useState('20:00')
  const [contactName, setContactName] = useState('')
  // El teléfono vivía SOLO en el FormData: al volver del preview tras un error de
  // validación el form se remonta y el campo salía vacío, mientras Nombre y Precio
  // conservaban su valor. El usuario corregía el nombre, reenviaba y se comía un
  // segundo error no relacionado ('Teléfono requerido') — 🟡 QA 2026-08-13.
  const [contactPhone, setContactPhone] = useState('')
  const [pricePerSessionCents, setPricePerSessionCents] = useState<number | null>(null)
  const [billingMode, setBillingMode] = useState<AbonadoBillingMode>('per_session')
  const [agreedAmountCents, setAgreedAmountCents] = useState<number | null>(null)
  const [initialSettlement, setInitialSettlement] = useState<InitialSettlementMode>('later')
  const [packCredits, setPackCredits] = useState(4)
  const [settlementMonth, setSettlementMonth] = useState(() => todayART().slice(0, 7))
  const [chargeLines, setChargeLines] = useState<ChargeLine[]>(() => [newChargeLine(null, 'cash')])
  // La misma mientras dure el formulario: si la respuesta del alta se pierde,
  // reintentar la repite y el servidor devuelve la que ya hizo.
  const [altaKey] = useState(() => crypto.randomUUID())

  // H124: autocomplete de jugador registrado sobre el campo Cliente — mismo
  // patrón que BookingFormModal (searchPlayersAction debounced). Elegir un
  // resultado vincula playerId Y pisa contactName con el nombre real; seguir
  // tipeando después de elegir desvincula (mismo comportamiento que Booking).
  const [playerId, setPlayerId] = useState<string | null>(null)
  const [playerResults, setPlayerResults] = useState<PlayerSearchResult[]>([])
  const [playerSearchOpen, setPlayerSearchOpen] = useState(false)
  const playerDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (playerDebounceRef.current) clearTimeout(playerDebounceRef.current)
    }
  }, [])

  function handleContactNameChange(next: string) {
    setContactName(next)
    setPlayerId(null)
    if (playerDebounceRef.current) clearTimeout(playerDebounceRef.current)
    const q = next.trim()
    if (q.length < 2) {
      setPlayerResults([])
      setPlayerSearchOpen(false)
      return
    }
    playerDebounceRef.current = setTimeout(() => {
      void (async () => {
        const result = await searchPlayersAction({ query: q })
        if (result.success) {
          setPlayerResults(result.players)
          setPlayerSearchOpen(result.players.length > 0)
        }
      })()
    }, 300)
  }

  function selectPlayer(player: PlayerSearchResult) {
    setPlayerId(player.id)
    setContactName(player.name)
    setPlayerResults([])
    setPlayerSearchOpen(false)
  }

  function clearPlayer() {
    setPlayerId(null)
  }

  const courtOptions: ComboboxOption[] = useMemo(
    () => courts.map((c) => ({ value: c.id, label: c.name })),
    [courts],
  )

  // Horas enteras desde timeStart+1h hasta medianoche inclusive (chk_time_valid:
  // un turno fijo nunca cruza medianoche, aunque dure varias horas).
  const endTimeOptions: ComboboxOption[] = useMemo(() => {
    const startMins = hhmmToMins(timeStart)
    const options: ComboboxOption[] = []
    for (let mins = startMins + 60; mins <= END_OF_DAY_MINS; mins += 60) {
      const value = endLabelFromMins(mins)
      options.push({ value, label: value === '24:00' ? '00:00 (medianoche)' : value })
    }
    return options
  }, [timeStart])

  const selectedCourtName = useMemo(() => {
    return courts.find((c) => c.id === courtId)?.name || 'Sin seleccionar'
  }, [courts, courtId])

  const selectedDayLabel = useMemo(() => {
    return DAYS.find((d) => d.value === dayOfWeek)?.label || 'Lunes'
  }, [dayOfWeek])

  const formattedStartsOn = useMemo(() => {
    if (!startsOn) return 'Sin seleccionar'
    const [y, m, d] = startsOn.split('-')
    return `${d}/${m}/${y}`
  }, [startsOn])

  const formattedPrice = useMemo(() => {
    if (billingMode === 'monthly') {
      return agreedAmountCents && agreedAmountCents > 0
        ? `${formatArs(agreedAmountCents)} por mes`
        : 'Por mes'
    }
    if (!pricePerSessionCents || pricePerSessionCents <= 0) return '$ 0'
    return formatArs(pricePerSessionCents)
  }, [billingMode, agreedAmountCents, pricePerSessionCents])

  const formattedTotal = useMemo(() => {
    if (billingMode === 'monthly') {
      return agreedAmountCents && agreedAmountCents > 0 ? formatArs(agreedAmountCents) : '$ 0'
    }
    if (billingMode === 'pack') {
      const total = agreedAmountCents ?? (pricePerSessionCents ?? 0) * packCredits
      return total > 0 ? formatArs(total) : '$ 0'
    }
    if (!pricePerSessionCents || pricePerSessionCents <= 0) return '$ 0'
    return formatArs(pricePerSessionCents * 4)
  }, [billingMode, agreedAmountCents, pricePerSessionCents, packCredits])

  function handlePreviewSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const fd = new FormData(form)

    const phoneFromForm = (fd.get('contactPhone') as string) ?? ''
    setContactPhone(phoneFromForm)

    const trimmedPhone = phoneFromForm.trim()
    const startDate = startsOn
    const tStart = (fd.get('timeStart') as string) || timeStart
    const tEnd = (fd.get('timeEnd') as string) || timeEnd

    if (!courtId) {
      setPreviewError('Elegí una cancha.')
      return
    }
    if (!startDate) {
      setPreviewError('Elegí la fecha de inicio.')
      return
    }
    if (!tStart || !tEnd) {
      setPreviewError('Elegí los horarios de inicio y fin.')
      return
    }
    if (billingMode !== 'monthly' && !trimmedPhone) {
      setPreviewError('Ingresá un teléfono de contacto.')
      return
    }
    if (billingMode !== 'monthly' && (pricePerSessionCents == null || pricePerSessionCents <= 0)) {
      setPreviewError('Ingresá el precio por turno.')
      return
    }

    const linesTotal = chargeLines.reduce((sum, l) => sum + (l.amountCents ?? 0), 0)
    if (billingMode !== 'per_session' && initialSettlement === 'caja') {
      const hasInvalid = chargeLines.some((l) => !l.amountCents || l.amountCents <= 0)
      if (chargeLines.length === 0 || hasInvalid || linesTotal <= 0) {
        setPreviewError('Ingresá el monto cobrado y su medio de pago.')
        return
      }
    }

    const settledAmount = initialSettlement === 'caja' ? linesTotal : (agreedAmountCents ?? 0)

    const initialSettlementPayload =
      billingMode === 'per_session' || initialSettlement === 'later'
        ? undefined
        : {
            kind: billingMode,
            paymentOrigin: initialSettlement,
            amount: settledAmount,
            ...(billingMode === 'pack'
              ? { creditsTotal: packCredits }
              : { month: settlementMonth }),
            ...(initialSettlement === 'caja'
              ? {
                  charges: chargeLines.map((l) => ({
                    amount: l.amountCents!,
                    method: l.method,
                  })),
                }
              : {}),
            clientIdempotencyKey: altaKey,
          }

    const values: FormValues = {
      courtId,
      playerId,
      dayOfWeek,
      timeStart: tStart,
      timeEnd: tEnd,
      contactName,
      contactPhone: trimmedPhone,
      billingMode,
      pricePerSessionCents: billingMode === 'monthly' ? 0 : (pricePerSessionCents ?? 0),
      agreedAmountCents: billingMode === 'per_session' ? 0 : settledAmount,
      ...(initialSettlementPayload
        ? { initialSettlementJson: JSON.stringify(initialSettlementPayload) }
        : {}),
      clientIdempotencyKey: altaKey,
      startsOn: startDate,
    }

    const input: PreviewAbonadoSlotsInput = {
      courtId: values.courtId,
      dayOfWeek: Number(values.dayOfWeek),
      timeStart: values.timeStart,
      timeEnd: values.timeEnd,
      startsOn: values.startsOn,
    }

    setPreviewError(null)
    const pricing = courts.find((c) => c.id === courtId)?.pricing
    const review = () =>
      startPreviewTransition(async () => {
        try {
          const result = await previewAction(input)
          if (!result.success) {
            // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
            // render antes de que `pending` bajara, con los controles todavía deshabilitados.
            startPreviewTransition(() => setPreviewError(result.error))
            return
          }
          setFormValues(values)
          setPreviewData({ dates: result.dates, conflicts: result.conflicts })
          setPhase('preview')
        } catch (err) {
          // Sin esto el corte desarmaba la pantalla, y con ella se iba la clave del alta.
          unstable_rethrow(err)
          captureClientException(err)
          startPreviewTransition(() =>
            setPreviewError('No pudimos revisar el horario. Revisá tu conexión.'),
          )
        }
      })
    confirmIfHigh(
      abonadoPriceChecks({
        billingMode,
        sessionCents: values.pricePerSessionCents,
        agreedCents: values.agreedAmountCents,
        referenceCents: pricing
          ? priceForWeekdayRange(pricing, Number(values.dayOfWeek), tStart, tEnd)
          : null,
        packCredits,
        hours: durationHours(tStart, tEnd),
      }),
      review,
    )
  }

  function handleConfirm() {
    if (!formValues) return
    const fd = new FormData()
    for (const [key, val] of Object.entries(formValues)) {
      // playerId es el único campo nullable: si no hay jugador vinculado no
      // se manda la clave (un '' no pasa z.guid().optional() del lado server).
      if (val == null) continue
      fd.set(key, String(val))
    }
    const cajaCents =
      billingMode !== 'per_session' && initialSettlement === 'caja'
        ? chargeLines.reduce((sum, l) => sum + (l.amountCents ?? 0), 0)
        : 0
    const retrying = confirmError !== null
    setConfirmError(null)
    startConfirmTransition(async () => {
      try {
        const result = await submitAction(initial, fd)
        if (result.status !== 'error') return
        // Reintentando un alta sin respuesta se queda acá: desde el formulario, la
        // vista previa contesta "ya existe" si el primer envío había entrado.
        if (retrying) {
          startConfirmTransition(() => setConfirmError(result.message))
          return
        }
        setPhase('form')
        setPreviewData(null)
        setPreviewError(result.message)
      } catch (err) {
        // El alta que sale bien termina en `redirect()`, que acá llega como excepción.
        unstable_rethrow(err)
        captureClientException(err)
        startConfirmTransition(() =>
          setConfirmError(lostAltaMessage('turno fijo', formValues.contactName, cajaCents)),
        )
      }
    })
  }

  if (phase === 'preview' && previewData) {
    return (
      <PreviewSlotsView
        dates={previewData.dates}
        conflicts={previewData.conflicts}
        onBack={() => {
          setPhase('form')
          setPreviewData(null)
          setConfirmError(null)
        }}
        onConfirm={handleConfirm}
        isConfirming={isConfirming}
        error={confirmError}
      />
    )
  }

  // La caja del campo, blanca como la de `Input` (formularios, 2026-12-04). text-base en el
  // celular: con menos de 16 px iOS hace zoom al enfocar.
  const fieldBase =
    'h-11 w-full rounded-lg border border-input bg-card text-base text-foreground transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-ring md:h-10 md:text-sm'

  const summaryRows: Array<[string, string]> = [
    ['Cancha', selectedCourtName],
    ['Frecuencia', pluralizeDayLabel(selectedDayLabel)],
    ['Horario', `${timeStart} a ${timeEnd === '24:00' ? '00:00' : timeEnd} hs`],
    ['Inicia', formattedStartsOn],
    ['Cliente', contactName || 'Sin especificar'],
    [billingMode === 'monthly' ? 'Acuerdo' : 'Precio por semana', formattedPrice],
    ...(billingMode !== 'per_session'
      ? [
          [
            billingMode === 'pack' ? `Pack de ${packCredits} turnos` : 'Total del mes',
            formattedTotal,
          ] as [string, string],
        ]
      : []),
  ]

  return (
    // Un bloque por tema (formularios, 2026-12-04): cada sección es su tarjeta, sin íconos ni
    // rótulos en mayúscula; el resumen va al costado en la compu y al final en el celular.
    <>
      <form onSubmit={handlePreviewSubmit}>
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-3 lg:gap-6">
          <div className="space-y-3 lg:col-span-2">
            <FormSection
              title="Turno fijo recurrente"
              description="Definí el día, horario y cancha de la reserva fija."
            >
              <FormField label="Cancha" htmlFor="courtId">
                <Combobox
                  id="courtId"
                  options={courtOptions}
                  value={courtId}
                  onChange={setCourtId}
                  placeholder="Elegí una cancha"
                  inputClassName={`${fieldBase} pl-3.5 pr-8`}
                  listboxLabel="Canchas disponibles"
                />
              </FormField>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-3">
                <FormField label="Día semanal" htmlFor="dayOfWeek">
                  <Combobox
                    id="dayOfWeek"
                    options={DAYS}
                    value={dayOfWeek}
                    onChange={(newDay) => {
                      setDayOfWeek(newDay)
                      const targetDay = Number(newDay)
                      if (!isNaN(targetDay)) {
                        setStartsOn((prev) => getNextMatchingDate(prev || null, targetDay))
                      }
                    }}
                    placeholder="Elegí un día"
                    inputClassName={`${fieldBase} pl-3.5 pr-8`}
                    listboxLabel="Días de la semana"
                  />
                </FormField>

                <FormField label="Empieza el" htmlFor="startsOn">
                  <DatePicker
                    id="startsOn"
                    value={startsOn}
                    onChange={setStartsOn}
                    // Un turno fijo son reservas a futuro: sin este piso se aceptaba una
                    // fecha pasada y se generaban reservas retroactivas que el trigger de
                    // 24h pasaba a 'completed' — partidos 'jugados' que nunca ocurrieron, y
                    // que ni pausar ni cancelar el abonado borran después (🟡 QA 2026-08-13).
                    min={todayART()}
                    allowedDayOfWeek={dayOfWeek !== '' ? Number(dayOfWeek) : undefined}
                    placeholder="Seleccionar fecha"
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <FormField label="Hora inicio" htmlFor="timeStart">
                  <Combobox
                    id="timeStart"
                    options={START_TIME_OPTIONS}
                    value={timeStart}
                    onChange={(val) => {
                      setTimeStart(val)
                      setTimeEnd(endLabelFromMins(hhmmToMins(val) + 60))
                    }}
                    placeholder="Seleccionar hora"
                    inputClassName={`${fieldBase} pl-3.5 pr-8 tabular-nums`}
                    listboxLabel="Horario de inicio"
                  />
                  <input type="hidden" name="timeStart" value={timeStart} />
                </FormField>

                <FormField label="Hora fin" htmlFor="timeEnd">
                  <Combobox
                    id="timeEnd"
                    options={endTimeOptions}
                    value={timeEnd}
                    onChange={setTimeEnd}
                    placeholder="Seleccionar hora"
                    inputClassName={`${fieldBase} pl-3.5 pr-8 tabular-nums`}
                    listboxLabel="Horario de fin"
                  />
                  <input type="hidden" name="timeEnd" value={timeEnd} />
                </FormField>
              </div>
            </FormSection>

            <FormSection
              title="Cliente y tarifa"
              description="Datos de contacto y tarifa por sesión."
            >
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-3">
                <div className="relative">
                  {/* F-021: era el único campo del form sin label asociada — un
                    lector de pantalla anunciaba "Nombre y apellido, requerido"
                    sin decir de quién. `htmlFor`/`id` como los otros seis. */}
                  <FormField label="Cliente" htmlFor="contactName">
                    <Input
                      id="contactName"
                      name="contactName"
                      required
                      autoComplete="off"
                      value={contactName}
                      onChange={(e) => handleContactNameChange(e.target.value)}
                      onFocus={() => {
                        if (playerResults.length > 0) setPlayerSearchOpen(true)
                      }}
                      onBlur={() => {
                        // Delay para que el mousedown de la opción llegue a disparar antes.
                        setTimeout(() => setPlayerSearchOpen(false), 150)
                      }}
                      placeholder="Nombre y apellido"
                      // H124: mismo tratamiento a11y que el autocomplete de BookingFormModal
                      // (role=combobox — aria-expanded/aria-autocomplete no valen en un
                      // textbox pelado, axe: aria-allowed-attr).
                      role="combobox"
                      aria-expanded={playerSearchOpen}
                      aria-autocomplete="list"
                      aria-controls={
                        playerSearchOpen && playerResults.length > 0
                          ? 'abonadoPlayerSearchResults'
                          : undefined
                      }
                    />
                    {playerId && (
                      <p className="flex items-center gap-1.5 text-[13px] text-emerald-700 dark:text-emerald-400">
                        <CheckIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Vinculado a un jugador registrado.</span>
                        <button
                          type="button"
                          onClick={clearPlayer}
                          className="cursor-pointer underline underline-offset-2 hover:text-emerald-800 dark:hover:text-emerald-300"
                        >
                          Quitar
                        </button>
                      </p>
                    )}
                  </FormField>
                  {playerSearchOpen && playerResults.length > 0 && (
                    <ul
                      id="abonadoPlayerSearchResults"
                      role="listbox"
                      aria-label="Jugadores encontrados"
                      className="absolute z-20 mt-1 max-h-48 w-full space-y-0.5 overflow-y-auto rounded-xl border border-border/90 bg-popover p-1 text-popover-foreground shadow-xl backdrop-blur-xl"
                    >
                      {playerResults.map((p) => (
                        <li key={p.id} role="none">
                          <button
                            type="button"
                            role="option"
                            aria-selected={false}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => selectPlayer(p)}
                            className="flex w-full cursor-pointer flex-col items-start rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-accent"
                          >
                            <span className="truncate font-medium text-foreground">{p.name}</span>
                            <span className="truncate text-muted-foreground">{p.email}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <FormField
                  label="Teléfono"
                  htmlFor="contactPhone"
                  optional={billingMode === 'monthly'}
                >
                  <PhoneInput
                    id="contactPhone"
                    name="contactPhone"
                    defaultValue={contactPhone}
                    required={billingMode !== 'monthly'}
                  />
                </FormField>
              </div>

              <AbonadoBillingFields
                idPrefix="nuevo-abonado"
                billingMode={billingMode}
                onBillingModeChange={setBillingMode}
                pricePerSessionCents={pricePerSessionCents}
                suggestedPriceCents={null}
                priceEditing={true}
                onPriceEditingChange={() => {}}
                onPricePerSessionChange={setPricePerSessionCents}
                agreedAmountCents={agreedAmountCents}
                onAgreedAmountChange={setAgreedAmountCents}
                initialSettlement={initialSettlement}
                onInitialSettlementChange={setInitialSettlement}
                packCredits={packCredits}
                onPackCreditsChange={setPackCredits}
                month={settlementMonth}
                onMonthChange={setSettlementMonth}
                baseYearMonth={startsOn ? startsOn.slice(0, 7) : todayART().slice(0, 7)}
                chargeLines={chargeLines}
                onChargeLinesChange={setChargeLines}
                allowFreeMonthly={true}
                emptyPriceHint={null}
                perSessionLabel="Precio por turno (pesos)"
              />
            </FormSection>

            {previewError && <Notice tone="error">{previewError}</Notice>}
          </div>

          {/* El resumen en vivo: su propia tarjeta, al costado en la compu (fija) y al final en el
            celular, con el botón de seguir. */}
          <FormSection title="Resumen del turno fijo" className="lg:sticky lg:top-6">
            <dl className="divide-y divide-border text-sm">
              {summaryRows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 py-2.5 first:pt-0">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="truncate text-right font-medium text-foreground tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-[13px] leading-snug text-muted-foreground">
              Al continuar, revisamos qué fechas están libres antes de crear el turno fijo.
            </p>
            <Button type="submit" isLoading={isPreviewing} className="w-full">
              {isPreviewing ? 'Procesando...' : 'Continuar'}
              {!isPreviewing && <ArrowRightIcon aria-hidden="true" />}
            </Button>
          </FormSection>
        </div>
      </form>
      {highPriceDialog}
    </>
  )
}
