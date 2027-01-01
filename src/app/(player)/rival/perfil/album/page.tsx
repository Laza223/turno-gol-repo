import { permanentRedirect } from 'next/navigation'

/** `/rival/perfil/album` congelado: redirige 308 a `/perfil` (IA-RIVAL.md §1.3). */
export default function RivalAlbumRedirectPage() {
  permanentRedirect('/perfil')
}
