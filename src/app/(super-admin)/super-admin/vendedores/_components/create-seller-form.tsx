'use client'

import { useActionState, useState } from 'react'
import { CheckIcon, CopyIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import type { CreateSellerState } from '../actions'

/** Firma de `createSellerAction`. Entra por PROP: el módulo es `'use server'`. */
type CreateSellerAction = (
  prev: CreateSellerState,
  formData: FormData,
) => Promise<CreateSellerState>

const INITIAL: CreateSellerState = { status: 'idle' }

/**
 * Alta de un vendedor. La contraseña temporal se ve UNA sola vez: se le pasa al
 * vendedor y la cambia al entrar. "Dar de alta otro" remonta el form con otra `key`.
 */
export function CreateSellerForm({
  action,
  loginUrl,
}: {
  action: CreateSellerAction
  loginUrl: string
}) {
  const [round, setRound] = useState(0)
  return (
    <CreateSellerFlow
      key={round}
      action={action}
      loginUrl={loginUrl}
      onAnother={() => setRound((r) => r + 1)}
    />
  )
}

function CreateSellerFlow({
  action,
  loginUrl,
  onAnother,
}: {
  action: CreateSellerAction
  loginUrl: string
  onAnother: () => void
}) {
  const [state, formAction] = useActionState(action, INITIAL)

  if (state.status === 'created') {
    return (
      <Created
        email={state.email}
        tempPassword={state.tempPassword}
        loginUrl={loginUrl}
        onAnother={onAnother}
      />
    )
  }

  const vals = state.status === 'error' ? state.values : { firstName: '', lastName: '', email: '' }
  return (
    <form
      action={formAction}
      noValidate
      className="space-y-3 rounded-xl border border-border bg-card p-4"
    >
      <h2 className="text-base font-semibold text-foreground">Nuevo vendedor</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field name="firstName" label="Nombre" defaultValue={vals.firstName} />
        <Field name="lastName" label="Apellido" defaultValue={vals.lastName} />
      </div>
      <Field name="email" label="Mail" type="email" defaultValue={vals.email} />
      {state.status === 'error' && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {state.message}
        </p>
      )}
      <SubmitButton pendingLabel="Dando de alta…">Dar de alta</SubmitButton>
    </form>
  )
}

function Field(props: { name: string; label: string; type?: string; defaultValue: string }) {
  const id = `seller-${props.name}`
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {props.label}
      </label>
      <Input
        id={id}
        name={props.name}
        type={props.type ?? 'text'}
        autoComplete="off"
        defaultValue={props.defaultValue}
        required
      />
    </div>
  )
}

function Created({
  email,
  tempPassword,
  loginUrl,
  onAnother,
}: {
  email: string
  tempPassword: string
  loginUrl: string
  onAnother: () => void
}) {
  const [copied, setCopied] = useState(false)
  const message =
    `Ya tenés tu usuario de vendedor en TurnoGol.\n` +
    `Entrá en ${loginUrl} con ${email} y esta contraseña: ${tempPassword}\n` +
    'Al entrar te pide que elijas una propia.'

  return (
    <section className="space-y-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
      <h2 className="text-base font-semibold text-foreground">Listo, ya puede entrar</h2>
      <p className="text-sm text-foreground">
        Pasale este mensaje. La contraseña se ve solo ahora: si se pierde, se da de alta de nuevo
        con otro mail.
      </p>
      <pre className="whitespace-pre-wrap rounded-lg bg-card p-3 text-sm text-foreground">
        {message}
      </pre>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="h-11"
          onClick={() => {
            void navigator.clipboard.writeText(message).then(() => setCopied(true))
          }}
        >
          {copied ? (
            <CheckIcon className="h-4 w-4" aria-hidden />
          ) : (
            <CopyIcon className="h-4 w-4" aria-hidden />
          )}
          {copied ? 'Copiado' : 'Copiar mensaje'}
        </Button>
        <Button type="button" variant="ghost" className="h-11" onClick={onAnother}>
          Dar de alta otro
        </Button>
      </div>
    </section>
  )
}
