'use client'

import { useState } from 'react'
import { CheckIcon, CopyIcon, ShareNetworkIcon, XCircleIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { GlassConfirmSheet } from '@/components/world/GlassConfirmSheet'
import type { ActionResult } from '@/shared/types/action-result'
import type { RivalFormResult } from '../../actions'
import { RIVAL_ACTION, RIVAL_GHOST, RIVAL_SECONDARY } from '../../rival-classes'
import { PublishToBoard } from './PublishToBoard'

/** Firma de la Server Action (por prop, no por import: ver convenciones-stack). */
type CancelAction = (matchId: string) => Promise<ActionResult>
type PublishAction = (prev: RivalFormResult, formData: FormData) => Promise<RivalFormResult>

/**
 * "Cancelar el partido": la salida de riesgo del organizador, al final de la vista. En tono de
 * riesgo y sin ocupar todo el ancho, para que no pese igual que "Avisar al grupo".
 */
export function CancelMatch({
  matchId,
  cancelAction,
}: {
  matchId: string
  cancelAction: CancelAction
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {/* Peligroso, solo abre la confirmación: contorno rojo con ícono (rediseño 2026-12-02, 5B). */}
      <Button
        type="button"
        variant="destructive"
        onClick={() => setOpen(true)}
        className="justify-self-center"
      >
        <XCircleIcon aria-hidden />
        Cancelar el partido
      </Button>
      <GlassConfirmSheet
        open={open}
        onOpenChange={setOpen}
        title="¿Cancelás el partido?"
        description="El link va a mostrar que el partido se cayó y nadie más se va a poder sumar. A quienes ya se sumaron les avisamos por mail."
        confirmLabel="Sí, cancelar"
        cancelLabel="No, se juega"
        variant="destructive"
        onConfirm={() => cancelAction(matchId)}
      />
    </>
  )
}

/**
 * Compartir y publicar: lo que el organizador hace con el partido armado. Un solo verde, siempre
 * "Avisar al grupo" (spec §5.3; un `<a href>` que arma el servidor con el texto del estado).
 * Debajo, "Copiar link" como link de texto y la publicación (publicar o dejar de publicar). Va en
 * un lugar fijo de la vista: después del cupo y de los pedidos, antes del plantel.
 */
export function OrganizerActions({
  matchId,
  shareUrl,
  shareHref,
  boardLabel,
  whatsappPrefill,
  canSeekRival,
  publishAction,
  unpublishAction,
}: {
  matchId: string
  shareUrl: string
  /** `wa.me/?text=…` armado en el servidor (`buildShareHref`). */
  shareHref: string
  /** Con qué tipo está publicado ("Faltan 3"…); `null` = solo el grupo. */
  boardLabel: string | null
  whatsappPrefill: string | null
  /** Ver `PublishToBoard`. */
  canSeekRival: boolean
  publishAction: PublishAction
  unpublishAction: CancelAction
}) {
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopyFailed(false)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      // Sin permiso de portapapeles: el link queda a la vista para copiarlo a mano.
      setCopyFailed(true)
    }
  }

  return (
    <section aria-label="Compartir el partido" className="rv-panel glass-painted rv-rise">
      <a
        href={shareHref}
        target="_blank"
        rel="noopener noreferrer"
        // Con el form de publicar abierto, "Publicar" es el verde y este baja a secundario.
        className={publishOpen ? RIVAL_SECONDARY : RIVAL_ACTION}
      >
        <ShareNetworkIcon className="size-4 shrink-0" aria-hidden /> Avisar al grupo
      </a>
      <div className="pa-links justify-center">
        <Button
          type="button"
          variant="pill-link"
          size="pill-sm"
          onClick={copy}
          className={RIVAL_GHOST}
        >
          {copied ? (
            <>
              <CheckIcon className="size-4 shrink-0" aria-hidden /> Link copiado
            </>
          ) : (
            <>
              <CopyIcon className="size-4 shrink-0" aria-hidden /> Copiar link
            </>
          )}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {copied ? 'Link copiado' : ''}
      </p>
      {copyFailed && (
        <p className="pa-note break-all">No pudimos copiarlo solo. Copialo desde acá: {shareUrl}</p>
      )}
      <PublishToBoard
        matchId={matchId}
        boardLabel={boardLabel}
        whatsappPrefill={whatsappPrefill}
        canSeekRival={canSeekRival}
        onOpenChange={setPublishOpen}
        publishAction={publishAction}
        unpublishAction={unpublishAction}
      />
    </section>
  )
}
