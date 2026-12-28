'use client'

import { Suspense, useActionState, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ArrowLeftIcon, CheckCircleIcon, EnvelopeIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SubmitButton } from '@/components/ui/submit-button'
import { GoogleIcon } from '@/components/icons/GoogleIcon'
import { ThemeButton } from '@/components/theme/ThemeButton'
import { InAppBrowserNotice } from '@/components/world/InAppBrowserNotice'
import { PORTAL_LINK } from '@/components/world/portal-auth-styles'
import {
  ResendLinkForm,
  callMailAction,
  errorOf,
  type MailState,
} from '@/components/world/MagicLinkSent'
import { echoFields } from '@/shared/forms/echo'
import { cn } from '@/lib/utils'
import type { PlayerLoginState, startGoogleLoginFromIngresar } from './actions'

/** El email que se tipeó, para no perderlo si la request no llegó. */
type LoginEcho = { email?: string }
type LoginState = MailState<PlayerLoginState, LoginEcho>

const initial = { status: 'idle', at: 0 } as const satisfies LoginState

/** Firma de la Server Action que consume el form. */
export type PlayerLoginAction = (
  prevState: PlayerLoginState,
  formData: FormData,
) => Promise<PlayerLoginState>
export type StartGoogleLoginFromIngresar = typeof startGoogleLoginFromIngresar

/** Si se llega desde RIVAL (lo decide page.tsx con `next` ya sanitizado): `partidos` o el resto. */
export type RivalIngreso = 'partidos' | 'general'

const RIVAL_COPY: Record<RivalIngreso, { h1: string; sub: string }> = {
  partidos: {
    h1: 'Entrá a tus partidos.',
    sub: 'Entrá o creá tu cuenta en segundos para ver los partidos que organizás y en los que te sumaste.',
  },
  general: {
    h1: 'Entrá a RIVAL.',
    sub: 'Entrá o creá tu cuenta en segundos para seguir donde estabas.',
  },
}

const callLogin = (action: PlayerLoginAction, prev: LoginState, formData: FormData) =>
  callMailAction(action, prev, formData, {
    scope: 'ingresar',
    echo: (fd): LoginEcho => ({ email: echoFields(fd, ['email'] as const).email }),
  })

const GHOST_BUTTON = {
  variant: 'pill-link',
  size: 'pill-sm',
  className: 'disabled:opacity-100 disabled:text-portal-muted',
} as const

/**
 * Puerta discreta para dueños de complejos en el pie de la hoja: /ingresar es solo para jugadores,
 * y desde el celular el dueño necesita poder saltar a /login o /register con blanco táctil de 44 px.
 */
function ComplejoFooter() {
  const linkClass = cn(
    PORTAL_LINK,
    'inline-flex min-h-11 items-center text-[13px] font-semibold text-portal-green underline-offset-4 hover:underline',
  )
  return (
    <div className="ig-login__footer">
      <p className="text-[12px] text-portal-soft">¿Tenés un complejo?</p>
      <div className="flex flex-wrap items-center justify-center gap-x-3">
        <Link href="/login" className={linkClass}>
          Entrar a mi panel
        </Link>
        <span aria-hidden className="text-portal-soft">
          ·
        </span>
        <Link href="/register" className={linkClass}>
          Registrar mi complejo
        </Link>
      </div>
    </div>
  )
}

/**
 * Marco y formulario de `/ingresar` (Propuesta B): cancha nocturna real arriba + hoja limpia
 * al alcance del pulgar, sin barra inferior ni doble tarjeta.
 *
 * `inAppBrowser` lo resuelve el servidor (page.tsx) con el User-Agent: en Instagram/Facebook va
 * primero el email y debajo `InAppBrowserNotice` para abrir el navegador externo con Google.
 */
export function IngresarForm({
  action,
  googleAction,
  inAppBrowser = false,
  rival,
}: {
  action: PlayerLoginAction
  googleAction: StartGoogleLoginFromIngresar
  inAppBrowser?: boolean
  rival?: RivalIngreso
}) {
  return (
    <div className="ig-login__shell">
      <Suspense fallback={null}>
        <IngresarInner
          action={action}
          googleAction={googleAction}
          inAppBrowser={inAppBrowser}
          rival={rival}
        />
      </Suspense>
    </div>
  )
}

function DeletedNotice() {
  const searchParams = useSearchParams()
  if (searchParams.get('deleted') !== '1') return null
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-2xl border border-portal-slot-line bg-portal-slot px-3.5 py-3 text-left text-[13.5px]"
    >
      <CheckCircleIcon className="mt-0.5 size-4.5 shrink-0 text-portal-green" aria-hidden />
      <div>
        <p className="font-semibold text-portal-ink">Tu cuenta fue eliminada</p>
        <p className="text-portal-muted">Podés volver a crear una cuando quieras.</p>
      </div>
    </div>
  )
}

function GoogleForm({
  googleAction,
  next,
}: {
  googleAction: StartGoogleLoginFromIngresar
  next: string
}) {
  return (
    <form action={googleAction}>
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="terms" value="on" />
      <SubmitButton className="ig-login__google" pendingLabel="Abriendo Google…">
        <GoogleIcon className="size-5" />
        Continuar con Google
      </SubmitButton>
    </form>
  )
}

function IngresarInner({
  action,
  googleAction,
  inAppBrowser,
  rival,
}: {
  action: PlayerLoginAction
  googleAction: StartGoogleLoginFromIngresar
  inAppBrowser: boolean
  rival?: RivalIngreso
}) {
  const [state, formAction] = useActionState(
    (prev: LoginState, formData: FormData) => callLogin(action, prev, formData),
    initial,
  )
  const searchParams = useSearchParams()
  const next = searchParams.get('next') ?? '/hoy'
  const [discarded, setDiscarded] = useState<LoginState | null>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const sentHeadingRef = useRef<HTMLHeadingElement>(null)
  const isSent = state.status === 'sent' && state !== discarded

  useEffect(() => {
    if (!discarded) return
    emailRef.current?.focus()
    emailRef.current?.select()
  }, [discarded])

  useEffect(() => {
    if (isSent) sentHeadingRef.current?.focus()
  }, [isSent])

  const heroTitle = rival ? RIVAL_COPY[rival].h1 : 'Tu partido arranca acá.'
  const sheetLead = rival ? RIVAL_COPY[rival].sub : 'Entrá o creá tu cuenta gratis sin contraseña.'
  const error = errorOf(state)

  const emailForm = (
    <form action={formAction} className="grid gap-2.5" noValidate>
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="terms" value="on" />
      <div className="grid gap-1.5">
        <Label htmlFor="email" className="sr-only">
          Email
        </Label>
        <Input
          ref={emailRef}
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          placeholder="vos@email.com"
          defaultValue={state.status === 'idle' ? undefined : state.email}
          aria-invalid={state.status === 'error' ? 'true' : undefined}
          aria-describedby={error ? 'email-error' : undefined}
          className="ig-login__input placeholder:text-portal-soft placeholder:opacity-100"
        />
        {error && (
          <p id="email-error" role="alert" className="rv-err px-1">
            {error}
          </p>
        )}
      </div>
      <SubmitButton
        variant="pill"
        size="pill"
        className="rv-go w-full disabled:opacity-100"
        pendingLabel="Enviando…"
      >
        Mandame el link
      </SubmitButton>
    </form>
  )

  return (
    <>
      {/* Foto real de la cancha nocturna con reflectores */}
      <div className="ig-login__hero">
        <Image
          src="/para-jugadores/ingresar.webp"
          alt=""
          fill
          priority
          sizes="(min-width: 768px) 440px, 100vw"
        />
        <div className="ig-login__scrim" aria-hidden />
        <header className="ig-login__bar">
          <Link href="/" aria-label="Volver al inicio" className="ig-login__icon-btn">
            <ArrowLeftIcon className="size-4.5" weight="bold" aria-hidden />
          </Link>
          <Link
            href="/"
            aria-label="TurnoGol"
            className="font-display text-[21px] leading-none font-black tracking-[-0.04em] text-white italic drop-shadow-[0_1px_6px_rgba(0,0,0,0.5)]"
          >
            TURNO<span className="text-[#34d399]">GOL</span>
          </Link>
          <ThemeButton className="ig-login__icon-btn text-white" />
        </header>
        <div className="ig-login__hero-copy">
          {!isSent ? (
            <h1 className="ig-login__title">{heroTitle}</h1>
          ) : (
            <p className="ig-login__title" aria-hidden>
              {heroTitle}
            </p>
          )}
        </div>
      </div>

      {/* Hoja limpia al alcance del pulgar */}
      <div className="ig-login__sheet">
        {isSent ? (
          <div className="rv-swap my-auto grid justify-items-center gap-4 py-3 text-center">
            <span className="rv-badge rv-tap mb-0">
              <EnvelopeIcon aria-hidden />
            </span>
            <div className="space-y-1.5">
              <h1
                ref={sentHeadingRef}
                tabIndex={-1}
                className="text-[24px] leading-tight font-extrabold tracking-[-0.03em] text-portal-ink outline-hidden"
              >
                Revisá tu email
              </h1>
              <p className="max-w-[34ch] text-[14.5px] leading-relaxed break-words text-portal-muted">
                Te mandamos un link a{' '}
                <strong className="font-semibold text-portal-ink">{state.email}</strong> para entrar
                sin contraseña.
              </p>
            </div>
            <p className="text-[13px] text-portal-soft">
              ¿No te llegó? Revisá Spam o fijate que el email esté bien escrito.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <ResendLinkForm
                action={action}
                fields={{ email: state.email, next, terms: 'on' }}
                sentAt={state.at}
                scope="ingresar"
                button={GHOST_BUTTON}
                resentNotice="Listo: te mandamos otro link. Usá el del último mail."
              />
              <Button type="button" {...GHOST_BUTTON} onClick={() => setDiscarded(state)}>
                Usar otro email
              </Button>
            </div>
          </div>
        ) : (
          <section aria-label="Ingresar" className="grid gap-4">
            <DeletedNotice />
            <p className="text-center text-[14.5px] leading-[1.4] text-portal-muted">{sheetLead}</p>

            {inAppBrowser ? (
              <>
                {emailForm}
                <div aria-hidden className="ig-login__or">
                  ¿Preferís Google?
                </div>
                <InAppBrowserNotice glass />
              </>
            ) : (
              <>
                <GoogleForm googleAction={googleAction} next={next} />
                <div aria-hidden className="ig-login__or">
                  o con tu email
                </div>
                {emailForm}
              </>
            )}

            <p className="px-1 text-center text-[12.5px] leading-[1.4] text-portal-soft">
              Al continuar declarás que sos mayor de 18 años y aceptás los{' '}
              <Link
                href="/terminos"
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  PORTAL_LINK,
                  'inline-flex min-h-11 items-center font-semibold text-portal-ink underline underline-offset-4',
                )}
              >
                Términos y condiciones
                <span className="sr-only"> (se abre en otra pestaña)</span>
              </Link>
              .
            </p>
          </section>
        )}

        <ComplejoFooter />
      </div>
    </>
  )
}
