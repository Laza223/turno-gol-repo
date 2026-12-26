import { MagnifyingGlassIcon } from '@phosphor-icons/react/ssr'
import { PortalResult, PortalResultLink } from '@/components/world/PortalResult'

/** El link de un aviso (o el privado de quien lo pidió) mal copiado, o un aviso ya borrado. */
export default function NotFound() {
  return (
    <PortalResult
      icon={MagnifyingGlassIcon}
      tone="neutral"
      title="No encontramos este aviso"
      actions={<PortalResultLink href="/explorar">Buscar canchas</PortalResultLink>}
    >
      <p>Puede que el link esté mal copiado o que el partido ya haya pasado.</p>
    </PortalResult>
  )
}
