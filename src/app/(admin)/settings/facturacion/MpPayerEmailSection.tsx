'use client'

import { useActionState } from 'react'
import { CheckIcon, WalletIcon } from '@phosphor-icons/react/ssr'
import { Notice } from '@/components/ui/notice'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { useSubmittedValues } from '@/hooks/use-submitted-values'
import type { UpdateMpPayerEmailResult } from './actions'

type UpdateMpPayerEmailAction = (
  prevState: UpdateMpPayerEmailResult,
  formData: FormData,
) => Promise<UpdateMpPayerEmailResult>

const INITIAL: UpdateMpPayerEmailResult = { success: true }

/**
 * Con qué cuenta de MercadoPago paga el complejo la suscripción (migr. 078).
 *
 * Va SIEMPRE visible y no solo cuando MP rechaza: el default ya es el correcto
 * para casi todos (el email de la cuenta), así que el que no tiene el problema
 * no hace nada — y el que sí lo tiene lo ve antes de chocarse, o llega acá
 * desde el botón del error. El id `cuenta-mp` es el ancla de ese botón.
 */
export function MpPayerEmailSection({
  currentEmail,
  ownerEmail,
  action,
  anchorId = 'cuenta-mp',
}: {
  /** Lo declarado explícitamente; null = todavía se cobra al email de la cuenta. */
  currentEmail: string | null
  /** El email de la cuenta del dueño, que es el default cuando no hay declarado. */
  ownerEmail: string | null
  action: UpdateMpPayerEmailAction
  /**
   * `undefined` = no poner id acá (evita un id duplicado cuando el ancla real
   * ya vive en un contenedor externo, como el disclosure de
   * /settings/facturacion). Default `'cuenta-mp'` para /reactivar, que monta
   * esta sección sin envoltorio propio.
   */
  anchorId?: string
}) {
  const [submitted, keepSubmitted] = useSubmittedValues()
  const [state, formAction] = useActionState(
    (prev: UpdateMpPayerEmailResult, formData: FormData) => {
      keepSubmitted(formData)
      return action(prev, formData)
    },
    INITIAL,
  )

  // El "guardado" sale del RESULTADO de la action (`state.email`, ya
  // normalizado por el server), no de un `useState` propio puesto en el
  // submit (el patrón `didSubmit` del resto de los forms de Configuración) —
  // así el mensaje refleja lo que quedó guardado, no lo que se tipeó. La
  // action no llama a `revalidatePath` porque las dos páginas que montan esta
  // sección son dinámicas y se re-renderizan solas en la próxima navegación,
  // no por evitar perder este estado: medido con control el 2026-08-20,
  // `revalidatePath` no se lleva puesto `state` (el patrón `didSubmit` de los
  // otros forms funciona igual con `revalidatePath` puesto).
  const saved = 'email' in state ? state.email : undefined
  const declared = saved !== undefined ? saved : currentEmail
  const effective = declared ?? ownerEmail

  return (
    <section id={anchorId} className="card-premium rounded-xl p-4 lg:p-6 scroll-mt-24">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <WalletIcon className="h-5 w-5" aria-hidden />
        </div>
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Cuenta de Mercado Pago con la que pagás
          </h2>
          <p className="text-sm text-muted-foreground">
            El email con el que entrás a Mercado Pago. Puede ser distinto al que usás para entrar a
            TurnoGol.
          </p>
        </div>
      </div>

      {effective && (
        <p className="mt-4 text-sm text-foreground">
          Hoy te cobramos la suscripción a <span className="font-semibold">{effective}</span>
          {!declared && (
            <span className="text-muted-foreground"> (el email de tu cuenta de TurnoGol)</span>
          )}
          .
        </p>
      )}

      <form action={formAction} className="mt-4 max-w-md space-y-5">
        <FormField
          label="Email de tu cuenta de Mercado Pago"
          htmlFor="mp-payer-email"
          hint="Dejalo vacío para volver a usar el email de tu cuenta de TurnoGol."
        >
          <Input
            id="mp-payer-email"
            name="mpPayerEmail"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            key={declared ?? ''}
            // Si el servidor rechaza, React 19 resetea el campo: sin esto volvía al mail de antes
            // y el error quedaba al lado de un dato que ya no era el que se había tipeado.
            defaultValue={submitted?.mpPayerEmail ?? declared ?? ''}
            placeholder={ownerEmail ?? 'vos@mercadopago.com'}
            aria-describedby="mp-payer-email-ayuda"
          />
        </FormField>

        {/* La región vive siempre en el DOM: un aviso que aparece ya con texto no todos los
            lectores de pantalla lo anuncian. Vacía no suma el espacio del form (`empty:mb-0`). */}
        <div aria-live="polite" className="empty:mb-0">
          {!state.success && <Notice tone="error">{state.error}</Notice>}
          {saved !== undefined && (
            <Notice tone="success" role="status">
              {saved
                ? 'Guardado. Ya podés activar tu cuota con esta cuenta.'
                : 'Listo: volvemos a cobrarte al email de tu cuenta de TurnoGol.'}
            </Notice>
          )}
        </div>

        <SubmitButton pendingLabel="Guardando…">
          <CheckIcon aria-hidden="true" />
          Guardar
        </SubmitButton>
      </form>
    </section>
  )
}
