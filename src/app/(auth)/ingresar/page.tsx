import { headers } from 'next/headers'
import { isInAppBrowser } from '@/lib/in-app-browser'
import { sanitizeNext } from '@/lib/safe-redirect'
import { PortalMotionProvider } from '@/components/site/PortalMotionProvider'
import { playerLoginAction, startGoogleLoginFromIngresar } from './actions'
import { IngresarForm, type RivalIngreso } from './IngresarForm'
import './ingresar.css'
import '@/components/booking/reserva.css'

/** Quien viene de RIVAL (`next` ya sanitizado, mismo helper que la action) ve el ingreso en su idioma. */
function rivalIngreso(next: unknown): RivalIngreso | undefined {
  const path = sanitizeNext(next, '')
  if (!/^\/rival(?:[/?#]|$)/.test(path) || path.includes('..')) return undefined
  return path.startsWith('/rival/mis-partidos') ? 'partidos' : 'general'
}

export default async function IngresarPage({
  searchParams,
}: {
  searchParams?: Promise<{ next?: string | string[] }>
} = {}) {
  const rival = rivalIngreso((await searchParams)?.next)
  // El navegador interno se resuelve acá, con el header, y baja como prop: así el orden de
  // Google y el email ya viene en el HTML y no salta al hidratar.
  const inAppBrowser = isInAppBrowser((await headers()).get('user-agent'))

  return (
    <div data-auth-frame data-portal-glass className="ig-login">
      <PortalMotionProvider>
        <IngresarForm
          action={playerLoginAction}
          googleAction={startGoogleLoginFromIngresar}
          inAppBrowser={inAppBrowser}
          rival={rival}
        />
      </PortalMotionProvider>
    </div>
  )
}
