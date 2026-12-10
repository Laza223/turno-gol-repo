'use client'

import { useState } from 'react'
import Link from 'next/link'
import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react/ssr'
import { z } from 'zod'
import { GoogleIcon } from '@/components/icons/GoogleIcon'
import { Input } from '@/components/ui/input'
import { PhoneInput } from '@/components/ui/phone-input'
import { MIN_PASSWORD_LENGTH, passwordSchema } from '@/modules/auth/password'
import { signupDraftSchema } from '@/modules/onboarding/signup-draft.schema'
import { SIGNUP_FINISH_PATH } from '@/modules/onboarding/onboarding.steps'
import { StepScreen } from '@/app/onboarding/components/StepScreen'
import { SIGNUP_INPUT_CLASS } from '@/app/onboarding/components/signup-style'
import type { SignupResult } from './actions'
import { clearSignupDraft, patchSignupDraft, type SignupDraftData } from './signup-draft'

type Field = 'name' | 'email' | 'password' | 'phone' | 'form'
type GoogleResult = { ok: true; url: string } | { ok: false; error: string }

type Props = {
  draft: SignupDraftData
  /** Código de referido de esta visita (o el guardado), ya validado. */
  referralCode: string | null
  /** Las actions llegan por prop: los módulos `'use server'` no se importan como valor acá. */
  signUpAction: (input: unknown) => Promise<SignupResult>
  googleAction: () => Promise<GoogleResult>
  onBack: () => void
  /** Google no deja entrar desde el navegador interno de Instagram: ahí va solo el mail. */
  inAppBrowser?: boolean
  /** Error con el que se llega (ej. volvió de Google con un mail de jugador). */
  initialError?: string | null
}

/** Google en blanco, como lo reconoce cualquiera: el único verde de la pantalla es "Crear mi cuenta". */
const GOOGLE_BUTTON =
  'flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-slate-50 px-4 text-base font-semibold text-slate-950 transition-colors hover:bg-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:opacity-60'

const LINK_CLASS = 'underline underline-offset-[3px] hover:text-foreground'

const emailSchema = z.string().trim().toLowerCase().pipe(z.email())

/**
 * Última pantalla del alta: celular (obligatorio, es el WhatsApp del complejo) y dos
 * caminos para crear la cuenta. Google es lo más corto (sin contraseña) y va primero; el
 * mail va abajo, con los campos a la vista y "Crear mi cuenta" como botón principal.
 * Ninguno guarda la contraseña: viaja en el submit y no toca el borrador.
 *
 * Éxito de mail: `window.location.assign`, nunca `router.push` ni `redirect()` (la
 * cookie de sesión recién puesta perdía la carrera contra WebKit móvil, #158).
 */
export function StepCuenta({
  draft,
  referralCode,
  signUpAction,
  googleAction,
  onBack,
  inAppBrowser = false,
  initialError = null,
}: Props) {
  const [phone, setPhone] = useState(draft.phone ?? '')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>(
    initialError ? { form: initialError } : {},
  )
  const [existing, setExisting] = useState(false)
  const [pending, setPending] = useState<'google' | 'mail' | null>(null)

  function fail(field: Field, message: string) {
    setErrors({ [field]: message })
    setPending(null)
  }

  /** El borrador completo, o null si falta algo del complejo o el celular no sirve. */
  function readyDraft() {
    const phoneCheck = signupDraftSchema.shape.phone.safeParse(phone)
    if (!phoneCheck.success) {
      fail('phone', 'Escribí un celular válido, con código de área.')
      return null
    }
    const parsed = signupDraftSchema.safeParse({ ...draft, phone, referralCode })
    if (!parsed.success) {
      fail('form', 'Faltan respuestas sobre tu complejo. Volvé atrás y revisalas.')
      return null
    }
    return parsed.data
  }

  async function continueWithGoogle() {
    setExisting(false)
    const complete = readyDraft()
    if (!complete) return
    setErrors({})
    setPending('google')
    // El borrador viaja por localStorage: /register/finalizar lo lee al volver de Google.
    patchSignupDraft({ phone: complete.phone, referralCode })
    try {
      const result = await googleAction()
      if (!result.ok) return fail('form', result.error)
      window.location.assign(result.url)
    } catch {
      fail('form', 'No pudimos conectar con Google. Probá con tu mail.')
    }
  }

  async function createWithMail() {
    setExisting(false)
    const complete = readyDraft()
    if (!complete) return
    if (name.trim().length < 2) return fail('name', 'Escribí tu nombre.')
    if (!emailSchema.safeParse(email).success) return fail('email', 'Ingresá un mail válido.')
    const passwordCheck = passwordSchema.safeParse(password)
    if (!passwordCheck.success) {
      return fail('password', passwordCheck.error.issues[0]?.message ?? 'Contraseña inválida.')
    }
    setErrors({})
    setPending('mail')
    patchSignupDraft({ phone: complete.phone, referralCode })
    try {
      const result = await signUpAction({ draft: complete, name: name.trim(), email, password })
      if (result.ok) {
        clearSignupDraft()
        window.location.assign(result.path)
        return
      }
      setExisting(result.existing === true)
      fail(result.field ?? 'form', result.error)
    } catch {
      // Sin esto el botón quedaba girando para siempre. La cuenta pudo haberse creado igual:
      // el reintento cae en "ese mail ya tiene una cuenta", que ofrece ingresar.
      fail('form', 'Se cortó la conexión. Tus respuestas están guardadas. Probá de nuevo.')
    }
  }

  return (
    <StepScreen
      title="Creá tu cuenta"
      description="Con tu cuenta entrás al panel de tu complejo. Empezás con 30 días gratis, sin tarjeta."
      nextLabel="Crear mi cuenta"
      onNext={() => void createWithMail()}
      isPending={pending === 'mail'}
      onBack={onBack}
      focusHeading
    >
      <div className="space-y-5">
        <PhoneInput
          id="signup-phone"
          label="Tu celular"
          helper="Es el WhatsApp de tu complejo."
          value={phone}
          onChange={setPhone}
          error={errors.phone}
          aria-invalid={errors.phone ? true : undefined}
          inputClassName={SIGNUP_INPUT_CLASS}
          // Mismo alto que el resto de los campos del alta (48 px) y la ayuda en 14 px.
          className="[&_button]:h-12 md:[&_button]:h-12 [&_p]:text-sm"
        />

        {!inAppBrowser && (
          <div>
            <button
              type="button"
              className={GOOGLE_BUTTON}
              disabled={pending !== null}
              onClick={() => void continueWithGoogle()}
            >
              <GoogleIcon className="size-5 shrink-0" />
              {pending === 'google' ? 'Abriendo Google…' : 'Continuar con Google'}
            </button>
            <p className="mt-2 text-center text-sm text-muted-foreground">
              Más rápido, sin contraseña.
            </p>
          </div>
        )}

        {!inAppBrowser && (
          <p className="flex items-center gap-3 text-sm text-muted-foreground before:flex-1 before:border-t before:border-white/12 after:flex-1 after:border-t after:border-white/12">
            o con tu mail
          </p>
        )}

        <TextField
          id="signup-name"
          label="Tu nombre"
          value={name}
          onChange={setName}
          error={errors.name}
          autoComplete="given-name"
          autoCapitalize="words"
          enterKeyHint="next"
        />
        <TextField
          id="signup-email"
          label="Tu email"
          type="email"
          value={email}
          onChange={setEmail}
          error={errors.email}
          autoComplete="email"
          enterKeyHint="next"
          placeholder="vos@micomplejo.com"
        />
        <div className="space-y-1.5">
          <label htmlFor="signup-password" className="text-sm font-medium text-foreground">
            Contraseña
          </label>
          <div className="relative">
            <Input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              enterKeyHint="done"
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? 'signup-password-error' : 'signup-password-help'}
              className={`pr-12 ${SIGNUP_INPUT_CLASS}`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground"
            >
              {showPassword ? (
                <EyeSlashIcon className="size-5" aria-hidden />
              ) : (
                <EyeIcon className="size-5" aria-hidden />
              )}
            </button>
          </div>
          {errors.password ? (
            <FieldError id="signup-password-error">{errors.password}</FieldError>
          ) : (
            // Fija, no como placeholder: la regla tiene que seguir a la vista mientras se escribe.
            <p id="signup-password-help" className="text-sm text-muted-foreground">
              Mínimo {MIN_PASSWORD_LENGTH} caracteres.
            </p>
          )}
        </div>

        {errors.form && <FieldError>{errors.form}</FieldError>}
        {/* En otra pestaña: el celular tipeado acá todavía no está en el borrador. */}
        <p className="text-sm text-muted-foreground">
          Al crear tu cuenta aceptás los{' '}
          <Link href="/terminos" target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
            términos
          </Link>{' '}
          y la{' '}
          <Link href="/privacidad" target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
            política de privacidad
          </Link>
          .
        </p>
        <p className="text-sm text-muted-foreground">
          {existing ? 'Entrá con esa cuenta. ' : '¿Ya tenés cuenta? '}
          <Link
            href={`/login?next=${encodeURIComponent(SIGNUP_FINISH_PATH)}`}
            // Lo cargado no se pierde: al entrar con esa cuenta se crea este complejo. El
            // celular tipeado acá todavía no estaba en el borrador.
            onClick={() => {
              if (signupDraftSchema.shape.phone.safeParse(phone).success) {
                patchSignupDraft({ phone, referralCode })
              }
            }}
            className="inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-[3px]"
          >
            Ingresar
          </Link>
        </p>
      </div>
    </StepScreen>
  )
}

function FieldError({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <p id={id} role="alert" className="text-sm text-red-700 dark:text-red-400">
      {children}
    </p>
  )
}

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  ...input
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  type?: string
  autoComplete?: string
  autoCapitalize?: string
  placeholder?: string
  enterKeyHint?: 'next' | 'done'
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={SIGNUP_INPUT_CLASS}
        {...input}
      />
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  )
}
