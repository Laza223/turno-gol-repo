import { permanentRedirect } from 'next/navigation'

/** `/rival/perfil` fue absorbida por `/perfil` (IA-RIVAL.md Fase 4). */
export default function RivalPerfilRedirectPage() {
  permanentRedirect('/perfil')
}
