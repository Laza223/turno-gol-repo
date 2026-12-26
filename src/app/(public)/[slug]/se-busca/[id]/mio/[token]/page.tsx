import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getRequesterCall } from '@/modules/match-calls/match-call.service'
import { getPublicTenant } from '@/modules/tenants/public.service'
import { verifyMatchCallToken } from '@/shared/security/match-call-token'
import { isUuid } from '@/shared/validation/primitives'
import { closeOwnMatchCallAction, removeOwnNumberAction } from '../../actions'
import { RequesterView } from './RequesterView'

export const metadata: Metadata = {
  title: 'Tu aviso',
  robots: { index: false, follow: false },
  // El link es la llave: que no viaje como referer a otro sitio.
  referrer: 'no-referrer',
}

type Props = { params: Promise<{ slug: string; id: string; token: string }> }

/**
 * `/<slug>/se-busca/<id>/mio/<token>`: el link privado de quien pidió el aviso. Abrirlo no cambia
 * nada (WhatsApp abre los links para la vista previa): todo pasa por un botón. Anda aunque el flag
 * esté apagado: sacar el número propio no se frena.
 */
export default async function RequesterPage(props: Props) {
  const { slug, id, token } = await props.params
  if (!isUuid(id) || !verifyMatchCallToken(id, token)) notFound()
  const tenant = await getPublicTenant(slug)
  const call = tenant ? await getRequesterCall(tenant.id, id) : null
  if (!call) notFound()

  return (
    <RequesterView
      call={call}
      now={new Date()}
      closeAction={closeOwnMatchCallAction.bind(null, slug, id, token)}
      removeNumberAction={removeOwnNumberAction.bind(null, slug, id, token)}
    />
  )
}
