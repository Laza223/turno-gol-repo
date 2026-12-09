import { MagnifyingGlassIcon } from '@phosphor-icons/react/ssr'
import { PortalResult, PortalResultLink } from '@/components/world/PortalResult'

export default function NotFound() {
  return (
    <PortalResult
      icon={MagnifyingGlassIcon}
      tone="neutral"
      title="No encontramos este complejo"
      actions={<PortalResultLink href="/explorar">Buscar otros complejos</PortalResultLink>}
    >
      <p>Puede que el link esté mal escrito o que ya no esté en TurnoGol.</p>
    </PortalResult>
  )
}
