'use client'

import { useActionState } from 'react'
import { CheckIcon } from '@phosphor-icons/react/ssr'
import { FormField, FormQuestion, FormSection } from '@/components/ui/form-field'
import { Notice } from '@/components/ui/notice'
import { SubmitButton } from '@/components/ui/submit-button'
import { PhoneInput } from '@/components/ui/phone-input'
import AddressFinder from '@/components/geo/AddressFinder'
import type { UpdateTenantProfileResult } from './actions'
import { useSuccessToast } from '../use-success-toast'

type UpdateTenantProfileAction = (
  prevState: UpdateTenantProfileResult,
  formData: FormData,
) => Promise<UpdateTenantProfileResult>

const INITIAL: UpdateTenantProfileResult = { success: true }

const inputClass =
  'flex h-11 md:h-10 w-full rounded-lg border border-border bg-card px-3.5 text-base md:text-sm text-foreground shadow-xs transition placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus:border-emerald-500'

/**
 * Rediseño de Configuración → Perfil: "Datos del complejo" fusiona el
 * contacto público (teléfono, WhatsApp, email) y la ubicación (dirección,
 * localidad, provincia, punto en el mapa) en un solo form con un solo botón
 * "Guardar cambios" — antes eran `TenantContactForm`/`TenantLocationForm`,
 * dos cards con dos submits. Los dos componentes viejos siguen existiendo sin
 * tocar (tienen stories propios), pero `updateTenantContactAction` ya no
 * existe: solo sobrevive el tipo `UpdateTenantContactResult` para tipar
 * `TenantContactForm.tsx`. `updateTenantLocationAction` sí sigue viva tal
 * cual (la ejercita `settings-perfil-actions.test.ts`).
 */
export function TenantProfileForm({
  currentPhone,
  currentEmail,
  currentWhatsapp,
  currentAddress,
  currentCity,
  currentProvince,
  currentLatitude,
  currentLongitude,
  action,
}: {
  currentPhone: string
  currentEmail: string
  currentWhatsapp: string | null
  currentAddress: string
  currentCity: string
  currentProvince: string
  currentLatitude: number | null
  currentLongitude: number | null
  action: UpdateTenantProfileAction
}) {
  const [state, formAction] = useActionState(action, INITIAL)
  useSuccessToast(state, 'Datos guardados.')
  const hasLocation = currentLatitude !== null && currentLongitude !== null

  // Un bloque por tema (formularios, 2026-12-04): la tarjeta con los datos y, debajo, el botón en
  // la suya. Lo obligatorio no lleva marca; lo opcional dice "(opcional)".
  return (
    <form action={formAction} className="space-y-3">
      <FormSection
        title="Contacto y ubicación"
        description="Cómo te encuentra y te escribe el jugador."
      >
        <div className="max-w-xl space-y-5">
          <FormField label="Teléfono" htmlFor="tenant-contact-phone">
            <PhoneInput
              id="tenant-contact-phone"
              name="phone"
              defaultValue={currentPhone}
              required
            />
          </FormField>

          <FormField
            label="WhatsApp"
            htmlFor="tenant-contact-whatsapp"
            optional
            hint="Si lo dejás vacío, los jugadores te escriben al teléfono de arriba."
          >
            <PhoneInput
              id="tenant-contact-whatsapp"
              name="whatsapp"
              defaultValue={currentWhatsapp ?? ''}
            />
          </FormField>

          <FormField
            label="Email de contacto"
            htmlFor="tenant-contact-email"
            hint="Se lo damos al jugador si cancela y le tenés que devolver la seña."
          >
            <input
              id="tenant-contact-email"
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={currentEmail}
              required
              aria-describedby="tenant-contact-email-ayuda"
              className={inputClass}
            />
          </FormField>

          {/* Un grupo de campos (dirección, localidad, provincia, mapa): rótulo de grupo. */}
          <FormQuestion label="Dónde queda">
            {!hasLocation && (
              // H145 (heredado de TenantLocationForm): mismo tratamiento de warning
              // que el resto del panel para no perderse entre los otros campos.
              <Notice tone="warning">
                Sin esto tu complejo no aparece en el mapa del buscador ni podemos mostrarle al
                jugador a cuántos kilómetros está.
              </Notice>
            )}
            <AddressFinder
              idPrefix="tenant-location"
              names
              showMap
              value={
                currentAddress && currentCity && currentProvince
                  ? {
                      address: currentAddress,
                      city: currentCity,
                      province: currentProvince,
                      latitude: currentLatitude,
                      longitude: currentLongitude,
                    }
                  : null
              }
            />
          </FormQuestion>
        </div>
      </FormSection>

      {!state.success && <Notice tone="error">{state.error}</Notice>}

      <div className="rounded-xl border border-border bg-card px-5 py-4 shadow-xs md:flex md:justify-end">
        <SubmitButton pendingLabel="Guardando…" className="w-full md:w-auto">
          <CheckIcon aria-hidden="true" />
          Guardar cambios
        </SubmitButton>
      </div>
    </form>
  )
}
