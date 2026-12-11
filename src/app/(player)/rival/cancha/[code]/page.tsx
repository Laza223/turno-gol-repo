import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { MatchdayPage } from './matchday/MatchdayPage'

// El link es privado del grupo: noindex. La imagen de vista previa la pone `opengraph-image.tsx`.
export const metadata: Metadata = {
  title: 'Partido · RIVAL',
  robots: { index: false, follow: false },
}

/**
 * La cancha de RIVAL Fase 1. El jugador entra por `/rival/p/<12 símbolos>` y `next.config.ts` lo
 * reescribe acá: así la fuente y el CSS de Dark Stadium quedan en esta ruta y no entran a la
 * página de v1 (`/rival/p/<10>`), que sigue intacta.
 * Sin loading.tsx en /rival: el notFound() quedaría en 200.
 */
export default async function RivalCanchaPage(props: {
  params: Promise<{ code: string }>
  searchParams: Promise<{ creado?: string; rival_intent?: string }>
}) {
  if (!(await isRivalEnabled())) notFound()
  const [{ code }, { creado, rival_intent: linkToken }, user] = await Promise.all([
    props.params,
    props.searchParams,
    extractAuthUser(),
  ])
  return <MatchdayPage code={code} creado={creado} linkToken={linkToken} user={user} />
}
