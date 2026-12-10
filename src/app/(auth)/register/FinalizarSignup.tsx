'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'
import { PhoneInput } from '@/components/ui/phone-input'
import { TgBallSpinner } from '@/components/ui/tg-ball-spinner'
import { signupDraftSchema } from '@/modules/onboarding/signup-draft.schema'
import { SIGNUP_FINISH_PATH } from '@/modules/onboarding/onboarding.steps'
import type { SignupResult } from './actions'
import { clearSignupDraft, patchSignupDraft, useSignupDraft } from './signup-draft'
import { SIGNUP_INPUT_CLASS, SIGNUP_TITLE_CLASS } from '@/app/onboarding/components/signup-style'

/** Las respuestas del complejo sin el celular: quien ingresó con una cuenta que ya tenía puede no haberlo cargado. */
const answersSchema = signupDraftSchema.omit({ phone: true, referralCode: true })

type Props = {
  /** `finalizeGoogleSignupAction`, por prop (ver `StepCuenta`). */
  action: (input: unknown) => Promise<SignupResult>
}

/**
 * Cierre del alta con la sesión ya abierta: la vuelta de Google, o quien ingresó con una
 * cuenta que ya tenía (`/login?next=`). El borrador sigue en el celular, así que se crea
 * el complejo y se navega a donde diga el servidor (`window.location.assign`, por la misma
 * carrera de WebKit móvil que en el alta por mail, #158). Si falta solo el celular, se pide acá.
 */
export function FinalizarSignup({ action }: Props) {
  const { ready, draft } = useSignupDraft()
  const parsed = signupDraftSchema.safeParse(draft)
  const [phase, setPhase] = useState<'working' | 'done'>('working')
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  const complete = ready && parsed.success ? parsed.data : null
  useEffect(() => {
    // La ref frena el segundo disparo del efecto en dev (StrictMode): crear dos veces el complejo no.
    if (!complete || started.current || error) return
    started.current = true
    void action(complete)
      .then((result) => {
        if (result.ok) {
          // `done` antes de limpiar: sin borrador la pantalla mostraría "no encontramos tus respuestas".
          setPhase('done')
          clearSignupDraft()
          window.location.assign(result.path)
          return
        }
        setError(result.error)
      })
      // Red caída a mitad de camino: sin esto quedaba "Creando tu complejo" girando sin salida.
      // La action es idempotente, así que "Intentar de nuevo" no crea dos complejos.
      .catch(() => setError('Se cortó la conexión. Tus respuestas están guardadas.'))
  }, [complete, action, error])

  function retry() {
    started.current = false
    setError(null)
  }

  if (!ready) return <Frame>{null}</Frame>

  if (!complete && phase === 'working' && answersSchema.safeParse(draft).success) {
    return <MissingPhone />
  }

  if (!complete && phase === 'working') {
    return (
      <Frame>
        <h1 className={SIGNUP_TITLE_CLASS}>No encontramos las respuestas de tu complejo</h1>
        <p className="mt-2 text-base text-muted-foreground">
          Pasa si abrís el link desde otro celular o si se borraron los datos del navegador. Cargalo
          de nuevo, son pocos toques.
        </p>
        <Link href="/register" className={`${buttonVariants()} mt-6 w-full`}>
          Cargar mi complejo
        </Link>
      </Frame>
    )
  }

  if (error) {
    return (
      <Frame>
        <h1 className={SIGNUP_TITLE_CLASS}>No pudimos crear tu complejo</h1>
        <p role="alert" className="mt-2 text-base text-muted-foreground">
          {error}
        </p>
        <Button className="mt-6 w-full" onClick={retry}>
          Intentar de nuevo
        </Button>
        <Link href="/register" className={`${buttonVariants({ variant: 'ghost' })} mt-2 w-full`}>
          Revisar mis respuestas
        </Link>
        {/* Si la sesión venció, "Intentar de nuevo" no alcanza: hay que volver a entrar. */}
        <Link
          href={`/login?next=${encodeURIComponent(SIGNUP_FINISH_PATH)}`}
          className={`${buttonVariants({ variant: 'ghost' })} mt-2 w-full`}
        >
          Volver a ingresar
        </Link>
      </Frame>
    )
  }

  return (
    <Frame>
      <div role="status" className="flex flex-col items-center gap-4 py-6 text-center">
        <TgBallSpinner size="md" aria-hidden />
        <h1 className={SIGNUP_TITLE_CLASS}>Creando tu complejo</h1>
        <p className="text-base text-muted-foreground">Estamos cargando tus canchas y horarios.</p>
      </div>
    </Frame>
  )
}

/** Están todas las respuestas menos el celular: se pide y, al guardarlo, arranca la creación. */
function MissingPhone() {
  const [phone, setPhone] = useState('')
  const [error, setError] = useState<string | null>(null)
  return (
    <Frame>
      <h1 className={SIGNUP_TITLE_CLASS}>Falta tu celular</h1>
      <p className="mt-2 text-base text-muted-foreground">
        Es el WhatsApp de tu complejo. Con eso lo terminamos de crear.
      </p>
      <form
        noValidate
        className="mt-6 space-y-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (!signupDraftSchema.shape.phone.safeParse(phone).success) {
            setError('Escribí un celular válido, con código de área.')
            return
          }
          // Al guardarlo el borrador queda completo y el efecto de arriba crea el complejo.
          patchSignupDraft({ phone })
        }}
      >
        <PhoneInput
          id="finalizar-phone"
          label="Tu celular"
          value={phone}
          onChange={(v) => {
            setPhone(v)
            setError(null)
          }}
          error={error ?? undefined}
          aria-invalid={error ? true : undefined}
          inputClassName={SIGNUP_INPUT_CLASS}
          className="[&_button]:h-12 md:[&_button]:h-12 [&_p]:text-sm"
        />
        <Button type="submit" className="h-12 w-full text-base md:h-12">
          Crear mi complejo
        </Button>
      </form>
    </Frame>
  )
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-lg px-4 pb-12 pt-28">
      <div className="signup-glass rounded-2xl p-6 md:p-8">{children}</div>
    </div>
  )
}
