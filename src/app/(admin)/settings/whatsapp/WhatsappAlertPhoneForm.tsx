'use client'

import { useActionState, useState } from 'react'
import { Check } from 'lucide-react'
import { fieldDescription, FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import type { ActionResult } from '@/shared/types/action-result'
import { useSuccessToast } from '../use-success-toast'

type State = ActionResult<{ phone: string | null }>

const INITIAL: State = { success: true, phone: null }

const HINT =
  'Cuando el asistente te pasa una consulta, te manda a este número el contacto del jugador y el motivo. Si el asistente falla o no cargás un número, te avisamos solo por mail.'

/** Firma de `setWhatsappAlertPhoneAction`: entra por prop, no por import de valor. */
type SetWhatsappAlertPhone = (prevState: State, formData: FormData) => Promise<State>

/**
 * El WhatsApp donde el dueño recibe los chats que el asistente le pasa. Vacío =
 * solo el mail al equipo.
 */
export function WhatsappAlertPhoneForm({
  phone,
  action,
}: {
  phone: string | null
  action: SetWhatsappAlertPhone
}) {
  const [state, formAction] = useActionState(action, INITIAL)
  useSuccessToast(
    state,
    state.success && state.phone
      ? `Guardado. Los avisos van al ${state.phone}.`
      : 'Quitaste el número. Te seguimos avisando por mail.',
  )
  // Controlado: React 19 resetea el form al terminar la action y, si el número se
  // rechaza, borraría lo que se escribió.
  const [value, setValue] = useState(phone ?? '')
  const error = state.success ? undefined : state.error

  return (
    <form action={formAction} className="max-w-md space-y-3 border-t border-border pt-3 lg:pt-4">
      <FormField
        label="Tu WhatsApp para avisos"
        htmlFor="ownerAlertPhone"
        optional
        hint={HINT}
        error={error}
      >
        <Input
          id="ownerAlertPhone"
          name="ownerAlertPhone"
          type="tel"
          autoComplete="tel"
          maxLength={40}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="11 2345 6789"
          aria-invalid={error ? true : undefined}
          aria-describedby={fieldDescription('ownerAlertPhone', { hint: HINT, error })}
        />
      </FormField>
      <SubmitButton pendingLabel="Guardando…">
        <Check aria-hidden="true" />
        Guardar número
      </SubmitButton>
    </form>
  )
}
