'use client'

import { useState, useTransition } from 'react'
import { EnvelopeIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FieldError } from '@/components/ui/field-error'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Notice } from '@/components/ui/notice'
import { useSubmittedValues } from '@/hooks/use-submitted-values'
import type { ActionResult } from '@/shared/types/action-result'

/**
 * Aviso de "No verificado" para el dueño que todavía no tocó el link del mail.
 * Va en flujo, arriba del contenido, y no tapa la barra inferior del celu. Las
 * acciones llegan por prop (import type): el módulo `'use server'` arrastra drizzle
 * y rompe el bundle de Storybook si se importa como valor.
 */
export function EmailVerifyBanner({
  email,
  resendAction,
  changeEmailAction,
  inPanel = true,
}: {
  email: string
  resendAction: () => Promise<ActionResult>
  changeEmailAction: (newEmail: string) => Promise<ActionResult<{ notice?: string }>>
  /** En false (Suscripción, /reactivar) no dice que el complejo funciona normal. */
  inPanel?: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [submitted, keepSubmitted] = useSubmittedValues()
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function resend() {
    setNotice(null)
    startTransition(async () => {
      const res = await resendAction()
      startTransition(() =>
        setNotice(
          res.success
            ? { kind: 'ok', text: 'Listo, te mandamos el mail de nuevo.' }
            : { kind: 'error', text: res.error },
        ),
      )
    })
  }

  function change(formData: FormData) {
    keepSubmitted(formData)
    setError(null)
    const value = formData.get('email')
    startTransition(async () => {
      const res = await changeEmailAction(typeof value === 'string' ? value : '')
      startTransition(() => {
        if (res.success) {
          setOpen(false)
          setNotice(
            res.notice
              ? { kind: 'error', text: res.notice }
              : { kind: 'ok', text: 'Cambiamos tu mail y te mandamos un link nuevo.' },
          )
        } else {
          setError(res.error)
        }
      })
    })
  }

  return (
    <Notice
      band
      tone="warning"
      icon={EnvelopeIcon}
      role="status"
      title="Confirmá tu mail."
      action={
        <>
          <Button type="button" variant="outline" size="sm" onClick={resend} disabled={pending}>
            Reenviar mail
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
            ¿Está mal? Cambialo
          </Button>
        </>
      }
    >
      Tocá el link que te mandamos a <span className="font-medium wrap-anywhere">{email}</span>.
      {inPanel && ' Tu complejo funciona normal mientras tanto.'}
      {notice && (
        <span
          className={`mt-1 block font-medium ${notice.kind === 'error' ? 'text-red-700 dark:text-red-300' : 'text-foreground'}`}
        >
          {notice.text}
        </span>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cambiar mi mail</DialogTitle>
          </DialogHeader>
          {/* El form abarca el cuerpo y el pie del molde. */}
          <form action={change} className="flex min-h-0 flex-1 flex-col">
            <DialogBody>
              <div className="space-y-1.5">
                <Label htmlFor="verify-new-email">Mail nuevo</Label>
                <Input
                  id="verify-new-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  // React 19 resetea el form al terminar la action: si el mail no sirve, que el
                  // campo siga con lo tipeado para corregirlo en vez de empezar de cero.
                  defaultValue={submitted?.email}
                  placeholder="vos@complejo.com"
                  required
                  aria-invalid={error ? 'true' : undefined}
                  aria-describedby={error ? 'verify-new-email-error' : undefined}
                />
                <FieldError id="verify-new-email-error">{error}</FieldError>
              </div>
            </DialogBody>
            <DialogFooter>
              <Button type="submit" className="w-full" isLoading={pending}>
                Cambiar y reenviar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Notice>
  )
}
