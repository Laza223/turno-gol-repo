'use client'

import { useActionState, type CSSProperties } from 'react'
import Link from 'next/link'
import { DataExportButton } from '@/app/(player)/configuracion/DataExportButton'
import { SubmitButton } from '@/components/ui/submit-button'
import { PORTAL_LINK } from '@/components/world/portal-auth-styles'
import { cn } from '@/lib/utils'
import type { acceptTermsAction, AcceptTermsState } from './actions'

const initial: AcceptTermsState = { status: 'idle' }

export type AcceptTermsActionFn = typeof acceptTermsAction

/**
 * Consentimiento diferido (+18 y términos, ADR-012). Clickwrap como en `LoginGate` (decisión del
 * dueño 2026-10-21): sin casilla, tocar "Acepto" ES la aceptación y la frase de abajo dice qué se
 * acepta. El form manda `terms=on` en un campo oculto y el servidor lo exige igual.
 */
export function AceptarTerminosForm({
  action,
  next,
}: {
  action: AcceptTermsActionFn
  next: string
}) {
  const [state, formAction] = useActionState(action, initial)
  const error = state.status === 'error' ? state.message : null

  return (
    <>
      <div className="rv-rise">
        <h1 className="pa-auth__title">Un último paso</h1>
        <p className="pa-auth__lead">Para seguir usando tu cuenta.</p>
      </div>

      <form
        action={formAction}
        className="pa-auth__card glass rv-rise"
        style={{ '--i': 1 } as CSSProperties}
      >
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="terms" value="on" />
        <SubmitButton
          variant="pill"
          size="pill"
          className="rv-go w-full disabled:opacity-100"
          pendingLabel="Guardando…"
        >
          Acepto
        </SubmitButton>
        {error && (
          <p role="alert" className="rv-err">
            {error}
          </p>
        )}
        <p className="text-center text-sm text-portal-soft">
          Al tocar Acepto confirmás que sos mayor de 18 y aceptás los{' '}
          <Link href="/terminos" className={cn(PORTAL_LINK, 'rv-link py-4 underline')}>
            términos y condiciones
          </Link>
        </p>
      </form>

      {/* Sin aceptar, igual se puede ejercer lo de la Ley 25.326: bajar los datos y darse de baja.
          Acá es el único lugar para hacerlo, porque /configuracion también pide los términos. */}
      <div
        className="rv-rise mt-6 flex flex-wrap items-start justify-center gap-x-6"
        style={{ '--i': 2 } as CSSProperties}
      >
        <DataExportButton asLink />
        <Link
          href="/eliminar-cuenta"
          className={cn(
            PORTAL_LINK,
            'flex min-h-11 items-center text-sm text-portal-soft underline',
          )}
        >
          Eliminar mi cuenta
        </Link>
      </div>
    </>
  )
}
