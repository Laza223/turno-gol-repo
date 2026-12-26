'use client'

import { useEffect, useState, useTransition } from 'react'
import { DownloadSimpleIcon, ShareNetworkIcon, WhatsappLogoIcon } from '@phosphor-icons/react/ssr'
import { CopyField } from '@/components/actions/copy-field'
import type { MatchCallActions } from '@/components/booking/slot-panel/actions'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { PhoneInput } from '@/components/ui/phone-input'
import { QuantityStepper } from '@/components/ui/quantity-stepper'
import { choiceChipClass, SegmentedControl } from '@/components/ui/segmented-control'
import { TgBallSpinner } from '@/components/ui/tg-ball-spinner'
import { toast } from '@/hooks/use-toast'
import { needLabel, signupsLabel } from '@/modules/match-calls/match-call-display'
import type {
  MatchCallDetail,
  MatchCallKind,
  StaffMatchCall,
} from '@/modules/match-calls/match-call.types'
import { whenLabel } from '@/modules/rival/rival-display'
import { canShareFile, downloadImage, SHARE_SHEET_FAILED_MESSAGE } from './story-share'

const KIND_OPTIONS = [
  { value: 'rival', label: 'Rival' },
  { value: 'goalkeeper', label: 'Arquero' },
  { value: 'players', label: 'Jugadores' },
] as const satisfies readonly { value: MatchCallKind; label: string }[]

const NETWORK_ERROR = 'No pudimos conectarnos. Revisá tu internet y probá de nuevo.'

type Props = {
  bookingId: string
  startsAtMs: number
  nowMs: number
  courtName: string
  /** Fútbol N de la cancha; `null` si no se sabe. */
  format: number | null
  actions: MatchCallActions
  onClose: () => void
  /** Se publicó o se cerró: la Grilla tiene que mostrar la marca. */
  onMutated: () => void
}

/**
 * "Buscar rival o jugadores" (migr. 150, docs/producto/reservas-y-grilla.md): el complejo publica
 * que a un turno le falta gente y le queda la imagen lista para su estado. Con un aviso ya
 * publicado abre directo en esa segunda pantalla.
 */
export function MatchCallDialog({
  bookingId,
  startsAtMs,
  nowMs,
  courtName,
  format,
  actions,
  onClose,
  onMutated,
}: Props) {
  const [detail, setDetail] = useState<MatchCallDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const { getDetailAction } = actions

  useEffect(() => {
    let ignore = false
    getDetailAction(bookingId)
      .then((res) => {
        if (ignore) return
        if (res.success) setDetail(res.detail)
        else setLoadError(res.error)
      })
      .catch(() => {
        if (!ignore) setLoadError(NETWORK_ERROR)
      })
    return () => {
      ignore = true
    }
  }, [bookingId, attempt, getDetailAction])

  const when = whenLabel(new Date(startsAtMs), new Date(nowMs))
  const call = detail?.call ?? null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {call ? `Buscando ${needLabel(call)}` : 'Buscar rival o jugadores'}
          </DialogTitle>
          <DialogDescription className="tabular-nums">
            {call
              ? `${when} · ${signupsLabel(call.kind, call.signups)}`
              : [when, courtName, format ? `Fútbol ${format}` : null].filter(Boolean).join(' · ')}
          </DialogDescription>
        </DialogHeader>

        {call ? (
          <Published
            call={call}
            requesterName={detail?.requesterName ?? null}
            actions={actions}
            onClosed={() => {
              toast({ title: 'Aviso cerrado', variant: 'success' })
              onMutated()
              onClose()
            }}
          />
        ) : detail ? (
          <PublishForm
            bookingId={bookingId}
            suggestedPhone={detail.suggestedPhone ?? ''}
            maxPlayers={format ? format * 2 - 1 : 21}
            publishAction={actions.publishAction}
            onPublished={(next) => {
              setDetail(next)
              onMutated()
            }}
          />
        ) : (
          <DialogBody>
            {loadError ? (
              <Notice
                tone="error"
                action={
                  <Button
                    variant="link"
                    onClick={() => {
                      setLoadError(null)
                      setAttempt((n) => n + 1)
                    }}
                  >
                    Reintentar
                  </Button>
                }
              >
                {loadError}
              </Notice>
            ) : (
              <div
                role="status"
                className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"
              >
                <TgBallSpinner size="sm" aria-hidden="true" />
                Cargando...
              </div>
            )}
          </DialogBody>
        )}
      </DialogContent>
    </Dialog>
  )
}

function PublishForm({
  bookingId,
  suggestedPhone,
  maxPlayers,
  publishAction,
  onPublished,
}: {
  bookingId: string
  suggestedPhone: string
  maxPlayers: number
  publishAction: MatchCallActions['publishAction']
  onPublished: (detail: MatchCallDetail) => void
}) {
  const [kind, setKind] = useState<MatchCallKind>('rival')
  const [players, setPlayers] = useState(1)
  const [phone, setPhone] = useState(suggestedPhone)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pending) return
    setError(null)
    startTransition(async () => {
      let message: string
      try {
        const res = await publishAction({
          bookingId,
          kind,
          playersWanted: kind === 'players' ? players : null,
          phone,
        })
        if (res.success) {
          onPublished(res.detail)
          return
        }
        message = res.error
      } catch {
        message = NETWORK_ERROR
      }
      startTransition(() => setError(message))
    })
  }

  return (
    <form onSubmit={submit} className="contents">
      <DialogBody>
        <div className="space-y-2">
          <p id="match-call-kind" className="text-sm font-medium text-foreground">
            ¿Qué falta?
          </p>
          <SegmentedControl
            aria-labelledby="match-call-kind"
            className="grid grid-cols-3 gap-2"
            value={kind}
            onValueChange={setKind}
            options={KIND_OPTIONS}
            disabled={pending}
            itemClassName={(active) => choiceChipClass(active, { dot: false })}
          />
        </div>
        {kind === 'players' && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-foreground">¿Cuántos?</p>
            <QuantityStepper
              value={players}
              onChange={setPlayers}
              min={1}
              max={maxPlayers}
              label="jugadores que faltan"
            />
          </div>
        )}
        <PhoneInput
          label="WhatsApp de quien te lo pidió"
          value={phone}
          onChange={setPhone}
          disabled={pending}
          autoComplete="off"
          helper="Los que se anoten le escriben a ese número. Si lo dejás vacío, le escriben al complejo."
        />
      </DialogBody>
      <DialogFooter>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" isLoading={pending} disabled={pending} className="w-full">
          {pending ? 'Publicando...' : 'Publicar'}
        </Button>
        {phone.trim() !== '' && (
          <p className="text-center text-sm text-muted-foreground">
            Al publicar confirmás que te dio el OK para pasar su número.
          </p>
        )}
      </DialogFooter>
    </form>
  )
}

type Plate = { ok: true; url: string; file: File; canShare: boolean } | { ok: false }

/** La imagen ya descargada: iOS solo deja compartir un archivo que ya está en memoria. */
function usePlate(callId: string, attempt: number): Plate | null {
  const [plate, setPlate] = useState<Plate | null>(null)
  useEffect(() => {
    let ignore = false
    let objectUrl: string | null = null
    const controller = new AbortController()
    fetch(`/api/public/match-call-image?id=${callId}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('match-call-image')
        const blob = await res.blob()
        if (ignore) return
        objectUrl = URL.createObjectURL(blob)
        const file = new File([blob], 'se-busca.png', { type: 'image/png' })
        setPlate({ ok: true, url: objectUrl, file, canShare: canShareFile(file) })
      })
      .catch(() => {
        if (!ignore) setPlate({ ok: false })
      })
    return () => {
      ignore = true
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [callId, attempt])
  return plate
}

function Published({
  call,
  requesterName,
  actions,
  onClosed,
}: {
  call: StaffMatchCall
  requesterName: string | null
  actions: MatchCallActions
  onClosed: () => void
}) {
  const [attempt, setAttempt] = useState(0)
  const plate = usePlate(call.id, attempt)
  const [copyNote, setCopyNote] = useState<'copied' | 'failed' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  // Medir es best-effort: si falla, el dueño ya compartió.
  const track = (method: Parameters<MatchCallActions['trackShareAction']>[0]) =>
    void actions.trackShareAction(method).catch(() => undefined)

  // La imagen sola no alcanza: el link va pegado en el texto del estado, así que se copia al
  // compartir. Sin `await` antes de `share`: Safari exige que salga del toque.
  function copyLink() {
    navigator.clipboard
      ?.writeText(call.url)
      .then(() => setCopyNote('copied'))
      .catch(() => setCopyNote('failed'))
  }

  async function share() {
    if (!plate?.ok) return
    setError(null)
    copyLink()
    if (!plate.canShare) {
      downloadImage(plate.url, plate.file.name)
      track('download')
      return
    }
    try {
      await navigator.share({ files: [plate.file] })
      track('share')
    } catch (err) {
      // Cerrar el menú de compartir sin elegir nada no es un error.
      if (err instanceof DOMException && err.name === 'AbortError') return
      setError(SHARE_SHEET_FAILED_MESSAGE)
    }
  }

  function close() {
    setError(null)
    startTransition(async () => {
      let message: string
      try {
        const res = await actions.closeAction(call.id)
        if (res.success) {
          onClosed()
          return
        }
        message = res.error
      } catch {
        message = NETWORK_ERROR
      }
      startTransition(() => setError(message))
    })
  }

  const canShare = plate?.ok ? plate.canShare : true
  return (
    <>
      <DialogBody>
        <div
          aria-live="polite"
          className="mx-auto flex aspect-[9/16] h-[min(26dvh,20rem)] items-center justify-center overflow-hidden rounded-xl border border-border bg-muted"
        >
          {plate?.ok ? (
            // Blob local: next/image no aplica.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={plate.url}
              alt={`Imagen para tu estado: se busca ${needLabel(call)}`}
              className="h-full w-full object-contain"
            />
          ) : plate ? (
            <div className="space-y-3 p-3 text-center">
              <p className="text-sm text-foreground">No pudimos armar la imagen.</p>
              <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                Reintentar
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 p-3 text-center text-sm text-muted-foreground">
              <TgBallSpinner size="sm" aria-hidden="true" />
              Armando la imagen...
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Button className="w-full" disabled={!plate?.ok} onClick={() => void share()}>
            {canShare ? <ShareNetworkIcon aria-hidden /> : <DownloadSimpleIcon aria-hidden />}
            {canShare ? 'Compartir imagen' : 'Descargar imagen'}
          </Button>
          <p role="status" className="text-center text-sm text-muted-foreground">
            {copyNote === 'copied'
              ? 'Link copiado. Pegalo en el texto de tu estado.'
              : copyNote === 'failed'
                ? 'No pudimos copiar el link. Copialo desde acá abajo.'
                : 'También se copia el link, para pegarlo en el texto de tu estado.'}
          </p>
        </div>

        {call.requesterWhatsappUrl && (
          <a
            href={call.requesterWhatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track('requester')}
            className={buttonVariants({ variant: 'whatsapp', className: 'w-full' })}
          >
            <WhatsappLogoIcon aria-hidden />
            {requesterName ? `Avisarle a ${requesterName}` : 'Avisarle a quien lo pidió'}
          </a>
        )}

        <CopyField
          value={call.url}
          display={call.url.replace(/^https?:\/\//, '')}
          label="Copiar"
          onCopied={() => track('link')}
        />
      </DialogBody>
      <DialogFooter>
        {error && <Notice tone="error">{error}</Notice>}
        <Button
          variant="outline"
          className="w-full"
          onClick={close}
          disabled={pending}
          isLoading={pending}
        >
          {pending ? 'Cerrando...' : 'Ya conseguí'}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          El aviso se cierra y nadie más se anota.
        </p>
      </DialogFooter>
    </>
  )
}
