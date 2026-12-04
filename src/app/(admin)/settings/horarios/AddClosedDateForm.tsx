'use client'

import { useActionState, useState } from 'react'
import DatePicker from '@/components/ui/date-picker'
import { Label } from '@/components/ui/label'
import { Notice } from '@/components/ui/notice'
import { SubmitButton } from '@/components/ui/submit-button'
import type { HorariosActionResult } from './actions'
import { useSuccessToast } from '../use-success-toast'

const INITIAL: HorariosActionResult = { success: true }

/** Firma de addClosedDateAction — ver comentario de DI en ReservasPolicyForm.tsx. */
export type AddClosedDateAction = (
  prevState: HorariosActionResult,
  formData: FormData,
) => Promise<HorariosActionResult>

/** Form para agregar un día cerrado (#19). La action entra por PROP (no se importa como valor). */
export function AddClosedDateForm({
  minDate,
  action,
}: {
  minDate: string
  action: AddClosedDateAction
}) {
  const [state, formAction] = useActionState(action, INITIAL)
  useSuccessToast(state, 'Día agregado.')
  const [date, setDate] = useState('')

  const [lastState, setLastState] = useState(state)
  if (state !== lastState) {
    setLastState(state)
    if (state.success) setDate('')
  }

  return (
    <form action={formAction} className="space-y-2">
      {/* "Agregar" en su renglón, verde y sin ícono (rediseño de botones, Lazar 2026-12-03): al
          lado de la fecha quedaba apretado. */}
      <div className="flex flex-col items-start gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="closedDate">Agregar día cerrado</Label>
          <DatePicker
            id="closedDate"
            value={date}
            onChange={setDate}
            min={minDate}
            placeholder="Elegí una fecha"
            className="w-56"
          />
          <input type="hidden" name="date" value={date} />
        </div>
        {!state.success && <Notice tone="error">{state.error}</Notice>}
        <SubmitButton pendingLabel="Agregando…" disabled={!date}>
          Agregar
        </SubmitButton>
      </div>
    </form>
  )
}
