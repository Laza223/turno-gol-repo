import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { buildMetadata } from '@/lib/seo/metadata'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { RIVAL_CARD_TERMS_VERSION, RIVAL_RULES_PATH } from '@/modules/rival/rival-terms'
import { RivalRules } from './RivalRules'

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: 'Reglas · RIVAL',
    description: 'Cómo se juega en RIVAL y qué datos guardamos.',
    path: RIVAL_RULES_PATH,
    noIndex: true,
  })
}

// Sin loading.tsx: el notFound() quedaría en 200 (ver `../page.tsx`).

/**
 * Las reglas que se aceptan con el apodo. Detrás del flag global `rival`, sin mirar la lista de
 * emails: es un texto legal y se puede leer sin estar en el piloto ni tener sesión.
 */
export default async function RivalReglasPage() {
  if (!(await isRivalEnabled())) notFound()
  return <RivalRules version={RIVAL_CARD_TERMS_VERSION} />
}
