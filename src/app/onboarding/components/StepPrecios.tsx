'use client'

import { useState, useTransition } from 'react'
import { ChoiceCards } from '@/components/ui/choice-cards'
import { SelectMenu } from '@/components/ui/select-menu'
import { DEFAULT_CUT_HOUR, type WizardPricesInput } from '@/modules/onboarding/onboarding.schema'
import { stepPath } from '@/modules/onboarding/onboarding.steps'
import type { WizardActionResult } from '../actions'
import { useWizardNavigation } from './use-wizard-navigation'
import { PriceInput } from './PriceInput'
import { STEP_ERROR_ID, StepScreen } from './StepScreen'

type FormatRow = { format: number; count: number }
type PriceDraft = { dayPrice: number; nightPrice?: number }

type Props = {
  /** Un precio por pantalla, en este orden (formatos de menor a mayor). */
  formats: readonly FormatRow[]
  /** Precios ya cargados (revisita), por formato. */
  initialPrices?: Record<string, PriceDraft>
  initialCutHour?: number
  action: (input: WizardPricesInput) => Promise<WizardActionResult>
  /** "Atrás" desde la primera pantalla. Sin esto vuelve al paso anterior del wizard por ruta. */
  onBack?: () => void
  /** Link de "Atrás" en la primera pantalla. Por defecto, el paso anterior del alta. */
  backHref?: string
}

type Row = {
  dayPrice: number | null
  different: boolean
  nightPrice: number | null
  /** Formato del que se copió el precio al llegar a esta pantalla, mientras no lo toque. */
  copiedFrom?: number
}

/** Corte "desde las": de las 12 a las 23. */
const CUT_OPTIONS = Array.from({ length: 12 }, (_, i) => {
  const hour = 12 + i
  return { value: String(hour), label: `${String(hour).padStart(2, '0')}:00` }
})

const NIGHT_OPTIONS = [
  { value: 'no', label: 'No, es el mismo precio' },
  { value: 'yes', label: 'Sí, de noche cobro distinto' },
] as const

const isMissing = (cents: number | null) => cents === null || cents <= 0

/** Qué le falta a la pantalla para seguir, o null si está completa. */
function rowProblem(row: Row): string | null {
  if (isMissing(row.dayPrice)) return 'Cargá cuánto cobrás el turno.'
  if (row.different && isMissing(row.nightPrice)) return 'Cargá cuánto cobrás el turno de noche.'
  return null
}

/**
 * El formato siguiente arranca con el precio de este si todavía no tiene uno: casi siempre
 * cuestan parecido, y corregir un número es más rápido que tipearlo de cero. Si ya era una
 * copia que nadie tocó, se vuelve a copiar: después de "Atrás" y cambiar este precio, el
 * aviso "Te dejamos el precio de…" no puede mostrar el viejo.
 */
function copyIntoNext(rows: Row[], index: number, format: number | undefined): Row[] {
  const source = rows[index]
  if (!source) return rows
  return rows.map((r, i) =>
    i === index + 1 && (r.dayPrice === null || r.copiedFrom !== undefined)
      ? {
          dayPrice: source.dayPrice,
          different: source.different,
          nightPrice: source.nightPrice,
          copiedFrom: format,
        }
      : r,
  )
}

/** Lo que se manda al terminar la última pantalla (todas ya validadas). */
function buildPayload(
  formats: readonly FormatRow[],
  rows: readonly Row[],
  cutHour: number,
): WizardPricesInput {
  return {
    formats: formats.map((f, i) => {
      const r = rows[i]!
      return {
        format: f.format,
        count: f.count,
        dayPrice: r.dayPrice!,
        ...(r.different && r.nightPrice !== null ? { nightPrice: r.nightPrice } : {}),
      }
    }),
    ...(rows.some((r) => r.different) ? { cutHour } : {}),
  }
}

/** Con un solo formato el título no lo nombra. */
function screenText(current: FormatRow, multiple: boolean) {
  if (!multiple) return { title: '¿Cuánto cobrás el turno?', description: undefined }
  const courts = current.count === 1 ? 'cancha' : 'canchas'
  return {
    title: `¿Cuánto cobrás el turno de Fútbol ${current.format}?`,
    description: `Es el precio de tus ${current.count} ${courts} de Fútbol ${current.format}.`,
  }
}

/**
 * Una pantalla por formato elegido: "¿Cuánto cobrás el turno de Fútbol 5?" con
 * eco en vivo, y debajo "¿A la noche cobrás distinto?". El turno es de 60 minutos
 * fijo, así que no se pregunta la duración. Con un solo formato el título no
 * nombra el formato. Al terminar la última pantalla se crean las canchas.
 */
export function StepPrecios({
  formats,
  initialPrices,
  initialCutHour,
  action,
  onBack,
  backHref,
}: Props) {
  const [index, setIndex] = useState(0)
  const [rows, setRows] = useState<Row[]>(() =>
    formats.map((f) => {
      const saved = initialPrices?.[String(f.format)]
      return {
        dayPrice: saved?.dayPrice ?? null,
        different: saved?.nightPrice !== undefined,
        nightPrice: saved?.nightPrice ?? null,
      }
    }),
  )
  const [cutHour, setCutHour] = useState(initialCutHour ?? DEFAULT_CUT_HOUR)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const navigate = useWizardNavigation()

  const current = formats[index]
  const row = rows[index]
  if (!current || !row) return null
  const multiple = formats.length > 1
  // A cuál de los dos precios apunta el error de la pantalla, para marcar ese campo.
  const invalidDay = error !== null && isMissing(row.dayPrice)
  const invalidNight =
    error !== null && !isMissing(row.dayPrice) && row.different && isMissing(row.nightPrice)
  const { title, description } = screenText(current, multiple)

  function patch(next: Partial<Row>) {
    setError(null)
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, ...next, copiedFrom: undefined } : r)),
    )
  }

  function submit() {
    const problem = rowProblem(row)
    setError(problem)
    if (problem) return
    if (index < formats.length - 1) {
      setRows((prev) => copyIntoNext(prev, index, current.format))
      setIndex(index + 1)
      return
    }
    const payload = buildPayload(formats, rows, cutHour)
    startTransition(async () => {
      const result = await action(payload)
      if (!result.success) {
        startTransition(() => setError(result.error))
        return
      }
      navigate(result)
    })
  }

  return (
    <StepScreen
      title={title}
      description={description}
      onNext={submit}
      isPending={isPending}
      error={error}
      onBack={index > 0 ? () => setIndex(index - 1) : onBack}
      backHref={index === 0 ? (backHref ?? stepPath(3)) : undefined}
      focusHeading={index > 0}
    >
      <div className="space-y-8">
        <div>
          {row.copiedFrom !== undefined && (
            <p className="mb-2 text-sm text-muted-foreground">
              Te dejamos el precio de Fútbol {row.copiedFrom}. Si es otro, cambialo.
            </p>
          )}
          <PriceInput
            key={`price-${current.format}`}
            id={`precio-${current.format}`}
            label={`Precio del turno de Fútbol ${current.format}`}
            valueCents={row.dayPrice}
            onChange={(cents) => patch({ dayPrice: cents })}
            autoFocus={index === 0}
            aria-invalid={invalidDay || undefined}
            aria-describedby={invalidDay ? STEP_ERROR_ID : undefined}
          />
        </div>

        <NightPrice
          format={current.format}
          row={row}
          invalid={invalidNight}
          cutHour={cutHour}
          onCutHour={setCutHour}
          shared={multiple}
          onPatch={patch}
        />
      </div>
    </StepScreen>
  )
}

/** "¿A la noche cobrás distinto?" y, si sí, el precio de noche y desde qué hora. */
function NightPrice({
  format,
  row,
  invalid,
  cutHour,
  onCutHour,
  shared,
  onPatch,
}: {
  format: number
  row: Row
  invalid: boolean
  cutHour: number
  onCutHour: (hour: number) => void
  /** Hay más de un formato: la hora de corte es una sola para todos. */
  shared: boolean
  onPatch: (next: Partial<Row>) => void
}) {
  return (
    <section aria-labelledby={`noche-${format}`} className="space-y-3">
      <h3 id={`noche-${format}`} className="text-base font-semibold text-foreground">
        ¿A la noche cobrás distinto?
      </h3>
      <ChoiceCards
        aria-label="¿A la noche cobrás distinto?"
        options={NIGHT_OPTIONS}
        value={row.different ? 'yes' : 'no'}
        onChange={(v) => onPatch({ different: v === 'yes' })}
      />
      {row.different && (
        <div className="space-y-4 pt-1">
          <div>
            <p className="mb-1.5 text-sm font-medium text-foreground">Precio de noche</p>
            <PriceInput
              key={`night-${format}`}
              id={`precio-noche-${format}`}
              label={`Precio de noche del turno de Fútbol ${format}`}
              valueCents={row.nightPrice}
              onChange={(cents) => onPatch({ nightPrice: cents })}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? STEP_ERROR_ID : undefined}
            />
          </div>
          <div>
            <label
              htmlFor={`corte-${format}`}
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Desde las
            </label>
            <SelectMenu
              id={`corte-${format}`}
              value={String(cutHour)}
              onChange={(v) => onCutHour(Number(v))}
              options={CUT_OPTIONS}
            />
            {shared && (
              // La hora de corte es una sola: cambiarla acá la cambia en los otros formatos.
              <p className="mt-1.5 text-sm text-muted-foreground">
                La hora vale para todas tus canchas.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
