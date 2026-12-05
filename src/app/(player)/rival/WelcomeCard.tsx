'use client'

import { useRef } from 'react'
import { cn } from '@/lib/utils'
import '@/components/booking/reserva.css'
import '@/components/world/portal-app.css'
import './rival.css'
import { IdentityFields, ProfileFields } from './welcome-card/WelcomeFields'
import { RulesBlock, WelcomeFooter } from './welcome-card/WelcomeFooter'
import {
  INTRO,
  type WelcomeAction,
  type WelcomeNeeds,
  type WelcomePhoto,
} from './welcome-card/welcome-copy'
import { useWelcomeForm } from './welcome-card/use-welcome-form'

export type { WelcomeNeeds, WelcomePhoto }

/** Sin nada que aceptar ni perfil, el botón solo guarda. */
function defaultSubmitLabel({ identity, profile }: WelcomeNeeds): string {
  if (identity && !profile) return 'Aceptar y armar mi partido'
  return identity || profile ? 'Aceptar y seguir' : 'Guardar y seguir'
}

function defaultIntro({ identity, name, profile, position }: WelcomeNeeds): string {
  if (identity) return profile ? INTRO.both : INTRO.identity
  if (name) return profile ? INTRO.nameAndProfile : INTRO.name
  return position ? INTRO.profile : INTRO.profileRival
}

/**
 * La bienvenida RIVAL (spec §7) en dos momentos (decisión 2026-10-28): `identity` pide el nombre y
 * las reglas (alcanza para armar); `profile` pide la posición y la zona (al sumarse o pedir
 * sumarse). `name` (2026-12-04) pide nombre o apodo y apellido a quien no tiene apellido, también si
 * ya había aceptado las reglas. Solo se pinta y se manda lo que falta; el servidor decide qué falta
 * de verdad. Una sola tarjeta y un solo botón que acepta: "Voy" y "Pedir sumarme" la reusan con otro
 * `submitLabel`. La foto es opcional (`photo`, solo al armar): se sube al elegirla, aparte del botón
 * que acepta.
 *
 * `pinSubmit` (al sumarse): el botón que acepta va en la barra fija de abajo, como el "Voy" que abrió
 * la tarjeta, con una línea de consentimiento encima si la tarjeta lo estampa. Las reglas y el
 * consentimiento completo siguen en el flujo.
 *
 * "Ahora no" (`onDismiss` si la tarjeta se abrió en el lugar, `dismissHref` si es la página) es la
 * salida: sin ella la tarjeta es un callejón. `focusOnMount` lleva el foco al título cuando la
 * tarjeta aparece (por un toque o al volver del login); el campo del nombre NO se
 * enfoca para no abrir el teclado del celular de golpe.
 */
export function WelcomeCard({
  needs,
  defaultName,
  defaultPosition,
  defaultZone,
  action,
  submitLabel = defaultSubmitLabel(needs),
  title = 'Un dato más para sumarte',
  intro = defaultIntro(needs),
  hidden,
  photo,
  pinSubmit = false,
  onDismiss,
  dismissHref,
  focusOnMount = false,
}: {
  needs: WelcomeNeeds
  defaultName: string
  /** Lo que el jugador ya había cargado. */
  defaultPosition?: string | null
  defaultZone?: string | null
  action: WelcomeAction
  submitLabel?: string
  /** Título cuando las reglas ya están aceptadas (si no, es la bienvenida). */
  title?: string
  /** Bajada de la tarjeta: cambia según a qué se llegó ("Pedir sumarme" en vez de "Voy"). */
  intro?: string
  /** Campos ocultos que la action necesita (el código del partido en "Voy"). */
  hidden?: Record<string, string>
  /** Sin esta prop (o sin storage) la tarjeta no ofrece foto. */
  photo?: WelcomePhoto
  /** El botón que acepta va en la barra fija de abajo (al sumarse). */
  pinSubmit?: boolean
  onDismiss?: () => void
  dismissHref?: string
  focusOnMount?: boolean
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useWelcomeForm({
    action,
    needs,
    defaultName,
    defaultPosition,
    defaultZone,
    focusOnMount,
    heading,
  })

  return (
    <section
      aria-labelledby="rival-bienvenida"
      className={cn(
        'rv-panel glass-painted scroll-mt-20',
        // La barra fija con su línea de consentimiento es más alta que la reserva del marco.
        pinSubmit && needs.identity && 'mb-8 md:mb-0',
      )}
    >
      <div>
        <h2
          ref={heading}
          id="rival-bienvenida"
          tabIndex={focusOnMount ? -1 : undefined}
          className={cn('rv-h2 scroll-mt-24', focusOnMount && 'outline-hidden')}
        >
          {needs.identity ? 'Bienvenido a RIVAL' : title}
        </h2>
        <p className="rv-sub mt-1.5">{intro}</p>
      </div>

      <form onSubmit={form.handleSubmit} noValidate className="space-y-4">
        {Object.entries(hidden ?? {}).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}

        <IdentityFields
          needs={needs}
          name={form.name}
          onNameChange={form.setName}
          lastName={form.lastName}
          onLastNameChange={form.setLastName}
          photo={photo}
          fe={form.fe}
        />

        {needs.profile && (
          <ProfileFields
            needs={needs}
            // Con las dos cosas en pantalla el organizador tiene su grupo; lo tuyo no lleva título (la bajada ya lo dice).
            grouped={needs.identity && needs.profile}
            position={form.position}
            onPositionChange={form.setPosition}
            zone={form.zone}
            onZoneChange={form.setZone}
            fe={form.fe}
          />
        )}

        {needs.identity && <RulesBlock needs={needs} />}

        <WelcomeFooter
          needs={needs}
          error={form.error}
          hasFieldErrors={form.hasFieldErrors}
          pending={form.pending}
          submitLabel={submitLabel}
          pinSubmit={pinSubmit}
          onDismiss={
            onDismiss &&
            (() => {
              form.leave()
              onDismiss()
            })
          }
          dismissHref={dismissHref}
        />
      </form>
    </section>
  )
}
