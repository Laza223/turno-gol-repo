import type { Metadata } from 'next'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import { SiteHeaderShell } from '@/components/site/SiteHeaderShell'
import { cn } from '@/lib/utils'
import { readHandoff } from '@/modules/sales/handoff.service'
import { SignupFrame } from '@/app/onboarding/components/SignupFrame'
import { WizardShell } from '@/app/onboarding/components/WizardShell'
import { SIGNUP_BUTTON_CLASS, SIGNUP_TITLE_CLASS } from '@/app/onboarding/components/signup-style'
import { claimHandoffAction } from './actions'
import { ClaimForm } from './ClaimForm'

export const dynamic = 'force-dynamic'

// El token va en la URL: que no lo indexe nadie ni viaje como referer a otro sitio.
export const metadata: Metadata = {
  title: { absolute: 'Tu complejo en TurnoGol' },
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

function Notice({ title, body, cta }: { title: string; body: string; cta?: boolean }) {
  return (
    <WizardShell>
      <h1 className={SIGNUP_TITLE_CLASS}>{title}</h1>
      <p className="mt-2 text-base text-muted-foreground">{body}</p>
      {cta && (
        <Link href="/login" className={cn(buttonVariants(), SIGNUP_BUTTON_CLASS, 'mt-7 w-full')}>
          Ingresar
        </Link>
      )}
    </WizardShell>
  )
}

/**
 * Link de entrega: el dueño se queda con el complejo que se le cargó en la visita.
 * Abrir la página NO consume el link (el previsualizador de WhatsApp lo abre antes).
 */
export default async function HandoffPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params
  const view = token.length <= 100 ? await readHandoff(token) : ({ state: 'gone' } as const)

  return (
    <SignupFrame darkPortals>
      <SiteHeaderShell />
      {/* El encabezado flota (`fixed`): mismo respiro que el alta (`SignupFlow`). */}
      <div className="pt-20 md:pt-24">
        {view.state === 'open' ? (
          <ClaimForm
            tenantName={view.tenantName}
            city={view.city}
            ownerEmail={view.ownerEmail}
            claimAction={claimHandoffAction.bind(null, token)}
          />
        ) : view.state === 'claimed' ? (
          <Notice
            title="Tu cuenta ya está creada"
            body="Ingresá con tu mail y tu contraseña."
            cta
          />
        ) : view.state === 'paused' ? (
          <Notice
            title="Tu complejo está casi listo"
            body="Estamos terminando de cargarlo. Probá de nuevo en un rato con este mismo link."
          />
        ) : (
          <Notice
            title="Este link ya no sirve"
            body="Venció o lo cancelaron. Pedile uno nuevo a quien te lo mandó."
          />
        )}
      </div>
    </SignupFrame>
  )
}
