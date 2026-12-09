'use client'

import { useFormStatus } from 'react-dom'
import { useActionState, useEffect, useRef, useState } from 'react'
import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react/ssr'
import { TgBallSpinner } from '@/components/ui/tg-ball-spinner'
import type { ResetState } from './actions'

const initial: ResetState = { status: 'idle' }

/** Firma de la Server Action que consume el form. */
export type ResetPasswordAction = (prevState: ResetState, formData: FormData) => Promise<ResetState>

/**
 * La action llega por PROP, no por import: './actions' es `'use server'` y
 * arrastra drizzle/postgres + `node:async_hooks` (vía request-context), lo
 * que rompe cualquier bundle de browser (Storybook) si se importa como
 * valor. El type import de `ResetState` sí es seguro: se borra en
 * compilación.
 */
export function ResetForm({ action }: { action: ResetPasswordAction }) {
  const [state, formAction] = useActionState(action, initial)
  const [show, setShow] = useState(false)

  // Navegación completa, no redirect() server-side — ver actions.ts.
  const navigatedRef = useRef(false)
  useEffect(() => {
    if (state.status === 'success' && !navigatedRef.current) {
      navigatedRef.current = true
      window.location.assign(state.path)
    }
  }, [state])

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="password" className="text-sm font-medium text-foreground">
          Nueva contraseña
        </label>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            required
            placeholder="Mínimo 8 caracteres"
            aria-invalid={state.status === 'error' ? 'true' : undefined}
            className="h-11 w-full rounded-lg border border-border bg-card px-3.5 pr-11 text-base md:text-sm text-foreground placeholder:text-muted-foreground shadow-xs transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:border-emerald-500 aria-invalid:border-red-500"
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            {show ? (
              <EyeSlashIcon className="h-4 w-4" aria-hidden />
            ) : (
              <EyeIcon className="h-4 w-4" aria-hidden />
            )}
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="confirmPassword" className="text-sm font-medium text-foreground">
          Repetir contraseña
        </label>
        <input
          id="confirmPassword"
          name="confirmPassword"
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          required
          placeholder="Repetí la contraseña"
          aria-invalid={state.status === 'error' ? 'true' : undefined}
          className="h-11 w-full rounded-lg border border-border bg-card px-3.5 text-base md:text-sm text-foreground placeholder:text-muted-foreground shadow-xs transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:border-emerald-500 aria-invalid:border-red-500"
        />
      </div>

      {state.status === 'error' && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {state.message}
        </p>
      )}

      <SubmitButton navigating={state.status === 'success'} />
    </form>
  )
}

// `navigating`: ver mismo comentario en LoginCard.tsx.
function SubmitButton({ navigating }: { navigating: boolean }) {
  const { pending } = useFormStatus()
  const busy = pending || navigating
  return (
    <button
      type="submit"
      disabled={busy}
      className="group inline-flex h-11 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-lg shadow-emerald-600/25 transition duration-200 hover:bg-primary/90 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-emerald-500/30 disabled:opacity-60 disabled:translate-y-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
    >
      {busy ? (
        <>
          <TgBallSpinner size="xs" className="mr-2" aria-hidden />
          Guardando…
        </>
      ) : (
        'Guardar contraseña'
      )}
    </button>
  )
}
