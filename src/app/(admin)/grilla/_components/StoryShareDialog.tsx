'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, Download, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { TgBallSpinner } from '@/components/ui/tg-ball-spinner'
import { computeArtNow } from '@/hooks/use-art-now'
import { useClientValue } from '@/hooks/use-client-value'
import { addDays } from '@/lib/booking/grid-cells'
import { MAX_HOURS } from '@/lib/story-image/model'
import { HEIGHT as PLATE_HEIGHT, StoryPlate, WIDTH as PLATE_WIDTH } from '@/lib/story-image/plate'
import type { AvailabilityResponse, PublicTenant } from '@/modules/tenants/public.service'
import {
  type StoryResult,
  STORY_FAILURE_MESSAGES,
  buildStoryModel,
  freeHoursOf,
} from '@/modules/tenants/story-summary'
import { buildPublicLinkUrl, cn } from '@/lib/utils'
import { rejectionMessage } from '@/shared/lib/rejection-message'
import type { ActionResult } from '@/shared/types/action-result'

export type StoryExportMethod = 'share' | 'download' | 'link'

/** Firma de `trackStoryExportAction`: llega por prop, no por import de valor. */
export type TrackStoryExport = (input: {
  method: StoryExportMethod
  daysAhead: number
}) => Promise<ActionResult>

/**
 * Disponibilidad ya resuelta en el cliente (la demo en memoria). Con esto el diálogo no pide nada:
 * arma el modelo acá, dibuja la placa en el DOM y no ofrece compartir, descargar ni copiar.
 */
export type StorySource = {
  tenant: Pick<PublicTenant, 'name' | 'slug' | 'allowOnlineBooking'>
  day(date: string): AvailabilityResponse
}

type Props = {
  slug: string
  /** `booking_advance_days` del complejo: hasta ahí llega la placa. */
  bookingAdvanceDays: number
  /** Medición de cada exportación. Opcional: sin ella no se mide nada. */
  trackAction?: TrackStoryExport
  onClose: () => void
  source?: StorySource
}

type Loaded =
  | { key: string; ok: true; url: string; file: File; canShare: boolean }
  | { key: string; ok: false; message: string; retryable: boolean }

// Una historia se arma para hoy o para los próximos días: con ventanas de reserva
// largas (hasta 31 días) la fila de chips se volvería una regla.
const MAX_DAYS_AHEAD = 6

// Al tocar horas la placa se vuelve a pedir; sin esperar, cada toque gastaría uno
// de los renders por minuto que la ruta deja pedir (política `publicStory`).
const HOURS_DEBOUNCE_MS = 400

const TIME_ZONE = 'America/Argentina/Buenos_Aires'

/** El origen de la página; en el servidor no existe. */
const readOrigin = (): string | null =>
  typeof window === 'undefined' ? null : window.location.origin

function dayChipLabel(daysAhead: number, date: string): string {
  if (daysAhead === 0) return 'Hoy'
  if (daysAhead === 1) return 'Mañana'
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('es-AR', {
    weekday: 'short',
    day: 'numeric',
    timeZone: TIME_ZONE,
  })
}

// Compartir el archivo solo es lo natural en el celular (menú del sistema →
// Instagram / WhatsApp). En escritorio el share sheet estorba: ahí se descarga.
// Se evalúa cuando llega la imagen (dentro del efecto), nunca durante el render.
function canShareFile(file: File): boolean {
  return (
    typeof navigator.canShare === 'function' &&
    typeof navigator.share === 'function' &&
    (window.matchMedia?.('(pointer: coarse)').matches ?? false) &&
    navigator.canShare({ files: [file] })
  )
}

/** La placa (1080×1920) achicada al alto de su caja, para mostrarla en el DOM sin rasterizar. */
function ScaledPlate({ model }: { model: Parameters<typeof StoryPlate>[0]['model'] }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const fit = () => setScale(box.clientHeight / PLATE_HEIGHT)
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={boxRef} className="relative h-full w-full overflow-hidden">
      <div
        style={{
          width: PLATE_WIDTH,
          height: PLATE_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <StoryPlate model={model} logoUri="/brand-assets/logo_principal.png" tenantLogoUri={null} />
      </div>
    </div>
  )
}

type LoadedImage = Extract<Loaded, { ok: true }>
type LoadFailure = Extract<Loaded, { ok: false }>

const CHIP = 'border-primary bg-primary text-primary-foreground'
const CHIP_OFF = 'border-border bg-card text-foreground hover:bg-accent'

/** Las horas libres del día para elegir cuáles van en la placa (hasta `MAX_HOURS`). */
function HourChips({
  times,
  checked,
  hint,
  onToggle,
}: {
  times: string[]
  checked: string[]
  hint: string | null
  onToggle: (time: string) => void
}) {
  if (times.length <= 1) return null
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-foreground">
        Horarios en la imagen (hasta {MAX_HOURS})
      </p>
      <div className="grid grid-cols-4 gap-2">
        {times.map((time) => {
          const active = checked.includes(time)
          return (
            <button
              key={time}
              type="button"
              aria-pressed={active}
              onClick={() => onToggle(time)}
              className={cn(
                'h-10 rounded-lg border text-sm font-semibold tabular-nums transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                active ? CHIP : CHIP_OFF,
              )}
            >
              {time}
            </button>
          )
        })}
      </div>
      {hint && (
        <p role="status" className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}

/**
 * La vista previa: la placa armada en memoria (`local`, modo `source`), la imagen que devolvió la
 * ruta, el motivo por el que no salió o el "armando".
 */
function StoryPreview({
  local,
  image,
  failure,
  alt,
  onRetry,
}: {
  local: StoryResult | null
  image: LoadedImage | null
  failure: LoadFailure | null
  alt: string
  onRetry: () => void
}) {
  let content: ReactNode
  if (local) {
    content = local.ok ? (
      <ScaledPlate model={local.model} />
    ) : (
      <p className="p-4 text-center text-sm text-foreground">
        {STORY_FAILURE_MESSAGES[local.reason]}
      </p>
    )
  } else if (image) {
    // Blob local: next/image no aplica.
    // eslint-disable-next-line @next/next/no-img-element
    content = <img src={image.url} alt={alt} className="h-full w-full object-contain" />
  } else if (failure) {
    content = (
      <div className="space-y-3 p-4 text-center">
        <p className="text-sm text-foreground">{failure.message}</p>
        {failure.retryable && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Reintentar
          </Button>
        )}
      </div>
    )
  } else {
    content = (
      <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
        <TgBallSpinner size="sm" aria-hidden="true" />
        Armando la imagen...
      </div>
    )
  }
  return (
    <div
      aria-live="polite"
      className="mx-auto flex aspect-[9/16] h-[min(46dvh,26rem)] items-center justify-center overflow-hidden rounded-xl border border-border bg-muted"
    >
      {content}
    </div>
  )
}

/** Compartir (en el celu) o descargar la imagen, y copiar el link del complejo. */
function StoryExportActions({
  canShare,
  hasImage,
  copied,
  shareError,
  onShare,
  onDownload,
  onCopyLink,
}: {
  canShare: boolean
  hasImage: boolean
  copied: boolean
  shareError: string | null
  onShare: () => void
  onDownload: () => void
  onCopyLink: () => void
}) {
  return (
    <div className="space-y-2">
      {canShare ? (
        <Button className="w-full" onClick={onShare}>
          <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
          Compartir imagen
        </Button>
      ) : (
        <Button className="w-full" onClick={onDownload} disabled={!hasImage}>
          <Download className="mr-2 h-4 w-4" aria-hidden="true" />
          Descargar imagen
        </Button>
      )}
      <div className={cn('grid gap-2', canShare ? 'grid-cols-2' : 'grid-cols-1')}>
        {canShare && (
          <Button variant="outline" onClick={onDownload}>
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            Descargar
          </Button>
        )}
        <Button variant="outline" onClick={onCopyLink}>
          {copied ? (
            <Check className="mr-2 h-4 w-4" aria-hidden="true" />
          ) : (
            <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
          )}
          {copied ? 'Link copiado' : 'Copiar link'}
        </Button>
      </div>
      {shareError && (
        <p role="alert" className="text-sm text-destructive">
          {shareError}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        El link de la imagen no se puede tocar. En Instagram, copialo y pegalo en el sticker
        &quot;Link&quot; de tu historia; en WhatsApp, pegalo en el mensaje.
      </p>
    </div>
  )
}

/**
 * La placa de turnos libres para subir a una historia de Instagram o a un estado
 * de WhatsApp. La imagen la dibuja `/api/public/story`; acá se elige el día, se
 * ve la vista previa y se comparte o descarga.
 *
 * El enlace que la placa dibuja no se puede tocar: por eso el diálogo ofrece
 * copiarlo aparte, para pegarlo en el sticker "Link" de la historia o en el
 * mensaje.
 */
export function StoryShareDialog({
  slug,
  bookingAdvanceDays,
  trackAction,
  onClose,
  source,
}: Props) {
  // Se fija al abrir: la Grilla arma este diálogo recién al tocar el botón.
  const [today] = useState(() => computeArtNow().date)
  const origin = useClientValue(readOrigin, null)
  const [daysAhead, setDaysAhead] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [copied, setCopied] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)
  // Las horas libres del día elegido, para ofrecerlas. `null` en `selected` = las
  // primeras libres, que es lo que la placa muestra sola: no se manda `hours`.
  const [available, setAvailable] = useState<{ date: string; times: string[] } | null>(null)
  const [selected, setSelected] = useState<string[] | null>(null)
  const [hoursHint, setHoursHint] = useState<string | null>(null)

  const dayCount = Math.min(bookingAdvanceDays, MAX_DAYS_AHEAD) + 1
  const days = Array.from({ length: dayCount }, (_, i) => {
    const date = addDays(today, i)
    return { value: String(i), label: dayChipLabel(i, date) }
  })
  const date = addDays(today, daysAhead)
  const hoursParam = selected ? selected.join(',') : ''
  const key = `${date}:${attempt}:${hoursParam}`

  // Si esto falla no pasa nada: la placa sale igual, solo que sin elegir horas.
  useEffect(() => {
    if (source) return
    const controller = new AbortController()
    fetch(`/api/public/availability?slug=${encodeURIComponent(slug)}&date=${date}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('availability')
        const times = freeHoursOf(await res.json()).map((hour) => hour.time)
        if (!controller.signal.aborted) setAvailable({ date, times })
      })
      .catch(() => {
        if (!controller.signal.aborted) setAvailable({ date, times: [] })
      })
    return () => controller.abort()
  }, [slug, date, source])

  useEffect(() => {
    if (source) return
    const controller = new AbortController()
    let objectUrl: string | null = null

    const hoursQuery = hoursParam ? `&hours=${encodeURIComponent(hoursParam)}` : ''
    function load() {
      void fetch(`/api/public/story?slug=${encodeURIComponent(slug)}&date=${date}${hoursQuery}`, {
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) {
            const message =
              res.status === 429
                ? 'Pediste muchas imágenes seguidas. Probá de nuevo en un minuto.'
                : await rejectionMessage(res, 'No se pudo generar la imagen. Probá de nuevo.')
            if (controller.signal.aborted) return
            // Un 4xx (sin turnos libres, día cerrado…) no se arregla reintentando: se cambia de día.
            setLoaded({
              key,
              ok: false,
              message,
              retryable: res.status >= 500 || res.status === 429,
            })
            return
          }
          const blob = await res.blob()
          // Si el dueño ya cambió de día, esta respuesta es de otra placa: crear la
          // URL ahora dejaría un blob que el cleanup (que ya corrió) no revoca.
          if (controller.signal.aborted) return
          objectUrl = URL.createObjectURL(blob)
          const file = new File([blob], `turnos-${slug}-${date}.png`, { type: 'image/png' })
          setLoaded({ key, ok: true, url: objectUrl, file, canShare: canShareFile(file) })
        })
        .catch(() => {
          if (controller.signal.aborted) return
          setLoaded({
            key,
            ok: false,
            message: 'No hay conexión. Revisá tu internet y probá de nuevo.',
            retryable: true,
          })
        })
    }

    // Sin elección, la placa se pide al toque; tocando horas, se espera a que pare.
    let timer: ReturnType<typeof setTimeout> | undefined
    if (hoursParam) timer = setTimeout(load, HOURS_DEBOUNCE_MS)
    else load()

    return () => {
      if (timer) clearTimeout(timer)
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [slug, date, hoursParam, key, source])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  // El resultado de otro día (o de un intento anterior) no se muestra: mientras
  // no llegue el de `key`, el diálogo está cargando.
  const current = loaded?.key === key ? loaded : null
  const image = current?.ok ? current : null
  const failure = current && !current.ok ? current : null

  const canShare = image?.canShare ?? false

  const sourceDay = source ? source.day(date) : null
  const times = sourceDay
    ? freeHoursOf(sourceDay).map((hour) => hour.time)
    : available?.date === date
      ? available.times
      : []
  const checked = selected ?? times.slice(0, MAX_HOURS)

  // Con `source` la placa sale acá mismo, sin red: el mismo modelo que arma la ruta de la imagen.
  const local =
    source && sourceDay
      ? buildStoryModel({
          tenant: source.tenant,
          availability: sourceDay,
          todayStr: today,
          portalUrl: buildPublicLinkUrl(process.env.NEXT_PUBLIC_APP_URL, origin, slug) ?? '',
          only: selected ?? undefined,
        })
      : null

  function toggleHour(time: string) {
    setShareError(null)
    if (checked.includes(time)) {
      if (checked.length === 1) return
      setHoursHint(null)
      setSelected(checked.filter((t) => t !== time))
      return
    }
    if (checked.length >= MAX_HOURS) {
      setHoursHint(`Máximo ${MAX_HOURS} horarios por imagen. Sacá uno para sumar otro.`)
      return
    }
    setHoursHint(null)
    setSelected(times.filter((t) => t === time || checked.includes(t)))
  }

  // Best-effort: la imagen ya salió, si la medición falla el dueño no se entera.
  function track(method: StoryExportMethod) {
    if (!trackAction) return
    void trackAction({ method, daysAhead }).catch(() => {})
  }

  // `navigator.share` tiene que arrancar dentro del gesto del toque: por eso el
  // archivo se descarga por adelantado y acá no hay ningún `await` antes.
  async function share() {
    if (!image) return
    setShareError(null)
    try {
      await navigator.share({ files: [image.file] })
      track('share')
    } catch (err) {
      // Cerrar el menú de compartir sin elegir nada no es un error.
      if (err instanceof DOMException && err.name === 'AbortError') return
      setShareError(
        'No se pudo abrir el menú de compartir. Descargá la imagen y subila desde tu galería.',
      )
    }
  }

  function download() {
    if (!image) return
    const a = document.createElement('a')
    a.href = image.url
    a.download = image.file.name
    a.click()
    track('download')
  }

  async function copyLink() {
    const link = buildPublicLinkUrl(process.env.NEXT_PUBLIC_APP_URL, window.location.origin, slug)
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      // Safari privado, contexto sin HTTPS: el prompt deja copiarlo a mano.
      window.prompt('Copiá el link:', link)
    }
    track('link')
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader className="pr-8">
          <DialogTitle>Turnos libres para tu historia</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Una imagen lista para Instagram o el estado de WhatsApp, con los turnos que quedan
            libres.
          </p>
        </DialogHeader>

        {days.length > 1 && (
          <SegmentedControl
            aria-label="Día de la imagen"
            className="flex gap-2 overflow-x-auto py-1 scrollbar-none [&::-webkit-scrollbar]:hidden"
            value={String(daysAhead)}
            onValueChange={(v) => {
              setDaysAhead(Number(v))
              setSelected(null)
              setHoursHint(null)
              setShareError(null)
            }}
            options={days}
            itemClassName={(active) =>
              cn(
                'h-10 shrink-0 rounded-full border px-4 text-sm font-semibold capitalize transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:bg-accent',
              )
            }
          />
        )}

        <HourChips times={times} checked={checked} hint={hoursHint} onToggle={toggleHour} />

        <StoryPreview
          local={local}
          image={image}
          failure={failure}
          alt={`Imagen de turnos libres: ${dayChipLabel(daysAhead, date).toLowerCase()}`}
          onRetry={() => setAttempt((n) => n + 1)}
        />

        {!source && (
          <StoryExportActions
            canShare={canShare}
            hasImage={!!image}
            copied={copied}
            shareError={shareError}
            onShare={share}
            onDownload={download}
            onCopyLink={copyLink}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
