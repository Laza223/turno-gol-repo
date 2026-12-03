'use client'

import { useEffect, useRef, useState, type MouseEvent } from 'react'
import dynamic from 'next/dynamic'
import { Download, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { computeArtNow } from '@/hooks/use-art-now'
import { MAX_HOURS, type StoryHour } from '@/lib/story-image/model'
import { cn } from '@/lib/utils'
import { freeHoursOf } from '@/modules/tenants/story-summary'
import type { TrackStoryExport } from '@/app/(admin)/grilla/_components/StoryShareDialog'
import {
  availabilityPath,
  canShareFile,
  downloadImage,
  SHARE_SHEET_FAILED_MESSAGE,
  storyFile,
  storyImagePath,
} from '@/app/(admin)/grilla/_components/story-share'

// No suma peso a Hoy hasta el toque: el diálogo trae su propio render de la placa.
const StoryShareDialog = dynamic(
  () => import('@/app/(admin)/grilla/_components/StoryShareDialog').then((m) => m.StoryShareDialog),
  { ssr: false },
)

/** `null` = todavía no llegó; `'unknown'` = no se pudo leer (se ofrece el diálogo igual). */
type FreeToday = { date: string; hours: StoryHour[] } | 'unknown' | null

type Plate =
  { key: string; ok: true; url: string; file: File; canShare: boolean } | { key: string; ok: false }

type ReadyPlate = Extract<Plate, { ok: true }>

// El botón verde va plano acá: sin la sombra de color ni el salto al pasar el
// mouse del `Button` por defecto (muestra del refinamiento del 2026-12-01).
const FLAT = 'shadow-none hover:translate-y-0 hover:shadow-none'

function freeTurnsTitle(total: number): string {
  return total === 1 ? 'Queda 1 turno libre hoy' : `Quedan ${total} turnos libres hoy`
}

/**
 * Los turnos libres de hoy, releídos con cada `refreshKey`. Un refresco que
 * falla no borra lo que ya se sabía.
 */
function useFreeToday(slug: string, refreshKey: number): FreeToday {
  const [free, setFree] = useState<FreeToday>(null)
  useEffect(() => {
    let ignore = false
    const controller = new AbortController()
    const date = computeArtNow().date
    fetch(availabilityPath(slug, date), { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('availability')
        const hours = freeHoursOf(await res.json())
        if (!ignore) setFree({ date, hours })
      })
      .catch(() => {
        if (!ignore) setFree((prev) => prev ?? 'unknown')
      })
    return () => {
      ignore = true
      controller.abort()
    }
  }, [slug, refreshKey])
  return free
}

/** La placa de la historia para `plateKey` (día + horas que dibuja), ya descargada. */
function useStoryPlate(slug: string, plateKey: string | null): Plate | null {
  const [plate, setPlate] = useState<Plate | null>(null)
  useEffect(() => {
    if (!plateKey) return
    let ignore = false
    const date = plateKey.slice(0, 10)
    const controller = new AbortController()
    let objectUrl: string | null = null
    fetch(storyImagePath(slug, date), { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('story')
        const blob = await res.blob()
        if (ignore) return
        objectUrl = URL.createObjectURL(blob)
        const file = storyFile(blob, slug, date)
        setPlate({ key: plateKey, ok: true, url: objectUrl, file, canShare: canShareFile(file) })
      })
      .catch(() => {
        if (!ignore) setPlate({ key: plateKey, ok: false })
      })
    return () => {
      ignore = true
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [slug, plateKey])
  return plate
}

/**
 * Los turnos que quedan libres hoy, con la imagen para la historia ya armada.
 * Reemplaza al botón flotante "Compartir horarios" (2026-12-01): flotaba sobre
 * los montos del tablero y no decía qué compartía ni para qué. Acá el motivo va
 * primero (cuántos turnos quedan y a qué hora) y la imagen se comparte de un
 * toque, sin pasar por el diálogo. El diálogo queda para elegir otro día u
 * otros horarios.
 *
 * La cuenta sale de `/api/public/availability`, igual que el diálogo y que la
 * placa: lo que dice el título es exactamente lo que la imagen puede dibujar.
 * Sin turnos libres no hay tarjeta.
 */
export function FreeTurnsShareCard({
  slug,
  bookingAdvanceDays,
  trackAction,
  refreshKey,
}: {
  slug: string
  bookingAdvanceDays: number
  trackAction: TrackStoryExport
  /** Cambia con cada refresco de Hoy (una vez por minuto): vuelve a contar los libres. */
  refreshKey: number
}) {
  const turns = useFreeTurns(slug, refreshKey)
  const { image } = turns
  const sharing = useShareImage(image, trackAction)
  const dialog = useDialogOpener(sharing.clearError)

  if (turns.free === null) return null
  if (turns.known && turns.known.hours.length === 0) return null

  const hasThumb = turns.known !== null && !turns.imageFailed

  return (
    <>
      <section aria-labelledby="turnos-libres-titulo" className="card-premium overflow-hidden">
        <div
          className={cn(
            'grid items-start gap-x-4 gap-y-3 p-4 sm:items-center sm:gap-x-5 sm:px-5',
            hasThumb
              ? 'grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto]'
              : 'grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto]',
          )}
        >
          {hasThumb && <PlateThumb image={image} onOpenDialog={dialog.openDialog} />}

          <FreeTurnsText
            known={turns.known !== null}
            total={turns.total}
            shown={turns.shown}
            hiddenHours={turns.hiddenHours}
          />

          <div
            className={cn(
              'flex flex-col gap-2 sm:col-span-1 sm:flex-row sm:justify-end',
              hasThumb && 'col-span-2',
            )}
          >
            <FreeTurnsActions
              image={image}
              loading={hasThumb}
              onShare={sharing.share}
              onDownload={sharing.download}
              onOpenDialog={dialog.openDialog}
            />
          </div>

          {sharing.shareError && (
            <p role="alert" className="col-span-full text-sm text-destructive">
              {sharing.shareError}
            </p>
          )}
        </div>
      </section>

      {dialog.open && (
        <StoryShareDialog
          slug={slug}
          bookingAdvanceDays={bookingAdvanceDays}
          trackAction={trackAction}
          onClose={dialog.closeDialog}
        />
      )}
    </>
  )
}

/** Los libres de hoy y la placa que los dibuja, con lo que la tarjeta necesita ya calculado. */
function useFreeTurns(slug: string, refreshKey: number) {
  const free = useFreeToday(slug, refreshKey)
  const known = free !== null && free !== 'unknown' ? free : null
  const shown = known ? known.hours.slice(0, MAX_HOURS) : []
  // La imagen se vuelve a pedir solo si cambia lo que dibuja: el día o sus primeras horas.
  const plateKey =
    known && shown.length > 0
      ? `${known.date}|${shown.map((h) => `${h.time}x${h.freeCourts}`).join(',')}`
      : null
  const plate = useStoryPlate(slug, plateKey)
  // La imagen de otro juego de horas no se muestra: mientras no llegue la de `plateKey`, carga.
  const current = plate?.key === plateKey ? plate : null
  return {
    free,
    known,
    shown,
    image: current?.ok === true ? current : null,
    imageFailed: current?.ok === false,
    total: known ? known.hours.reduce((sum, h) => sum + h.freeCourts, 0) : 0,
    hiddenHours: known ? known.hours.length - shown.length : 0,
  }
}

/** Compartir o descargar la placa, con el error del menú de compartir. */
function useShareImage(image: ReadyPlate | null, trackAction: TrackStoryExport) {
  const [shareError, setShareError] = useState<string | null>(null)

  // Best-effort: la imagen ya salió, si la medición falla el dueño no se entera.
  function track(method: 'share' | 'download') {
    void trackAction({ method, daysAhead: 0 }).catch(() => {})
  }

  // `navigator.share` tiene que arrancar dentro del gesto del toque: por eso el
  // archivo ya está descargado y acá no hay ningún `await` antes.
  async function share() {
    if (!image) return
    setShareError(null)
    try {
      await navigator.share({ files: [image.file] })
      track('share')
    } catch (err) {
      // Cerrar el menú de compartir sin elegir nada no es un error.
      if (err instanceof DOMException && err.name === 'AbortError') return
      setShareError(SHARE_SHEET_FAILED_MESSAGE)
    }
  }

  function download() {
    if (!image) return
    downloadImage(image.url, image.file.name)
    track('download')
  }

  return { shareError, clearError: () => setShareError(null), share, download }
}

/**
 * Abre y cierra el diálogo devolviéndole el foco a quien lo abrió: el diálogo se
 * monta ya abierto y sin disparador propio, así que Radix no sabe a quién volver.
 */
function useDialogOpener(onOpen: () => void) {
  const [open, setOpen] = useState(false)
  const openerRef = useRef<HTMLElement | null>(null)

  const openDialog = (event: MouseEvent<HTMLElement>) => {
    openerRef.current = event.currentTarget
    onOpen()
    setOpen(true)
  }

  const closeDialog = () => {
    setOpen(false)
    // Después del desmontaje de Radix, que si no deja el foco en el body.
    setTimeout(() => openerRef.current?.focus(), 0)
  }

  return { open, openDialog, closeDialog }
}

function PlateThumb({
  image,
  onOpenDialog,
}: {
  image: ReadyPlate | null
  onOpenDialog: (event: MouseEvent<HTMLElement>) => void
}) {
  return (
    <button
      type="button"
      onClick={onOpenDialog}
      aria-haspopup="dialog"
      aria-label="Ver la imagen en grande"
      className="block aspect-[9/16] w-[4.5rem] -rotate-3 overflow-hidden rounded-lg border border-border bg-muted shadow-md transition-[rotate,box-shadow] duration-200 hover:rotate-0 hover:shadow-lg focus-visible:rotate-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none sm:w-14"
    >
      {image ? (
        // Blob local: next/image no aplica.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image.url} alt="" className="h-full w-full object-cover" />
      ) : (
        <Skeleton className="h-full w-full rounded-none" />
      )}
    </button>
  )
}

function FreeTurnsText({
  known,
  total,
  shown,
  hiddenHours,
}: {
  /** Se pudo leer cuántos turnos quedan. */
  known: boolean
  total: number
  shown: StoryHour[]
  hiddenHours: number
}) {
  return (
    <div className="min-w-0">
      <h2
        id="turnos-libres-titulo"
        className="text-base font-semibold text-balance text-foreground"
      >
        {known ? freeTurnsTitle(total) : 'Turnos libres para tu historia'}
      </h2>
      {shown.length > 0 && (
        <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
          {shown.map((hour) => (
            <li key={hour.time} className="font-semibold tabular-nums text-foreground">
              {hour.time}
            </li>
          ))}
          {hiddenHours > 0 && (
            <li className="whitespace-nowrap text-muted-foreground">y {hiddenHours} más</li>
          )}
        </ul>
      )}
      <p className="mt-1.5 text-sm text-pretty text-muted-foreground">
        {known
          ? 'Subilos a tu historia de Instagram o a tu estado de WhatsApp.'
          : 'Armá una imagen con los turnos que quedan libres y subila a Instagram o a tu estado de WhatsApp.'}
      </p>
    </div>
  )
}

function FreeTurnsActions({
  image,
  loading,
  onShare,
  onDownload,
  onOpenDialog,
}: {
  image: ReadyPlate | null
  /** Hay miniatura pero la imagen todavía no llegó. */
  loading: boolean
  onShare: () => void
  onDownload: () => void
  onOpenDialog: (event: MouseEvent<HTMLElement>) => void
}) {
  if (!image) {
    return loading ? (
      <Button className={FLAT} isLoading disabled>
        Armando la imagen
      </Button>
    ) : (
      <Button className={FLAT} onClick={onOpenDialog} aria-haspopup="dialog">
        Armar imagen
      </Button>
    )
  }
  return (
    <>
      <Button className={FLAT} onClick={image.canShare ? onShare : onDownload}>
        {image.canShare ? (
          <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
        ) : (
          <Download className="mr-2 h-4 w-4" aria-hidden="true" />
        )}
        {image.canShare ? 'Compartir imagen' : 'Descargar imagen'}
      </Button>
      <Button variant="outline" onClick={onOpenDialog} aria-haspopup="dialog">
        Elegir día y horarios
      </Button>
    </>
  )
}
