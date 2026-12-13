import { redirect } from 'next/navigation'
import { signOutAction } from '@/modules/auth/sign-out.action'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { sanitizeNext } from '@/lib/safe-redirect'
import { needsTermsAcceptance } from '@/modules/players/terms-gate'
import { PortalAuthFrame } from '@/components/world/PortalAuthFrame'
import { acceptTermsAction } from './actions'
import { AceptarTerminosForm } from './AceptarTerminosForm'

export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<{ next?: string }> }

export default async function AceptarTerminosPage({ searchParams }: Props) {
  // Sin sesión de jugador no hay nada que aceptar.
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar')

  const { next } = await searchParams
  const safeNext = sanitizeNext(next ?? null)
  // Quien ya aceptó (botón Atrás, link viejo) sigue de largo: no se le pide dos veces.
  if (!(await needsTermsAcceptance(user.playerId))) redirect(safeNext)

  return (
    <PortalAuthFrame signOutAction={signOutAction}>
      <AceptarTerminosForm action={acceptTermsAction} next={safeNext} />
    </PortalAuthFrame>
  )
}
