'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { downloadImage } from '@/app/(admin)/grilla/_components/story-share'
import { StadiumSheet } from '../../../stadium/StadiumSheet'
import { useShareImages } from '../../../stadium/use-share-images'

type Mode = 'solo' | 'destacados'

/** Ruta del PNG de la tarjeta (con sesión: las dos rutas la exigen). */
function resultCardPath(code: string, mode: Mode): string {
  return `/api/player/rival/tarjeta/${encodeURIComponent(code)}/${mode}`
}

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
  const modes: Mode[] = hasHighlights ? ['solo', 'destacados'] : ['solo']
  const { images, retry, share, shareError } = useShareImages(
    modes.map((m) => ({ path: resultCardPath(code, m), fileName: `rival-resultado-${m}.png` })),
  )
  const image = images[resultCardPath(code, mode)]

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
        {image && !image.ok ? (
          <button type="button" className="rs-ghost" onClick={retry}>
            Probar de nuevo
          </button>
        ) : null}
      </div>

      {shareError ? (
        <p role="alert" className="rs-error">
          {shareError}
        </p>
      ) : null}

      <div className="rs-stack">
        {image?.ok && image.canShare ? (
          <button type="button" className="rs-cta" onClick={() => void share(image)}>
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
