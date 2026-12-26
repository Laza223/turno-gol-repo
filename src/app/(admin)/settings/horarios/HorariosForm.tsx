'use client'

import { useActionState, useState } from 'react'
import { CheckIcon } from '@phosphor-icons/react/ssr'
import { MoneyInput } from '@/components/ui/money-input'
import { Notice } from '@/components/ui/notice'
import { SubmitButton } from '@/components/ui/submit-button'
import { ScheduleFields } from '@/components/schedule/ScheduleFields'
import {
  deriveScheduleView,
  type LooseOpeningHours,
  type ScheduleView,
} from '@/lib/schedule/schedule-view'
import { horariosPriceField } from '@/modules/tenants/opening-hours.schema'
import { DAY_LABELS_LONG } from '@/shared/time/week-days'
import type { HorariosActionResult, HorariosCourtToPrice } from './actions'
import { useSuccessToast } from '../use-success-toast'

const INITIAL: HorariosActionResult = { success: true }

const DAYS_LIST = new Intl.ListFormat('es-AR', { type: 'conjunction' })

/** Firma de updateHorariosAction — ver comentario de DI en ReservasPolicyForm.tsx. */
export type UpdateHorariosAction = (
  prevState: HorariosActionResult,
  formData: FormData,
) => Promise<HorariosActionResult>

/**
 * Form de horarios "general + excepciones" (pages/horarios-precios.md §2):
 * un par Abre/Cierra que vale para todos los días + por día Personalizar o
 * Cerrado. Los campos viven en ScheduleFields (compartidos con el wizard de
 * onboarding); al submit se expanden a los 7 días vía hidden inputs.
 * La action entra por PROP (no se importa como valor).
 */
export function HorariosForm({
  hours,
  pending,
  action,
}: {
  hours: LooseOpeningHours
  /** Complejo que nació sin horario o sin precio: se piden de entrada, los dos juntos. */
  pending?: { missingHours: boolean; courts: HorariosCourtToPrice[] }
  action: UpdateHorariosAction
}) {
  const [state, formAction] = useActionState(action, INITIAL)
  const [view, setView] = useState<ScheduleView>(() => deriveScheduleView(hours))
  // Controlado: el reset del form que hace React 19 tras cada submit no puede
  // borrar un precio que el dueño ya tipeó.
  const [prices, setPrices] = useState<Record<string, number | null>>({})
  const needsPrices = state.success ? undefined : state.needsPrices
  const saved = state.success && state !== INITIAL
  const askPrices = needsPrices?.courts ?? (saved ? undefined : pending?.courts)
  // Si completamos precios, el aviso queda a la vista (dice qué revisar); si no, un toast.
  useSuccessToast(state, state.success && state.pricingFilled ? null : 'Horarios guardados.')

  return (
    // Un bloque por tema (formularios, 2026-12-04): ScheduleFields trae "Todos los días" y "Días
    // con otro horario"; los avisos van arriba del botón, y el botón en su propia tarjeta.
    <form action={formAction} className="space-y-3">
      {/* Sin closesNextDay/onClosesNextDayChange: en /settings/horarios el flag
          se deriva solo (Cambio 1, rediseño horarios) — no hay checkbox manual. */}
      <ScheduleFields view={view} onViewChange={setView} />

      {/* Un día abierto sin precio no se guarda (pasó en un complejo real, 2026-10-24): el turno
          se ve libre y nadie lo puede reservar. Se pide acá mismo, con la
          tarifa que más cobra cada cancha ya puesta pero a la vista. */}
      {askPrices && askPrices.length > 0 && (
        <Notice
          tone="warning"
          role={needsPrices ? 'alert' : undefined}
          title={
            needsPrices && !pending ? (
              <>
                Falta el precio{' '}
                {DAYS_LIST.format(
                  needsPrices.days.map((day) => `del ${DAY_LABELS_LONG[day].toLowerCase()}`),
                )}
                .
              </>
            ) : (
              `Poné ${pending?.missingHours ? 'a qué hora abrís y ' : ''}cuánto cobrás el turno.`
            )
          }
        >
          <div className="space-y-3">
            <p>
              {pending
                ? 'Hasta que lo guardes nadie puede reservar. Si de noche o el fin de semana cobrás distinto, lo cambiás después en Canchas.'
                : 'Sin precio nadie puede reservar esos turnos, así que el horario todavía no se guardó. Te dejamos el precio que más cobrás en cada cancha: cambialo si es distinto y guardá.'}
            </p>
            <ul className="space-y-2">
              {askPrices.map((court) => (
                <li
                  key={court.id}
                  className="grid grid-cols-[minmax(0,1fr)_9rem] items-start gap-x-3"
                >
                  <label
                    htmlFor={`horarios-precio-${court.id}`}
                    className="flex min-h-11 items-center text-sm font-medium text-foreground"
                  >
                    {court.name}
                  </label>
                  <MoneyInput
                    id={`horarios-precio-${court.id}`}
                    name={horariosPriceField(court.id)}
                    valueCents={
                      prices[court.id] !== undefined ? prices[court.id] : court.suggestedCents
                    }
                    onValueChange={(cents) => setPrices((prev) => ({ ...prev, [court.id]: cents }))}
                    minCents={100}
                    required
                    className="w-full"
                  />
                </li>
              ))}
            </ul>
          </div>
        </Notice>
      )}

      {!state.success && !state.needsPrices && <Notice tone="error">{state.error}</Notice>}

      {state.success && state.pricingFilled && (
        <Notice tone="success" role="status" title="Horarios guardados.">
          Completamos {state.pricingFilled.cells} horario
          {state.pricingFilled.cells === 1 ? '' : 's'} sin precio en {state.pricingFilled.courts}{' '}
          cancha
          {state.pricingFilled.courts === 1 ? '' : 's'} con el de la hora de al lado. Revisalos en{' '}
          <a href="/canchas" className="font-medium underline underline-offset-2">
            Canchas
          </a>
          .
        </Notice>
      )}

      <div className="flex rounded-xl border border-border bg-card px-5 py-4 shadow-xs md:justify-end">
        <SubmitButton className="w-full md:w-auto">
          <CheckIcon aria-hidden="true" />
          {askPrices?.length ? 'Guardar horarios y precios' : 'Guardar horarios'}
        </SubmitButton>
      </div>
    </form>
  )
}
