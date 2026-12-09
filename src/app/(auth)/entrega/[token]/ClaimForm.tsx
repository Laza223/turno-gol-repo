'use client'

import { useState } from 'react'
import Link from 'next/link'
import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react/ssr'
import { Input } from '@/components/ui/input'
import { PhoneInput } from '@/components/ui/phone-input'
import { passwordSchema } from '@/modules/auth/password'
import { TERMS_REQUIRED_MESSAGE } from '@/shared/terms'
import { phone as phoneSchema } from '@/shared/validation/primitives'
import { StepScreen } from '@/app/onboarding/components/StepScreen'
import { SIGNUP_INPUT_CLASS } from '@/app/onboarding/components/signup-style'
import type { ClaimFormResult } from './actions'

type Field = Extract<ClaimFormResult, { ok: false }>['field']

type Props = {
  tenantName: string
  city: string
  ownerEmail: string
  /** La action llega por prop, con el token ya atado. */
  claimAction: (input: unknown) => Promise<ClaimFormResult>
}

/**
 * Lo que ve el dueño al abrir el link de entrega: su complejo ya cargado y lo mínimo
 * para crear la cuenta. El mail no se elige: es el que dio en la visita.
 *
 * Éxito: `window.location.assign`, nunca `router.push` ni `redirect()` (la cookie de
 * sesión recién puesta perdía la carrera contra WebKit móvil, #158).
 */
export function ClaimForm({ tenantName, city, ownerEmail, claimAction }: Props) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [terms, setTerms] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [pending, setPending] = useState(false)

  function fail(field: Field, message: string) {
    setErrors({ [field]: message })
    setPending(false)
  }

  async function submit() {
    if (name.trim().length < 2) return fail('name', 'Escribí tu nombre.')
    if (!phoneSchema.safeParse(phone).success) {
      return fail('phone', 'Escribí un celular válido, con código de área.')
    }
    const passwordCheck = passwordSchema.safeParse(password)
    if (!passwordCheck.success) {
      return fail('password', passwordCheck.error.issues[0]?.message ?? 'Contraseña inválida.')
    }
    if (!terms) return fail('terms', TERMS_REQUIRED_MESSAGE)
    setErrors({})
    setPending(true)
    try {
      const result = await claimAction({ name: name.trim(), phone, password, terms })
      if (result.ok) {
        window.location.assign(result.path)
        return
      }
      fail(result.field, result.error)
    } catch {
      fail('form', 'No pudimos crear tu cuenta. Revisá tu conexión y probá de nuevo.')
    }
  }

  return (
    <StepScreen
      title={`${tenantName} ya está en TurnoGol`}
      accent={tenantName}
      description={`${city}. Creá tu cuenta y arrancan tus 30 días de prueba.`}
      nextLabel="Crear mi cuenta"
      onNext={() => void submit()}
      isPending={pending}
      error={errors.form}
    >
      <div className="space-y-5">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">Tu mail</p>
          <p className="break-all text-base text-foreground">{ownerEmail}</p>
          <p className="text-sm text-muted-foreground">
            Con este mail entrás a tu panel. Si no es el tuyo, no sigas: avisale a quien te mandó el
            link.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="claim-name" className="text-sm font-medium text-foreground">
            Tu nombre
          </label>
          <Input
            id="claim-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="given-name"
            autoCapitalize="words"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? 'claim-name-error' : undefined}
            className={SIGNUP_INPUT_CLASS}
          />
          {errors.name && <FieldError id="claim-name-error">{errors.name}</FieldError>}
        </div>

        <PhoneInput
          id="claim-phone"
          label="Tu celular"
          helper="Es el WhatsApp de tu complejo."
          value={phone}
          onChange={setPhone}
          error={errors.phone}
        />

        <div className="space-y-1.5">
          <label htmlFor="claim-password" className="text-sm font-medium text-foreground">
            Creá tu contraseña
          </label>
          <div className="relative">
            <Input
              id="claim-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres"
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? 'claim-password-error' : undefined}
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
          {errors.password && <FieldError id="claim-password-error">{errors.password}</FieldError>}
        </div>

        <div>
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={terms}
              onChange={(e) => setTerms(e.target.checked)}
              aria-invalid={errors.terms ? true : undefined}
              aria-describedby={errors.terms ? 'claim-terms-error' : undefined}
              className="mt-0.5 size-6 shrink-0 accent-emerald-500"
            />
            <span className="text-base text-foreground">Acepto los términos y condiciones</span>
          </label>
          {/* Fuera del rótulo: adentro, tocar cerca del link tildaba la casilla. */}
          <Link
            href="/terminos"
            target="_blank"
            className="ml-9 flex min-h-11 w-fit items-center text-sm font-semibold text-emerald-300 hover:underline"
          >
            Leer los términos y condiciones
          </Link>
          {errors.terms && <FieldError id="claim-terms-error">{errors.terms}</FieldError>}
        </div>
      </div>
    </StepScreen>
  )
}

function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="text-sm text-red-700 dark:text-red-400">
      {children}
    </p>
  )
}
