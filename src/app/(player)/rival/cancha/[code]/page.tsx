import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { pathWithQuery, requireAcceptedTerms } from '@/modules/players/terms-gate'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { RIVAL_INTENT_PARAM } from '@/shared/security/rival-intent'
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
  searchParams: Promise<{
    creado?: string
    rival_intent?: string
    desafio?: string
    pasar?: string
  }>
}) {
  if (!(await isRivalEnabled())) notFound()
  const [{ code }, { creado, rival_intent: linkToken, desafio, pasar }, user] = await Promise.all([
    props.params,
    props.searchParams,
    extractAuthUser(),
  ])
  if (user?.type === 'player') {
    // La URL del navegador es `/rival/p/<code>`: `/rival/cancha` es solo el destino del rewrite.
    const query = { creado, [RIVAL_INTENT_PARAM]: linkToken, desafio }
    await requireAcceptedTerms(user.playerId, pathWithQuery(`/rival/p/${code}`, query))
  }
  return (
    <MatchdayPage
      code={code}
      creado={creado}
      openShare={pasar === '1'}
      linkToken={linkToken}
      challenge={typeof desafio === 'string' ? desafio : undefined}
      user={user}
    />
  )
}
