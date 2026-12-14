'use client'

import { useActionState, useState } from 'react'
import { CheckIcon, CopyIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { Button, buttonVariants } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import type { ActionResult } from '@/shared/types/action-result'
import type { IssueHandoffState } from '@/server/sales/draft-actions'

type Props = {
  tenantName: string
  /** El link abierto, si hay uno (de una visita anterior: el link en sí ya no se puede mostrar). */
  open: { ownerEmail: string; expiresLabel: string } | null
  issueAction: (prev: IssueHandoffState, formData: FormData) => Promise<IssueHandoffState>
  revokeAction: () => Promise<ActionResult>
}

const initial: IssueHandoffState = { status: 'idle' }

function whatsappHref(tenantName: string, link: string): string {
  const text =
    `¡Hola! Este es el link para quedarte con ${tenantName} en TurnoGol: ${link}\n\n` +
    'Creás tu contraseña y arrancan tus 30 días de prueba. El link vale 48 horas.'
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

/**
 * "Entregar al dueño": pide el mail, arma el link de un solo uso y lo deja listo para
 * mandar por WhatsApp. El link se ve solo en el momento de armarlo.
 */
export function HandoffPanel({ tenantName, open, issueAction, revokeAction }: Props) {
  const [state, formAction] = useActionState(issueAction, initial)
  const [formOpen, setFormOpen] = useState(false)

  if (state.status === 'issued') {
    return <IssuedLink tenantName={tenantName} ownerEmail={state.ownerEmail} link={state.link} />
  }

  const error = state.status === 'error' ? state.message : null
  const showForm = formOpen || error !== null

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-base font-semibold text-foreground">Entregar al dueño</h2>
      {showForm ? (
        <HandoffForm
          formAction={formAction}
          error={error}
          initialEmail={open?.ownerEmail ?? ''}
          replacesOpenLink={open !== null}
        />
      ) : open ? (
        <OpenLink open={open} onNewLink={() => setFormOpen(true)} revokeAction={revokeAction} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Si dice que sí, le mandás un link para que cree su contraseña. Desde ahí arrancan sus 30
            días de prueba.
          </p>
          <Button
            type="button"
            className="h-12 w-full text-base sm:w-auto"
            onClick={() => setFormOpen(true)}
          >
            Entregar al dueño
          </Button>
        </>
      )}
    </section>
  )
}

/** El link recién armado: se ve una sola vez, con WhatsApp y copiar. */
function IssuedLink({
  tenantName,
  ownerEmail,
  link,
}: {
  tenantName: string
  ownerEmail: string
  link: string
}) {
  const [copied, setCopied] = useState(false)
  return (
    <section className="space-y-3 rounded-xl border border-emerald-600/40 bg-card p-4">
      <h2 className="text-base font-semibold text-foreground">Link listo</h2>
      <p className="text-sm text-muted-foreground">
        Mandáselo a {ownerEmail}. Sirve una sola vez y vale 48 horas. Guardalo ahora: no se puede
        volver a ver.
      </p>
      <p className="break-all rounded-lg bg-muted p-3 font-mono text-sm text-foreground">{link}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <a
          href={whatsappHref(tenantName, link)}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: 'whatsapp' })}
        >
          <WhatsappIcon aria-hidden="true" />
          Mandar por WhatsApp
        </a>
        <Button
          type="button"
          variant="outline"
          className="h-12 text-base"
          onClick={() => {
            void navigator.clipboard?.writeText(link).then(() => setCopied(true))
          }}
        >
          {copied ? (
            <CheckIcon className="h-5 w-5" aria-hidden="true" />
          ) : (
            <CopyIcon className="h-5 w-5" aria-hidden="true" />
          )}
          {copied ? 'Copiado' : 'Copiar link'}
        </Button>
      </div>
    </section>
  )
}

/** Hay un link abierto de antes: armar otro o cancelarlo. */
function OpenLink({
  open,
  onNewLink,
  revokeAction,
}: {
  open: NonNullable<Props['open']>
  onNewLink: () => void
  revokeAction: Props['revokeAction']
}) {
  const [confirmRevoke, setConfirmRevoke] = useState(false)
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Hay un link para {open.ownerEmail}. Vence el {open.expiresLabel}.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant="outline" className="h-12 text-base" onClick={onNewLink}>
          Armar otro link
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-12 text-base text-destructive hover:text-destructive"
          onClick={() => setConfirmRevoke(true)}
        >
          Cancelar el link
        </Button>
      </div>
      <ConfirmDialog
        open={confirmRevoke}
        onOpenChange={setConfirmRevoke}
        variant="destructive"
        title="¿Cancelar el link?"
        description="El dueño ya no va a poder usarlo. Si después dice que sí, armás otro."
        confirmLabel="Cancelar el link"
        onConfirm={revokeAction}
      />
    </>
  )
}

/** El mail del dueño para armar el link. */
function HandoffForm({
  formAction,
  error,
  initialEmail,
  replacesOpenLink,
}: {
  formAction: (formData: FormData) => void
  error: string | null
  initialEmail: string
  replacesOpenLink: boolean
}) {
  // Controlado: React 19 vacía los campos del form al terminar la action, y ante un
  // error había que volver a escribir el mail entero.
  const [email, setEmail] = useState(initialEmail)
  return (
    <form action={formAction} noValidate className="space-y-3">
      {replacesOpenLink && (
        <p className="text-sm text-muted-foreground">
          El link anterior deja de valer cuando armás uno nuevo.
        </p>
      )}
      <div className="space-y-1.5">
        <label htmlFor="handoff-email" className="text-sm font-medium text-foreground">
          Mail del dueño
        </label>
        <Input
          id="handoff-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="nombre@mail.com"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'handoff-error' : 'handoff-help'}
          className="h-12 text-base"
        />
        {error ? (
          <p id="handoff-error" role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : (
          <p id="handoff-help" className="text-sm text-muted-foreground">
            Con este mail entra a su panel.
          </p>
        )}
      </div>
      <SubmitButton className="h-12 w-full text-base sm:w-auto" pendingLabel="Armando el link…">
        Armar el link
      </SubmitButton>
    </form>
  )
}
