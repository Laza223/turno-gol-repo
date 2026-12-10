'use client'

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { SegmentedProgress } from '@/components/ui/progress'
import { readStoredReferralCode, storeReferralCode } from '@/lib/referral-storage'
import {
  WIZARD_FORMATS,
  wizardCourtCountsSchema,
  type WizardPricesInput,
} from '@/modules/onboarding/onboarding.schema'
import { signupDraftSchema } from '@/modules/onboarding/signup-draft.schema'
import type { WizardActionResult } from '@/modules/onboarding/onboarding.types'
import { StepCanchas } from '@/app/onboarding/components/StepCanchas'
import { StepComplejo } from '@/app/onboarding/components/StepComplejo'
import { StepHorarios } from '@/app/onboarding/components/StepHorarios'
import { StepPrecios } from '@/app/onboarding/components/StepPrecios'
import { StepTuComplejo } from '@/app/onboarding/components/StepTuComplejo'
import { WizardMotionProvider } from '@/app/onboarding/motion-provider'
import { ComplexBuildCard, ComplexStrip } from '@/app/onboarding/components/ComplexBuildCard'
import { SIGNUP_PROGRESS_LABEL_CLASS } from '@/app/onboarding/components/signup-style'
import { generateSlug } from '@/modules/tenants/tenant.utils'
import { STEP_TRANSITION, STEP_VARIANTS } from '@/app/onboarding/components/step-transition'
import type { SignupResult } from './actions'
import { StepCuenta } from './StepCuenta'
import {
  SIGNUP_SCREENS,
  SIGNUP_SEGMENTS,
  firstIncompleteScreen,
  patchSignupDraft,
  useSignupDraft,
  type SignupDraftData,
  type SignupScreen,
} from './signup-draft'

type Props = {
  /** Las Server Actions llegan por prop desde `page.tsx` (ver `StepCuenta`). */
  signUpAction: (input: unknown) => Promise<SignupResult>
  googleAction: () => Promise<{ ok: true; url: string } | { ok: false; error: string }>
  /** `?ref=` de esta visita, ya validado. Gana sobre el código guardado por una visita previa. */
  refCode?: string | null
  inAppBrowser?: boolean
  /** Error que se muestra en la pantalla de cuenta (ej. el mail de Google era de un jugador). */
  accountError?: string | null
}

const OK = { success: true } as const satisfies WizardActionResult

const numberOrNull = (value: FormDataEntryValue | null): number | null =>
  typeof value === 'string' && value !== '' ? Number(value) : null

/**
 * El alta pública completa en una sola pantalla de /register, sin sesión: el complejo
 * primero y la cuenta al final. Cada respuesta se guarda en el borrador del celular
 * (`localStorage`); recién la última pantalla crea cuenta y complejo, de una vez.
 *
 * Reusa los pasos del wizard por rutas (`src/app/onboarding/components`): acá su
 * `action` no habla con el servidor, guarda en el borrador y pasa a la pantalla siguiente.
 */
export function SignupFlow(props: Props) {
  const { ready, draft } = useSignupDraft()
  if (!ready) {
    return (
      <div className="mx-auto w-full max-w-[34rem] px-4 pt-24 md:pt-28">
        <div role="status" aria-label="Cargando…" className="skeleton h-96 w-full rounded-2xl" />
      </div>
    )
  }
  return <Flow {...props} draft={draft} />
}

function Flow({
  draft,
  signUpAction,
  googleAction,
  refCode = null,
  inAppBrowser = false,
  accountError = null,
}: Props & { draft: SignupDraftData }) {
  const [screen, setScreenState] = useState<SignupScreen>(() => firstIncompleteScreen(draft))
  const [direction, setDirection] = useState(1)
  const rootRef = useRef<HTMLDivElement>(null)
  // Pantalla a la que ya se le movió el foco: la de la carga inicial no se toca (el foco es del navegador).
  const focusedScreen = useRef(screen)

  function setScreen(next: SignupScreen) {
    setDirection(screenIndex(next) >= screenIndex(screen) ? 1 : -1)
    setScreenState(next)
  }

  // Con `mode="wait"` el título nuevo recién existe al terminar la entrada: ahí va el foco.
  function focusTitle(definition: unknown) {
    if (definition !== 'center' || focusedScreen.current === screen) return
    focusedScreen.current = screen
    rootRef.current?.querySelector('h2')?.focus()
  }

  useEffect(() => {
    if (refCode) storeReferralCode(refCode)
  }, [refCode])

  const segment = SIGNUP_SCREENS.find((s) => s.id === screen)?.segment ?? 0

  function advance(patch: SignupDraftData, next: SignupScreen): WizardActionResult {
    patchSignupDraft(patch)
    setScreen(next)
    return OK
  }

  // Todos los precios cargados (día y noche): el más barato va a la ficha, y si hay más de
  // uno distinto la ficha dice "desde".
  const prices = (draft.prices?.formats ?? []).flatMap((row) =>
    row.nightPrice === undefined ? [row.dayPrice] : [row.dayPrice, row.nightPrice],
  )
  const cheapest = prices.length > 0 ? Math.min(...prices) : undefined
  const severalPrices = new Set(prices).size > 1

  async function saveComplex(_prev: WizardActionResult, formData: FormData) {
    const complex = signupDraftSchema.shape.complex.safeParse({
      name: formData.get('name'),
      address: formData.get('address'),
      city: formData.get('city'),
      province: formData.get('province'),
      latitude: numberOrNull(formData.get('latitude')),
      longitude: numberOrNull(formData.get('longitude')),
      locationIsApproximate: formData.get('locationIsApproximate') === '1',
    })
    if (!complex.success) {
      return { success: false, error: complex.error.issues[0]?.message ?? 'Revisá los datos.' }
    }
    return advance({ complex: complex.data }, 'canchas')
  }

  const courts = draft.courts ?? {}
  const formatsToPrice = WIZARD_FORMATS.map((format) => ({
    format,
    count: courts[String(format)] ?? 0,
  })).filter((f) => f.count > 0)

  return (
    <WizardMotionProvider>
      {/* En la compu, dos columnas: la pregunta (34rem, la tarjeta de 32rem más el margen de
          `WizardShell`) y la ficha entera a la derecha. En el celular, la ficha de una línea. */}
      <div
        ref={rootRef}
        className="lg:mx-auto lg:grid lg:w-fit lg:grid-cols-[34rem_380px] lg:items-start lg:gap-8"
      >
        <h1 className="sr-only">Creá tu complejo en TurnoGol</h1>
        <div className="min-w-0">
          <div className="mx-auto w-full max-w-[34rem] px-4 pt-24 md:pt-28">
            {/* Región viva: el foco va al título de la pregunta, y esto anuncia en qué paso está. */}
            <p aria-live="polite" className={SIGNUP_PROGRESS_LABEL_CLASS}>
              Paso {segment + 1} de {SIGNUP_SEGMENTS.length} · {SIGNUP_SEGMENTS[segment]}
            </p>
            <SegmentedProgress
              total={SIGNUP_SEGMENTS.length}
              completed={segment + 1}
              tone="neutral"
              className="mt-2.5"
            />
            {screen !== 'complejo' && (
              <ComplexStrip
                name={draft.complex?.name}
                courts={draft.courts}
                className="mt-3.5 lg:hidden"
              />
            )}
          </div>

          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <m.div
              key={screen}
              custom={direction}
              variants={STEP_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              transition={STEP_TRANSITION}
              onAnimationComplete={focusTitle}
            >
              {screen === 'complejo' && (
                <StepComplejo
                  action={saveComplex}
                  backHref="/para-complejos"
                  defaultValues={draft.complex}
                />
              )}
              {screen === 'canchas' && (
                <StepCanchas
                  initialCounts={draft.courts}
                  action={async (counts) => {
                    const parsed = wizardCourtCountsSchema.safeParse(counts)
                    if (!parsed.success) {
                      return {
                        success: false,
                        error: parsed.error.issues[0]?.message ?? 'Revisá las canchas.',
                      }
                    }
                    return advance({ courts: parsed.data }, 'horarios')
                  }}
                  onBack={() => setScreen('complejo')}
                />
              )}
              {screen === 'horarios' && (
                <StepHorarios
                  initialOpenHour={draft.schedule?.openHour}
                  initialCloseHour={draft.schedule?.closeHour}
                  action={async (schedule) => advance({ schedule }, 'precios')}
                  onBack={() => setScreen('canchas')}
                />
              )}
              {screen === 'precios' && (
                <StepPrecios
                  formats={formatsToPrice}
                  initialPrices={pricesByFormat(draft.prices)}
                  initialCutHour={draft.prices?.cutHour}
                  action={async (prices) => advance({ prices }, 'tu-complejo')}
                  onBack={() => setScreen('horarios')}
                />
              )}
              {screen === 'tu-complejo' && (
                <StepTuComplejo
                  initial={draft.profile}
                  action={async (profile) => advance({ profile }, 'cuenta')}
                  onBack={() => setScreen('precios')}
                />
              )}
              {screen === 'cuenta' && (
                <StepCuenta
                  draft={draft}
                  referralCode={refCode ?? readStoredReferralCode()}
                  signUpAction={signUpAction}
                  googleAction={googleAction}
                  inAppBrowser={inAppBrowser}
                  initialError={accountError}
                  onBack={() => setScreen('tu-complejo')}
                />
              )}
            </m.div>
          </AnimatePresence>
        </div>

        {/* Fija a la altura de la tarjeta (el progreso termina a ~9,5rem): sin relleno arriba,
            que con `sticky` se sumaría al `top`. */}
        <aside
          aria-label="Vista previa de tu página"
          className="hidden lg:sticky lg:top-[9.5rem] lg:mt-[9.5rem] lg:block"
        >
          <p className="mb-2.5 text-sm text-muted-foreground">Así te van a ver tus jugadores</p>
          <ComplexBuildCard
            name={draft.complex?.name}
            place={draft.complex ? `${draft.complex.address}, ${draft.complex.city}` : undefined}
            courts={draft.courts}
            hours={draft.schedule}
            fromPrice={cheapest}
            severalPrices={severalPrices}
            footer={
              draft.complex && (
                <p className="text-[15px] font-semibold wrap-anywhere text-muted-foreground">
                  turnogol.app/{generateSlug(draft.complex.name)}
                </p>
              )
            }
          />
        </aside>
      </div>
    </WizardMotionProvider>
  )
}

function screenIndex(screen: SignupScreen): number {
  return SIGNUP_SCREENS.findIndex((s) => s.id === screen)
}

function pricesByFormat(prices: WizardPricesInput | undefined) {
  return Object.fromEntries(
    (prices?.formats ?? []).map((row) => [
      String(row.format),
      {
        dayPrice: row.dayPrice,
        ...(row.nightPrice !== undefined ? { nightPrice: row.nightPrice } : {}),
      },
    ]),
  )
}
