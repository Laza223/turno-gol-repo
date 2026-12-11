'use client'

import { useState, useTransition } from 'react'
import { LinkSimpleIcon } from '@phosphor-icons/react/ssr'
import AddressFinder from '@/components/geo/AddressFinder'
import { Input } from '@/components/ui/input'
import type { PickedAddress } from '@/modules/geo/geo.types'
import { generateSlug } from '@/modules/tenants/tenant.utils'
import type { WizardActionResult } from '../actions'
import { useWizardNavigation } from './use-wizard-navigation'
import { SIGNUP_INPUT_CLASS } from './signup-style'
import { StepScreen } from './StepScreen'

/** Firma de la Server Action que consume el paso (crear o, en revisita, actualizar). */
type CreateTenantAction = (
  prevState: WizardActionResult,
  formData: FormData,
) => Promise<WizardActionResult>

const MAX_NAME_IN_TITLE = 28

// Sin `next`: el estado inicial no debe disparar la navegación al montar.
const INITIAL: WizardActionResult = { success: true }

/** Datos ya guardados, en la revisita del paso. */
type TenantValues = {
  name: string
  address: string
  city: string
  province: string
  /** Slug YA asignado: en revisita se muestra el real, no el derivado del nombre. Sin slug = alta. */
  slug?: string
  latitude: number | null
  longitude: number | null
  locationIsApproximate?: boolean
}

type Props = {
  action: CreateTenantAction
  /**
   * Ausente = alta (crea el complejo). Con `slug` = revisita: edita y no toca el slug.
   * Sin `slug` solo precarga las respuestas (el alta pública retoma su borrador).
   */
  defaultValues?: TenantValues
  /** Adónde vuelve "Atrás" desde la primera pantalla. Sin esto no hay botón (es el primer paso). */
  backHref?: string
  /**
   * Oculta el link del complejo. Lo usa el borrador del modo venta: su dirección
   * es provisoria y la real se arma recién al entregarlo al dueño.
   */
  hideLink?: boolean
}

/**
 * Dos pantallas: "¿Cómo se llama tu complejo?" y "¿Dónde queda?". Se guarda al
 * confirmar la segunda.
 *
 * `useTransition` + `await action(...)` manual, NO `useActionState` — a propósito.
 * `createTenantAction` escribe cookies de sesión a mitad de camino
 * (`setStaffTenantClaim` + `refreshSession`), y eso hace que Next revalide los
 * Server Components de la página ANTES de que el cliente procese la respuesta:
 * `<StepComplejo action={createTenantAction}>` pasa a ser `<StepComplejo
 * action={updateWizardTenantAction}>` (el tenant ya existe) a mitad del submit, y
 * `useActionState` pierde la resolución de la primera action: el `next` real se
 * descarta y el paso se queda ahí. Una promesa común no pasa por ningún hook.
 */
export function StepComplejo({ action, defaultValues, backHref, hideLink = false }: Props) {
  const isEdit = defaultValues?.slug !== undefined
  const [screen, setScreen] = useState<'name' | 'place'>('name')
  const [name, setName] = useState(defaultValues?.name ?? '')
  const [nameError, setNameError] = useState<string | null>(null)

  const [place, setPlace] = useState<PickedAddress | null>(
    defaultValues?.address
      ? {
          address: defaultValues.address,
          city: defaultValues.city,
          province: defaultValues.province,
          latitude: defaultValues.latitude,
          longitude: defaultValues.longitude,
          locationIsApproximate: defaultValues.locationIsApproximate,
        }
      : null,
  )
  const [error, setError] = useState<string | null>(null)

  const [isPending, startTransition] = useTransition()
  const navigate = useWizardNavigation()

  const slug = defaultValues?.slug ?? generateSlug(name)
  // Un nombre largo en el título (28 px, itálica) empujaba el buscador fuera de la pantalla.
  const shortName = name.trim().length <= MAX_NAME_IN_TITLE ? name.trim() : ''

  function goToPlace() {
    if (name.trim().length < 2) {
      setNameError('Escribí el nombre de tu complejo.')
      return
    }
    setNameError(null)
    setScreen('place')
  }

  function confirm() {
    setError(null)
    if (!place) {
      setError('Elegí la localidad y escribí la dirección, o usá tu ubicación.')
      return
    }

    const formData = new FormData()
    formData.set('name', name.trim())
    formData.set('address', place.address)
    formData.set('city', place.city)
    formData.set('province', place.province)
    formData.set('latitude', place.latitude === null ? '' : String(place.latitude))
    formData.set('longitude', place.longitude === null ? '' : String(place.longitude))
    formData.set('locationIsApproximate', place.locationIsApproximate ? '1' : '0')

    startTransition(async () => {
      const result = await action(INITIAL, formData)
      if (!result.success) {
        // Después del await, un set* suelto ya no es parte de la transición.
        startTransition(() => setError(result.error))
        return
      }
      // La navegación la maneja el cliente (ver use-wizard-navigation): acá es donde
      // `hardNavigate` importa, porque la cookie nueva tiene que llegar aplicada.
      if (result.next) navigate(result)
    })
  }

  if (screen === 'name') {
    return (
      <StepScreen
        title="¿Cómo se llama tu complejo?"
        description="Así lo van a ver tus jugadores."
        onNext={goToPlace}
        backHref={backHref}
      >
        <label htmlFor="complejo-name" className="sr-only">
          Nombre del complejo
        </label>
        <Input
          id="complejo-name"
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setNameError(null)
          }}
          placeholder="Ej: Complejo San Martín"
          autoComplete="organization"
          autoCapitalize="words"
          enterKeyHint="next"
          maxLength={100}
          className={SIGNUP_INPUT_CLASS}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? 'complejo-name-error' : undefined}
        />
        {nameError && (
          <p
            id="complejo-name-error"
            role="alert"
            className="mt-1.5 text-sm text-red-600 dark:text-red-400"
          >
            {nameError}
          </p>
        )}
        {!hideLink && (isEdit || name.trim().length >= 2) && (
          <div className="mt-4">
            <p className="text-sm text-muted-foreground">
              {isEdit ? 'Tu link. No cambia aunque cambies el nombre.' : 'Tu link va a ser:'}
            </p>
            {/* Neutro, no "elegido": el verde queda para lo que se toca. Se corta en los guiones. */}
            <p className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-white/12 bg-white/4 px-3.5 py-2 text-sm wrap-anywhere text-slate-200">
              <LinkSimpleIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span>
                turnogol.app/<strong className="font-semibold text-white">{slug}</strong>
              </span>
            </p>
            {!isEdit && <p className="mt-2 text-sm text-slate-300">Después no se puede cambiar.</p>}
          </div>
        )}
      </StepScreen>
    )
  }

  return (
    <StepScreen
      title={shortName ? `¿Dónde queda ${shortName}?` : '¿Dónde queda tu complejo?'}
      description="Si estás en el complejo, usá tu ubicación. Si no, escribí la dirección."
      nextLabel={isEdit ? 'Guardar' : 'Siguiente'}
      onNext={confirm}
      onBack={() => setScreen('name')}
      isPending={isPending}
      error={error}
      focusHeading
    >
      <AddressFinder
        idPrefix="complejo"
        value={place}
        onChange={(v) => {
          setPlace(v)
          setError(null)
        }}
        showMap
        inputClassName={SIGNUP_INPUT_CLASS}
      />
    </StepScreen>
  )
}
