import type { ReactNode } from 'react'
import { PortalWorld } from '@/components/world/PortalWorld'

/**
 * Monta el mundo del portal sobre la ficha del complejo. `torneos/*` queda afuera a propósito: no
 * es parte de este rediseño.
 *
 * Sin `loading.tsx` en este segmento: escondería el contenido a quien lee sin JavaScript
 * (`.claude/rules/server-actions.md`, "Rutas públicas y status HTTP").
 */
export default function PerfilLayout({ children }: { children: ReactNode }) {
  return <PortalWorld>{children}</PortalWorld>
}
