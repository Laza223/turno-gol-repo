'use client'

import { useState, useTransition } from 'react'
import { DeviceMobileIcon, NotePencilIcon, SparkleIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { cn } from '@/lib/utils'
import type { WizardProfileInput } from '@/modules/onboarding/onboarding.schema'
import { stepPath } from '@/modules/onboarding/onboarding.steps'
import type { WizardActionResult } from '../actions'
import { useWizardNavigation } from './use-wizard-navigation'
import { StepScreen } from './StepScreen'
import { SIGNUP_IDLE_CLASS } from './signup-style'

type Intake = WizardProfileInput['bookingIntake']
type YesNo = 'yes' | 'no'
type Option<V extends string> = { value: V; label: string; icon?: React.ReactNode }

const INTAKE_OPTIONS: readonly Option<Intake>[] = [
  { value: 'notebook', label: 'En un cuaderno o planilla', icon: <NotePencilIcon /> },
  { value: 'whatsapp', label: 'Por WhatsApp', icon: <WhatsappIcon /> },
  { value: 'other_app', label: 'Con otra app', icon: <DeviceMobileIcon /> },
  { value: 'new', label: 'Recién abro', icon: <SparkleIcon /> },
]

const YES_NO: readonly Option<YesNo>[] = [
  { value: 'yes', label: 'Sí' },
  { value: 'no', label: 'No' },
]

type Props = {
  /** Respuestas ya guardadas (revisita). */
  initial?: Partial<{ bookingIntake: Intake; hasFixedTeams: boolean; canteenEnabled: boolean }>
  action: (input: WizardProfileInput) => Promise<WizardActionResult>
  /** "Atrás" a otra pantalla de la misma ruta (el alta pública). Sin esto, `backHref`. */
  onBack?: () => void
  /** Link de "Atrás". Por defecto, el paso anterior del alta. */
  backHref?: string
}

const toYesNo = (v: boolean | undefined): YesNo | null =>
  v === undefined ? null : v ? 'yes' : 'no'

/**
 * Una sola pantalla con las tres preguntas de cómo trabaja el complejo: cómo toma los
 * turnos hoy (ordena la lista de primeros pasos del panel), si tiene equipos fijos y si
 * tiene buffet (sin buffet, el panel no muestra la cantina). Antes eran tres pantallas
 * que avanzaban solas al tocar, justo antes de la cuenta, y un toque de más guardaba.
 *
 * Radios nativos y no `ChoiceCards`: acá elegir no avanza, así que las flechas pueden
 * cambiar la opción como en cualquier grupo de radios. Guarda recién con "Siguiente".
 * Diseño elegido el 2026-12-09 (.impeccable/mocks/2026-12-09-alta): cuatro opciones en
 * grilla y las dos de Sí o No en renglones, con el par a la derecha.
 */
export function StepTuComplejo({ initial, action, onBack, backHref }: Props) {
  const [intake, setIntake] = useState<Intake | null>(initial?.bookingIntake ?? null)
  const [fixed, setFixed] = useState<YesNo | null>(() => toYesNo(initial?.hasFixedTeams))
  const [canteen, setCanteen] = useState<YesNo | null>(() => toYesNo(initial?.canteenEnabled))
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const navigate = useWizardNavigation()

  function submit() {
    if (!intake) return setError('Elegí cómo tomás los turnos hoy.')
    if (!fixed) return setError('Contanos si tenés equipos fijos.')
    if (!canteen) return setError('Contanos si tenés buffet o kiosco.')
    const payload: WizardProfileInput = {
      bookingIntake: intake,
      hasFixedTeams: fixed === 'yes',
      canteenEnabled: canteen === 'yes',
    }
    setError(null)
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
      title="¿Cómo trabajás?"
      description="Con esto te mostramos solo lo que usás. Lo cambiás cuando quieras."
      onNext={submit}
      isPending={isPending}
      error={error}
      onBack={onBack}
      backHref={backHref ?? stepPath(4)}
    >
      <RadioTiles
        name="booking-intake"
        legend="¿Cómo tomás los turnos hoy?"
        options={INTAKE_OPTIONS}
        value={intake}
        onChange={(v) => {
          setIntake(v)
          setError(null)
        }}
      />
      <div className="mt-5 border-t border-white/9">
        <YesNoRow
          name="fixed-teams"
          question="¿Tenés equipos fijos?"
          hint="Juegan todas las semanas."
          value={fixed}
          onChange={(v) => {
            setFixed(v)
            setError(null)
          }}
        />
        <YesNoRow
          name="canteen"
          question="¿Tenés buffet o kiosco?"
          hint="Si no, el panel no te muestra la cantina."
          value={canteen}
          onChange={(v) => {
            setCanteen(v)
            setError(null)
          }}
        />
      </div>
    </StepScreen>
  )
}

/** Radio nativo invisible que cubre la opción entera: el toque cae en el radio mismo. */
const RADIO_COVER =
  'absolute inset-0 m-0 cursor-pointer appearance-none rounded-[inherit] opacity-0'

/** Cuatro opciones en grilla de dos, con el ícono arriba y el mismo "elegido" que las canchas. */
function RadioTiles<V extends string>({
  name,
  legend,
  options,
  value,
  onChange,
}: {
  name: string
  legend: string
  options: readonly Option<V>[]
  value: V | null
  onChange: (value: V) => void
}) {
  return (
    <fieldset>
      <legend className="text-base font-semibold text-foreground">{legend}</legend>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {options.map((option) => {
          const selected = option.value === value
          return (
            <label
              key={option.value}
              className={cn(
                'relative flex min-h-[4.25rem] cursor-pointer flex-col justify-between gap-2 rounded-xl border p-3 text-sm font-medium leading-tight text-foreground transition-colors has-focus-visible:ring-2 has-focus-visible:ring-emerald-400',
                selected ? 'signup-lit' : SIGNUP_IDLE_CLASS,
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className={RADIO_COVER}
              />
              {option.icon && (
                <span
                  aria-hidden
                  className={cn(
                    '[&_svg]:size-5',
                    selected ? 'text-emerald-300' : 'text-muted-foreground',
                  )}
                >
                  {option.icon}
                </span>
              )}
              <span>{option.label}</span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/**
 * Pregunta de Sí o No en un renglón: la pregunta a la izquierda y el par a la derecha.
 * `radiogroup` con nombre y ayuda (un `legend` no se puede poner al lado de las opciones).
 */
function YesNoRow({
  name,
  question,
  hint,
  value,
  onChange,
}: {
  name: string
  question: string
  hint: string
  value: YesNo | null
  onChange: (value: YesNo) => void
}) {
  const questionId = `${name}-question`
  const hintId = `${name}-hint`
  return (
    <div
      role="radiogroup"
      aria-labelledby={questionId}
      aria-describedby={hintId}
      className="flex items-center justify-between gap-3 border-b border-white/9 py-3.5"
    >
      <div className="min-w-0">
        <p id={questionId} className="text-base font-semibold text-foreground">
          {question}
        </p>
        <p id={hintId} className="mt-0.5 text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
      <div className="flex shrink-0 gap-0.5 rounded-full border border-white/22 p-[3px]">
        {YES_NO.map((option) => {
          const selected = option.value === value
          return (
            <label
              key={option.value}
              className={cn(
                'relative grid h-[42px] min-w-14 cursor-pointer place-items-center rounded-full border px-3 text-[15px] font-semibold transition-colors has-focus-visible:ring-2 has-focus-visible:ring-emerald-400',
                selected
                  ? 'signup-lit text-white'
                  : 'border-transparent text-slate-300 hover:bg-white/6',
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className={RADIO_COVER}
              />
              {option.label}
            </label>
          )
        })}
      </div>
    </div>
  )
}
