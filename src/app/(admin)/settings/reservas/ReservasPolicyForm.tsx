'use client'

import { useActionState, useState } from 'react'
import Link from 'next/link'
import { CaretDownIcon, EyeIcon } from '@phosphor-icons/react/ssr'
import { Input } from '@/components/ui/input'
import { FormField, FormQuestion, FormSection } from '@/components/ui/form-field'
import { choiceChipClass, SegmentedControl } from '@/components/ui/segmented-control'
import { Notice } from '@/components/ui/notice'
import { SubmitButton } from '@/components/ui/submit-button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { formatArs } from '@/lib/format'
import { cn } from '@/lib/utils'
import { addDays, artTodayStr } from '@/shared/dates/art'
import {
  DEFAULT_CANCELLATION_HOURS_BEFORE,
  LATE_CANCEL_BAN_DAYS,
  LATE_CANCEL_WINDOW_DAYS,
} from '@/shared/constants'
import type { TenantSettings } from '@/modules/tenants/tenant.types'
import type { PolicyActionResult } from './actions'
import { useSuccessToast } from '../use-success-toast'

/** De a dos (Sí / No, Cobrar seña / Sin seña): con circulito (rediseño de botones 2026-12-03). */
const pairClass = (active: boolean) => cn(choiceChipClass(active), 'px-5 text-sm')
/** De a tres o más (30 %, 50 %…; 2 hs, 6 hs…): sin circulito, la elegida con tilde. */
const chipClass = (active: boolean) => cn(choiceChipClass(active, { dot: false }), 'px-4 text-sm')

const INITIAL_STATE: PolicyActionResult = { success: true }

/** "YYYY-MM-DD" → "mié 17 de septiembre". Parseo a mediodía UTC para no depender
 * del huso horario del browser. */
const DOW_FORMATTER = new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: 'UTC' })
const DAY_MONTH_FORMATTER = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})
function formatShortDate(dateStr: string): string {
  const dt = new Date(`${dateStr}T12:00:00Z`)
  return `${DOW_FORMATTER.format(dt)} ${DAY_MONTH_FORMATTER.format(dt)}`
}

/**
 * Qué pasa con la seña según el plazo elegido. `hours_before` no limita cuándo
 * se cancela: el jugador cancela hasta que termina el turno. Lo que decide es
 * si la seña pagada se le devuelve —la devuelve el complejo y queda anotada en
 * Caja › Cuentas, TurnoGol no reembolsa por API— o queda para el complejo
 * (`booking.cancellation.ts`: `inPolicy` → `registerRefundDue`).
 */
function refundConsequence(hours: number): string {
  if (hours === 0)
    return 'Si cancela antes de que empiece el turno, le devolvés la seña vos (te queda anotada en Caja › Cuentas). Si ya empezó, queda para el complejo.'
  return `Si cancela con más de ${hours} h, le devolvés la seña vos (te queda anotada en Caja › Cuentas). Con menos, queda para el complejo.`
}

/** Umbrales de "cancela a último momento" que ofrece el form (0 = no penalizar). */
const LATE_CANCEL_PRESETS = [0, 2, 4, 6, 12, 24]

/**
 * La escalera de la cancelación tardía en criollo (decisión 2026-10-21): solo existe sin
 * seña, porque con seña ya hay plata en juego y la regla es la de la devolución.
 */
function lateCancelConsequence(hours: number): string {
  const [first, max] = LATE_CANCEL_BAN_DAYS
  return `Si un jugador cancela con menos de ${hours} h: la primera vez le avisamos. Si vuelve a pasar en ${LATE_CANCEL_WINDOW_DAYS} días, no puede reservar online por ${first} días; desde la tercera, ${max} días. A los ${LATE_CANCEL_WINDOW_DAYS} días sin cancelar tarde, arranca de cero. Lo podés levantar vos desde Jugadores.`
}

/** Firma de la Server Action que consume el form. */
export type UpdateReservasPolicy = (
  prevState: PolicyActionResult,
  formData: FormData,
) => Promise<PolicyActionResult>

/**
 * Form cliente de Reservas y seña (#21; antes "Políticas de Reserva"). Consume el PolicyActionResult vía
 * useActionState para mostrar error/éxito y usa SubmitButton para el estado de carga.
 * Utiliza selectores de chips premium para una experiencia fluida e interactiva.
 *
 * La action llega por PROP, no por import. El módulo './actions' es `'use server'`
 * y arrastra drizzle/postgres y `node:async_hooks` (vía request-context), así que
 * importarlo como valor lo mete en el grafo de cualquier bundle de browser
 * (Storybook) y lo rompe. El type import sí es seguro: se borra en compilación.
 */
export function ReservasPolicyForm({
  s,
  action,
  mpConnected = true,
  examplePriceCents = null,
}: {
  s: TenantSettings
  action: UpdateReservasPolicy
  /**
   * 🔴 F-003 (QA de producción 2026-08-17): sin MercadoPago conectado no hay con
   * qué cobrar la seña, así que el checkout público deja la reserva en
   * `pending_payment` hasta que expira sola. El control se bloquea acá y la
   * Server Action rechaza el mismo caso — la UI evita la trampa, la action es
   * la que garantiza que no se pueda guardar por POST directo.
   */
  mpConnected?: boolean
  /**
   * Precio "típico" (moda, en centavos) entre las canchas del tenant — solo
   * para el panel "Así lo ve el jugador". `null` si el complejo todavía no
   * cargó canchas/precios: el panel muestra un estado genérico, sin inventar
   * una cifra. Nunca se persiste ni viaja a la Server Action.
   */
  examplePriceCents?: number | null
}) {
  const [state, formAction] = useActionState(action, INITIAL_STATE)
  useSuccessToast(state, 'Cambios guardados.')

  // Toggle states for boolean settings. Sin MP conectado la seña queda forzada
  // en "Sin seña", aunque el tenant tenga `requires_deposit=true` guardado de
  // antes (se pudo activar mientras el gate no existía).
  const [requiresDeposit, setRequiresDeposit] = useState(
    mpConnected ? s.requires_deposit !== false : false,
  )
  const [allowOnlineBooking, setAllowOnlineBooking] = useState(s.allow_online_booking !== false)

  // Deposit percentage states. Un tenant en "Sin seña" puede tener
  // deposit_percentage=0 guardado (fuera del rango válido 10-100): si no se
  // clampea acá, al activar "Requerir seña" por primera vez el input "Otro"
  // arranca precargado con "0", por debajo del min=10 del campo.
  const initialDeposit = s.deposit_percentage ?? 30
  const isPresetDeposit = [30, 50, 100].includes(initialDeposit)
  const isValidCustomDeposit = initialDeposit >= 10 && initialDeposit <= 100
  const [selectedPercentage, setSelectedPercentage] = useState<number | 'other'>(
    isPresetDeposit ? initialDeposit : isValidCustomDeposit ? 'other' : 30,
  )
  const [customPercentage, setCustomPercentage] = useState<string>(
    isPresetDeposit || !isValidCustomDeposit ? '30' : String(initialDeposit),
  )

  // Anticipación para reservar. Controlado (a diferencia del resto de los
  // inputs numéricos simples del repo) porque el panel lateral y la frase de
  // consecuencia de abajo necesitan el valor en vivo, mientras el admin lo
  // edita y ANTES de guardar.
  const [advanceDaysInput, setAdvanceDaysInput] = useState<string>(
    String(s.booking_advance_days ?? 6),
  )

  // Anticipación mínima (pedido de El Vagón: le reservaban a último momento).
  // Controlado por la misma razón que los días: la vista previa lo lee en vivo.
  const [minAdvanceHoursInput, setMinAdvanceHoursInput] = useState<string>(
    String(s.booking_min_advance_hours ?? 0),
  )

  // Cancellation hours states
  const initialHours = s.cancellation_policy?.hours_before ?? DEFAULT_CANCELLATION_HOURS_BEFORE
  const isPresetHours = [0, 2, 6, 12, 24].includes(initialHours)
  const [selectedHours, setSelectedHours] = useState<number | 'other'>(
    isPresetHours ? initialHours : 'other',
  )
  const [customHours, setCustomHours] = useState<string>(
    isPresetHours ? '12' : String(initialHours),
  )

  // Cancelación a último momento (solo sin seña). Un valor guardado fuera de los presets
  // (lo puede dejar soporte) se ofrece como un chip más: guardar no lo cambia en silencio.
  const [lateCancelHours, setLateCancelHours] = useState<number>(s.late_cancel_hours ?? 0)
  const lateCancelOptions = [...new Set([...LATE_CANCEL_PRESETS, lateCancelHours])].sort(
    (a, b) => a - b,
  )

  // Derivados en vivo, compartidos entre las frases de consecuencia inline y
  // el panel "Así lo ve el jugador" — todos leen el mismo estado de arriba.
  const advanceDaysNum = Number(advanceDaysInput)
  const validAdvanceDays =
    Number.isFinite(advanceDaysNum) && advanceDaysNum > 0 ? advanceDaysNum : null

  const minAdvanceHoursNum = Number(minAdvanceHoursInput)
  const validMinAdvanceHours =
    Number.isInteger(minAdvanceHoursNum) && minAdvanceHoursNum >= 0 && minAdvanceHoursNum <= 48
      ? minAdvanceHoursNum
      : null

  const cancelHoursNum = selectedHours === 'other' ? Number(customHours) : selectedHours
  const validCancelHours = Number.isFinite(cancelHoursNum) ? cancelHoursNum : null

  const depositPct = selectedPercentage === 'other' ? Number(customPercentage) : selectedPercentage
  const validDepositPct = Number.isFinite(depositPct) ? depositPct : null

  const depositCents =
    requiresDeposit && examplePriceCents != null && validDepositPct != null
      ? Math.round((examplePriceCents * validDepositPct) / 100)
      : null
  const restCents =
    examplePriceCents != null && depositCents != null ? examplePriceCents - depositCents : null

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3 lg:items-start">
      {/* Panel "Así lo ve el jugador" (Cambio 2): arriba del form en mobile
          (order-first), columna sticky a la derecha en desktop. Es solo una
          vista previa — nada de acá se manda a la Server Action. */}
      <div className="order-first lg:sticky lg:top-6 lg:order-2 lg:col-span-1">
        <div className="reserva-receipt-card relative space-y-3 lg:space-y-4 overflow-hidden rounded-2xl p-4 lg:p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <EyeIcon className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden />
            Así lo ve el jugador
          </h3>

          {examplePriceCents == null ? (
            <p className="text-xs text-muted-foreground">
              Cargá el precio de tus canchas en{' '}
              <Link
                href="/canchas"
                className="font-medium text-emerald-700 underline underline-offset-2 dark:text-emerald-400"
              >
                Canchas
              </Link>{' '}
              para ver acá un ejemplo con plata real.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Cancha 3 · sáb 13 · 21:00</p>
              <div className="space-y-1.5 border-t border-border pt-4 text-sm dark:border-white/10">
                <div className="flex justify-between text-muted-foreground">
                  <span>Precio del turno</span>
                  <span className="tabular-nums text-foreground">
                    {formatArs(examplePriceCents)}
                  </span>
                </div>
                {requiresDeposit && depositCents != null ? (
                  <>
                    <div className="flex items-baseline justify-between pt-0.5">
                      <span className="font-semibold text-foreground">Seña a pagar ahora</span>
                      <span className="font-display text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatArs(depositCents)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Resto en el complejo</span>
                      <span className="tabular-nums">{formatArs(restCents ?? 0)}</span>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Sin seña: el jugador paga el total en el complejo.
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled
                className="w-full rounded-xl bg-primary/90 px-4 py-3 text-sm font-semibold text-primary-foreground opacity-90"
              >
                {requiresDeposit && depositCents != null
                  ? `Pagar seña de ${formatArs(depositCents)} y reservar`
                  : 'Pagar y reservar'}
              </button>
            </>
          )}

          <p className="border-t border-border pt-3 text-xs text-muted-foreground dark:border-white/10">
            {!requiresDeposit && lateCancelHours > 0 && (
              <>
                {`Si cancela con menos de ${lateCancelHours} h, puede quedar sin reservar online`}
                {' · '}
              </>
            )}
            {requiresDeposit && validCancelHours != null && (
              <>
                {validCancelHours === 0
                  ? 'Si cancela antes de que empiece, se le devuelve la seña'
                  : `Si cancela hasta ${validCancelHours} h antes, se le devuelve la seña`}
                {' · '}
              </>
            )}
            {validAdvanceDays != null
              ? `Podés reservar hasta ${validAdvanceDays} días adelante`
              : 'Anticipación según tu política'}
            {validMinAdvanceHours != null && validMinAdvanceHours > 0 && (
              <>
                {' · '}
                {`Con al menos ${validMinAdvanceHours} h de anticipación`}
              </>
            )}
          </p>
        </div>
      </div>

      {/* Un bloque por tema (formularios, 2026-12-04): cada sección es su tarjeta y el botón va en
          la suya, al final. Dos bloques y una sola action: `updateReservasPolicyAction` guarda
          todo junto, así que se parte con títulos dentro del mismo form y no en dos forms con dos
          "Guardar". */}
      <form action={formAction} className="space-y-3 lg:order-1 lg:col-span-2">
        <FormSection
          titleId="reservas-internet"
          title="Reservas por internet"
          description="Lo que el jugador puede hacer solo, desde tu página."
        >
          <FormQuestion
            label="Reservar desde tu página"
            hint="Si decís que no, los turnos los cargan vos o el encargado desde la Grilla."
          >
            <SegmentedControl
              className="flex gap-2"
              aria-label="Reservar desde tu página"
              value={allowOnlineBooking ? 'yes' : 'no'}
              onValueChange={(v) => setAllowOnlineBooking(v === 'yes')}
              itemClassName={pairClass}
              options={[
                { value: 'yes', label: 'Sí' },
                { value: 'no', label: 'No' },
              ]}
            />
            <input
              type="hidden"
              name="allowOnlineBooking"
              value={allowOnlineBooking ? 'true' : 'false'}
            />
          </FormQuestion>

          <FormField
            label="Hasta cuántos días adelante"
            htmlFor="bookingAdvanceDays"
            hint={
              <>
                Entre 1 y 60 días.
                {validAdvanceDays != null && (
                  <>
                    {' '}
                    El jugador ve turnos hasta el{' '}
                    {formatShortDate(addDays(artTodayStr(), validAdvanceDays))}. Vos podés cargar
                    reservas más adelante desde la Grilla.
                  </>
                )}
              </>
            }
          >
            <div className="flex items-center gap-3">
              <Input
                id="bookingAdvanceDays"
                name="bookingAdvanceDays"
                type="number"
                inputMode="numeric"
                min={1}
                max={60}
                value={advanceDaysInput}
                onChange={(e) => setAdvanceDaysInput(e.target.value)}
                aria-describedby="bookingAdvanceDays-ayuda"
                className="w-24"
                required
              />
              <span className="text-sm text-muted-foreground">días</span>
            </div>
          </FormField>

          <FormField
            label="Con cuánta anticipación mínima"
            htmlFor="bookingMinAdvanceHours"
            hint={
              <>
                Entre 0 y 48 horas. 0 = hasta último momento.
                {validMinAdvanceHours != null && validMinAdvanceHours > 0 && (
                  <>
                    {' '}
                    El jugador no ve los turnos que empiezan en menos de {validMinAdvanceHours}{' '}
                    {validMinAdvanceHours === 1 ? 'hora' : 'horas'}. Vos podés cargarlos igual desde
                    la Grilla.
                  </>
                )}
              </>
            }
          >
            <div className="flex items-center gap-3">
              <Input
                id="bookingMinAdvanceHours"
                name="bookingMinAdvanceHours"
                type="number"
                inputMode="numeric"
                min={0}
                max={48}
                value={minAdvanceHoursInput}
                onChange={(e) => setMinAdvanceHoursInput(e.target.value)}
                aria-describedby="bookingMinAdvanceHours-ayuda"
                className="w-24"
                required
              />
              <span className="text-sm text-muted-foreground">horas antes</span>
            </div>
          </FormField>
        </FormSection>

        {/* `scroll-mt-24`: la portada linkea acá (`#sena`) y la barra del panel
            es sticky — sin margen, el título quedaba tapado. */}
        <FormSection
          id="sena"
          titleId="sena-titulo"
          title="Seña"
          description="Lo que paga el jugador al reservar por internet."
          className="scroll-mt-24"
        >
          <div className="space-y-2">
            <SegmentedControl
              className={`flex gap-2 ${mpConnected ? '' : 'opacity-50 cursor-not-allowed'}`}
              aria-label="Seña"
              value={requiresDeposit ? 'yes' : 'no'}
              onValueChange={(v) => setRequiresDeposit(v === 'yes')}
              itemClassName={pairClass}
              disabled={!mpConnected}
              options={[
                { value: 'yes', label: 'Cobrar seña' },
                { value: 'no', label: 'Sin seña' },
              ]}
            />
            <input
              type="hidden"
              name="requiresDeposit"
              value={requiresDeposit ? 'true' : 'false'}
            />

            {!mpConnected && (
              <p className="text-[13px] leading-snug text-muted-foreground">
                Para cobrar seña, primero{' '}
                <a
                  href="#mercado-pago"
                  className="font-medium text-emerald-700 underline underline-offset-2 dark:text-emerald-400"
                >
                  conectá Mercado Pago acá abajo
                </a>
                .
              </p>
            )}
          </div>

          {requiresDeposit && (
            <FormField
              label="Cuánto paga al reservar"
              htmlFor="depositPercentage"
              className="animate-in fade-in slide-in-from-top-2 duration-200"
              hint={
                <>
                  Entre 10% y 100%.
                  {examplePriceCents != null && depositCents != null && (
                    <>
                      {' '}
                      En un turno de {formatArs(examplePriceCents)}, el jugador paga{' '}
                      {formatArs(depositCents)} ahora y el resto en el complejo.
                    </>
                  )}
                </>
              }
            >
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  className="flex flex-wrap items-center gap-2"
                  // No repite el texto del rótulo (`htmlFor="depositPercentage"`) a
                  // propósito: un `aria-label` idéntico (o que lo contenga como
                  // substring) hace que `getByLabelText` matchee DOS elementos —
                  // el radiogroup Y el input — y las stories con ese query
                  // ambiguan (`getMultipleElementsFoundError`).
                  aria-label="% de seña (presets)"
                  value={selectedPercentage === 'other' ? 'other' : String(selectedPercentage)}
                  onValueChange={(v) => {
                    if (v !== 'other') {
                      setSelectedPercentage(Number(v))
                      return
                    }
                    // MEJORA-UX QA: "Otro" pisaba el input con el `customPercentage`
                    // de INIT (30 fijo si arrancó en un preset) en vez del % activo
                    // — con seña real en 50%, mostraba "30" y guardar de largo
                    // bajaba la seña en silencio. Precarga con el preset activo.
                    if (typeof selectedPercentage === 'number') {
                      setCustomPercentage(String(selectedPercentage))
                    }
                    setSelectedPercentage('other')
                  }}
                  itemClassName={chipClass}
                  options={[
                    { value: '30', label: '30%' },
                    { value: '50', label: '50%' },
                    { value: '100', label: '100%' },
                    { value: 'other', label: 'Otro' },
                  ]}
                />

                {selectedPercentage === 'other' && (
                  <div className="flex items-center gap-2 animate-in fade-in slide-in-from-left-2 duration-200">
                    <Input
                      id="depositPercentage"
                      type="number"
                      inputMode="numeric"
                      min={10}
                      max={100}
                      value={customPercentage}
                      onChange={(e) => setCustomPercentage(e.target.value)}
                      placeholder="Ej: 40"
                      aria-describedby="depositPercentage-ayuda"
                      className="w-24"
                      required
                    />
                    <span className="text-sm text-muted-foreground">%</span>
                  </div>
                )}
              </div>
              <input
                type="hidden"
                name="depositPercentage"
                value={selectedPercentage === 'other' ? customPercentage : selectedPercentage}
              />
            </FormField>
          )}

          {/* DEVOLUCIÓN DE LA SEÑA — `hours_before` NO limita cuándo se cancela
              (el jugador cancela hasta que termina el turno,
              booking.cancellation.ts): decide si la seña pagada se devuelve o
              queda para el complejo. Sin seña no hay nada que devolver: el bloque
              entero se oculta y aparece el de cancelar a último momento. */}
          {requiresDeposit && (
            <FormField
              label="Devolución de la seña si cancela"
              htmlFor="cancellationHoursBefore"
              hint={validCancelHours != null ? refundConsequence(validCancelHours) : undefined}
            >
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  className="flex flex-wrap items-center gap-2"
                  // Mismo motivo que el `aria-label` de "% de seña" de arriba: no
                  // repetir el texto del rótulo vecino (evita ambigüar un futuro
                  // `getByLabelText` entre el radiogroup y el input de "Otro").
                  aria-label="Horas antes del turno (presets)"
                  value={selectedHours === 'other' ? 'other' : String(selectedHours)}
                  onValueChange={(v) => {
                    if (v !== 'other') {
                      setSelectedHours(Number(v))
                      return
                    }
                    // Misma clase que el "Otro" de seña, arriba.
                    if (typeof selectedHours === 'number') setCustomHours(String(selectedHours))
                    setSelectedHours('other')
                  }}
                  itemClassName={chipClass}
                  options={[
                    { value: '0', label: 'Hasta que empieza' },
                    { value: '2', label: '2 hs' },
                    { value: '6', label: '6 hs' },
                    { value: '12', label: '12 hs' },
                    { value: '24', label: '24 hs' },
                    { value: 'other', label: 'Otro' },
                  ]}
                />

                {selectedHours === 'other' && (
                  <div className="flex items-center gap-2 animate-in fade-in slide-in-from-left-2 duration-200">
                    <Input
                      id="cancellationHoursBefore"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={72}
                      value={customHours}
                      onChange={(e) => setCustomHours(e.target.value)}
                      placeholder="Ej: 48"
                      aria-describedby={
                        validCancelHours != null ? 'cancellationHoursBefore-ayuda' : undefined
                      }
                      className="w-24"
                      required
                    />
                    <span className="text-sm text-muted-foreground">hs</span>
                  </div>
                )}
              </div>
              <input
                type="hidden"
                name="cancellationHoursBefore"
                value={selectedHours === 'other' ? customHours : selectedHours}
              />
            </FormField>
          )}

          {!requiresDeposit && (
            <FormQuestion
              label="Si cancela a último momento"
              hint={
                lateCancelHours === 0
                  ? 'Cancelar a último momento no tiene ninguna consecuencia para el jugador.'
                  : lateCancelConsequence(lateCancelHours)
              }
            >
              <SegmentedControl
                className="flex flex-wrap items-center gap-2"
                aria-label="Horas antes del turno que cuentan como último momento"
                value={String(lateCancelHours)}
                onValueChange={(v) => setLateCancelHours(Number(v))}
                itemClassName={chipClass}
                options={lateCancelOptions.map((h) => ({
                  value: String(h),
                  label: h === 0 ? 'No penalizar' : `${h} h`,
                }))}
              />
              <input type="hidden" name="lateCancelHours" value={lateCancelHours} />
            </FormQuestion>
          )}

          {/* AUSENCIAS — plegado por default (Cambio 3). Informativo: no hay nada
              que configurar. Sin caja: el título del plegable es lo que se toca. */}
          {requiresDeposit && (
            <Collapsible>
              <CollapsibleTrigger className="group flex min-h-11 w-full items-center justify-between gap-2 rounded-md text-left text-sm font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                Si el jugador falta
                <CaretDownIcon
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180"
                />
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-1">
                <p className="text-[13px] leading-snug text-muted-foreground">
                  Si lo marcás como ausente y había pagado seña, la seña queda para el complejo. La
                  primera vez solo queda anotado; si vuelve a faltar dentro de los 90 días, no puede
                  reservar por internet en tu complejo por 14 días. No hay nada que configurar.
                </p>
              </CollapsibleContent>
            </Collapsible>
          )}
        </FormSection>

        {!state.success && <Notice tone="error">{state.error}</Notice>}

        <div className="rounded-xl border border-border bg-card px-5 py-4 shadow-xs md:flex md:justify-end">
          {/* Verde sin ícono (Lazar, 2026-12-03). */}
          <SubmitButton className="w-full px-8 md:w-auto">Guardar cambios</SubmitButton>
        </div>
      </form>
    </div>
  )
}
