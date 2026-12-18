'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import {
  canShareFile,
  downloadImage,
  SHARE_SHEET_FAILED_MESSAGE,
} from '@/app/(admin)/grilla/_components/story-share'
import { StadiumSheet } from '../../../stadium/StadiumSheet'

type Mode = 'solo' | 'destacados'

type Loaded =
  | { ok: true; url: string; file: File; canShare: boolean }
  | { ok: false; message: string }

/** Ruta del PNG de la tarjeta (con sesión: las dos rutas la exigen). */
function resultCardPath(code: string, mode: Mode): string {
  return `/api/player/rival/tarjeta/${encodeURIComponent(code)}/${mode}`
}

const LOAD_FAILED = 'No se pudo armar la imagen. Probá de nuevo en un rato.'

/**
 * Compartir el resultado (maqueta 3F): la vista previa de la tarjeta 9:16, que arranca en "Solo
 * marcador". Las dos imágenes se piden al abrir, así el toque en "Compartir" llama a
 * `navigator.share` sin ningún `await` antes (Safari lo exige dentro del gesto). Sin Web Share con
 * archivos, "Descargar imagen".
 */
export function ResultShareSheet({
  code,
  hasHighlights,
  onOpenChange,
}: {
  code: string
  /** Hay goles o Figura cargados: si no, la opción "Con destacados" no aparece. */
  hasHighlights: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [mode, setMode] = useState<Mode>('solo')
  const [images, setImages] = useState<Partial<Record<Mode, Loaded>>>({})
  const [shareError, setShareError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const urls: string[] = []
    const modes: Mode[] = hasHighlights ? ['solo', 'destacados'] : ['solo']
    for (const m of modes) {
      void fetch(resultCardPath(code, m), { signal: controller.signal, cache: 'no-store' })
        .then(async (res) => {
          if (!res.ok) throw new Error(String(res.status))
          const blob = await res.blob()
          if (controller.signal.aborted) return
          const url = URL.createObjectURL(blob)
          urls.push(url)
          const file = new File([blob], `rival-resultado-${m}.png`, { type: 'image/png' })
          setImages((prev) => ({
            ...prev,
            [m]: { ok: true, url, file, canShare: canShareFile(file) },
          }))
        })
        .catch(() => {
          if (controller.signal.aborted) return
          setImages((prev) => ({ ...prev, [m]: { ok: false, message: LOAD_FAILED } }))
        })
    }
    return () => {
      controller.abort()
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [code, hasHighlights])

  const image = images[mode]

  async function share() {
    if (!image?.ok) return
    setShareError(null)
    try {
      await navigator.share({ files: [image.file] })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setShareError(SHARE_SHEET_FAILED_MESSAGE)
    }
  }

  return (
    <StadiumSheet
      open
      onOpenChange={onOpenChange}
      title="Compartir el resultado"
      description="Una imagen para el grupo de WhatsApp o tu historia de Instagram."
    >
      {hasHighlights ? (
        <div className="rs-seg rs-seg--full" role="group" aria-label="Qué muestra la imagen">
          <button type="button" aria-pressed={mode === 'solo'} onClick={() => setMode('solo')}>
            Solo marcador
          </button>
          <button
            type="button"
            aria-pressed={mode === 'destacados'}
            onClick={() => setMode('destacados')}
          >
            Con goles y Figura
          </button>
        </div>
      ) : null}

      <div className={cn('rs-card-preview', !image?.ok && 'rs-card-preview--empty')}>
        {image?.ok ? (
          // eslint-disable-next-line @next/next/no-img-element -- blob local, no pasa por next/image
          <img
            src={image.url}
            alt={
              mode === 'solo'
                ? 'Imagen del resultado con el marcador'
                : 'Imagen del resultado con goles y Figura'
            }
          />
        ) : (
          <p className="rs-note" role="status">
            {image ? image.message : 'Armando la imagen…'}
          </p>
        )}
      </div>

      {shareError ? (
        <p role="alert" className="rs-error">
          {shareError}
        </p>
      ) : null}

      <div className="rs-stack">
        {image?.ok && image.canShare ? (
          <button type="button" className="rs-cta" onClick={share}>
            Compartir
          </button>
        ) : null}
        <button
          type="button"
          className={image?.ok && image.canShare ? 'rs-ghost' : 'rs-cta'}
          disabled={!image?.ok}
          onClick={() => image?.ok && downloadImage(image.url, image.file.name)}
        >
          Descargar imagen
        </button>
      </div>
    </StadiumSheet>
  )
}
