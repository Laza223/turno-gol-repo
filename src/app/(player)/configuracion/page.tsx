import { permanentRedirect } from 'next/navigation'

/**
 * `/configuracion` fue absorbida por `/perfil` (IA-RIVAL.md Fase 4).
 * El navegador conserva anclas (`#favoritos`, `#foto`, `#tus-datos`, `#avisos-de-partidos`,
 * `#mis-datos`, `#privacidad`) automáticamente sobre el redirect 308.
 */
export default function ConfiguracionRedirectPage() {
  permanentRedirect('/perfil')
}
