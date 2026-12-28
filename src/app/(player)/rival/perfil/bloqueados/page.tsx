import { permanentRedirect } from 'next/navigation'

/** `/rival/perfil/bloqueados` vive ahora dentro de Privacidad y cuenta en `/perfil#privacidad`. */
export default function RivalBlockedRedirectPage() {
  permanentRedirect('/perfil#privacidad')
}
