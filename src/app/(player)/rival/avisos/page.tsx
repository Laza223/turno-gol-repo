import { permanentRedirect } from 'next/navigation'

/** `/rival/avisos` fue absorbida por el tablón único `/rival` (IA-RIVAL.md Fase 3). */
export default function AvisosRedirectPage() {
  permanentRedirect('/rival')
}
