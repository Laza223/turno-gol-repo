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
import { Label } from '@/components/ui/label'
import { toast } from '@/hooks/use-toast'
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
  const [state, formAction] = useActionState<FormState, FormData>(
    (_prev, formData) => inviteAction(formData),
    INITIAL_STATE,
  )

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
          <DialogBody>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                {/* H050: mismo criterio que TenantContactForm — asterisco visible
                  en los campos required, no solo la validación nativa del form. */}
                <Label htmlFor="firstName">
                  Nombre <span className="text-red-500 dark:text-red-400">*</span>
                </Label>
                <Input id="firstName" name="firstName" required className="h-11 md:h-10" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lastName">
                  Apellido <span className="text-red-500 dark:text-red-400">*</span>
                </Label>
                <Input id="lastName" name="lastName" required className="h-11 md:h-10" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">
                Email <span className="text-red-500 dark:text-red-400">*</span>
              </Label>
              <Input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className="h-11 md:h-10"
              />
              <p className="text-xs text-muted-foreground">
                Va a poder operar apenas lo invites. Le mandamos un email para que ponga su
                contraseña.
              </p>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium leading-none">Rol</legend>
              {STAFF_ROLES.map((role) => (
                <label
                  key={role}
                  className="flex cursor-pointer items-start gap-3 rounded-md border border-border px-3 py-2 has-checked:border-emerald-600 has-checked:bg-emerald-50 dark:has-checked:bg-emerald-500/10"
                >
                  <input
                    type="radio"
                    name="role"
                    value={role}
                    defaultChecked={role === DEFAULT_INVITE_ROLE}
                    className="mt-0.5 h-4 w-4 accent-emerald-600"
                  />
                  <span className="space-y-0.5">
                    <span className="block text-sm font-medium text-foreground">
                      {STAFF_ROLE_LABELS[role]}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {STAFF_ROLE_DESCRIPTIONS[role]}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          </DialogBody>

          <DialogFooter>
            {errorMessage && (
              <p role="alert" className="text-[13px] text-red-700 dark:text-red-300">
                {errorMessage}
              </p>
            )}
            <SubmitButton className="w-full" pendingLabel="Enviando…">
              Enviar invitación
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
