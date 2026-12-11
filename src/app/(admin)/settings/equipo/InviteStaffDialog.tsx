'use client'

import { useActionState, useEffect, useRef } from 'react'
import { SubmitButton } from '@/components/ui/submit-button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { FormField, FormQuestion, ModalSection } from '@/components/ui/form-field'
import { Notice } from '@/components/ui/notice'
import { toast } from '@/hooks/use-toast'
import { useSubmittedValues } from '@/hooks/use-submitted-values'
import {
  DEFAULT_INVITE_ROLE,
  STAFF_ROLES,
  STAFF_ROLE_DESCRIPTIONS,
  STAFF_ROLE_LABELS,
} from '@/modules/staff/roles'
import type { StaffActionResult } from './actions'

// inviteStaffAction tiene firma (formData) => Promise<StaffActionResult>.
type InviteAction = (formData: FormData) => Promise<StaffActionResult>

// useActionState arranca en null (sin resultado todavía) y pasa a un StaffActionResult
// después del primer submit.
type FormState = StaffActionResult | null
const INITIAL_STATE: FormState = null

/**
 * Controlled "Invitar miembro del equipo" dialog. Mounts already-open and reports
 * close via `onClose`, so InviteStaffButton can mount it ONLY after a click.
 *
 * This is the key to the code-split paying off: a `dynamic(ssr:false)` component
 * that renders in the initial tree gets preloaded (and still counts toward First
 * Load JS). Gating the mount behind the open state keeps the Radix Dialog
 * primitive out of the initial Staff chunk entirely.
 *
 * `inviteAction` is the server action, kept on the server while the UI is client.
 * Se cablea con useActionState para mostrar errores, estado de carga y, en éxito,
 * un toast + cierre del modal (la action ya hace revalidatePath('/staff')).
 */
export function InviteStaffDialog({
  inviteAction,
  onClose,
}: {
  inviteAction: InviteAction
  onClose: () => void
}) {
  // Si el servidor rechaza, React 19 resetea el form: sin esto se perdían el nombre, el mail y el
  // rol elegido (volvía al de arranque, y se reenviaba así sin que nadie lo notara).
  const [submitted, keepSubmitted] = useSubmittedValues()
  const [state, formAction] = useActionState<FormState, FormData>((_prev, formData) => {
    keepSubmitted(formData)
    return inviteAction(formData)
  }, INITIAL_STATE)

  // En éxito: avisamos con toast y cerramos. El ref evita re-disparar el cierre
  // si el efecto corre de nuevo antes de desmontar.
  const handledRef = useRef(false)
  useEffect(() => {
    if (state?.success && !handledRef.current) {
      handledRef.current = true
      // El copy decía 'para activar su cuenta' y es falso: el alta queda
      // ACTIVA desde el primer instante (no existe ningún flujo que active al
      // aceptar, así que poner is_active=false dejaría al invitado bloqueado
      // para siempre). Decisión del dueño: que opere ya y que el cartel diga
      // la verdad (🟡 QA 2026-08-13).
      toast(
        state.existingAccount
          ? {
              title: 'Agregado al equipo',
              description:
                'Ya tenía cuenta en TurnoGol, así que entra directo con su contraseña (si no la recuerda, puede usar "Olvidé mi contraseña").',
            }
          : {
              title: 'Invitación enviada',
              description: 'Ya puede entrar. Le mandamos un email para que ponga su contraseña.',
            },
      )
      onClose()
    }
  }, [state, onClose])

  const errorMessage = state && !state.success ? state.error : null

  return (
    <Dialog
      defaultOpen
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invitar al equipo</DialogTitle>
        </DialogHeader>
        {/* El form abarca el cuerpo y el pie del molde: "Enviar invitación" es su submit. */}
        <form action={formAction} className="flex min-h-0 flex-1 flex-col">
          {/* Modal A (formularios, 2026-12-04): los datos y el rol, separados con una línea. Lo
              obligatorio no lleva marca: son todos obligatorios y la validación del form lo frena. */}
          <DialogBody className="gap-0 py-0">
            <ModalSection>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <FormField label="Nombre" htmlFor="firstName">
                  <Input
                    id="firstName"
                    name="firstName"
                    defaultValue={submitted?.firstName}
                    required
                  />
                </FormField>
                <FormField label="Apellido" htmlFor="lastName">
                  <Input
                    id="lastName"
                    name="lastName"
                    defaultValue={submitted?.lastName}
                    required
                  />
                </FormField>
              </div>
              <FormField
                label="Email"
                htmlFor="email"
                hint="Va a poder operar apenas lo invites. Le mandamos un email para que ponga su contraseña."
              >
                <Input
                  id="email"
                  name="email"
                  type="email"
                  defaultValue={submitted?.email}
                  required
                  autoComplete="email"
                  aria-describedby="email-ayuda"
                />
              </FormField>
            </ModalSection>

            <ModalSection>
              <FormQuestion label="Rol">
                {STAFF_ROLES.map((role) => (
                  <label
                    key={role}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2.5 has-checked:border-emerald-600 has-checked:bg-emerald-50 dark:has-checked:bg-emerald-500/10"
                  >
                    <input
                      type="radio"
                      name="role"
                      value={role}
                      defaultChecked={role === (submitted?.role ?? DEFAULT_INVITE_ROLE)}
                      className="mt-0.5 h-4 w-4 accent-emerald-600"
                    />
                    <span className="space-y-0.5">
                      <span className="block text-sm font-medium text-foreground">
                        {STAFF_ROLE_LABELS[role]}
                      </span>
                      <span className="block text-[13px] leading-snug text-muted-foreground">
                        {STAFF_ROLE_DESCRIPTIONS[role]}
                      </span>
                    </span>
                  </label>
                ))}
              </FormQuestion>
            </ModalSection>
          </DialogBody>

          <DialogFooter>
            {errorMessage && <Notice tone="error">{errorMessage}</Notice>}
            <SubmitButton className="w-full" pendingLabel="Enviando…">
              Enviar invitación
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
