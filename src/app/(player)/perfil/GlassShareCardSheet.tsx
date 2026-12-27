'use client'

import { useState } from 'react'
import { DownloadSimpleIcon, ShareNetworkIcon } from '@phosphor-icons/react/ssr'
import { downloadImage } from '@/app/(admin)/grilla/_components/story-share'
import { Button } from '@/components/ui/button'
import { GlassSheetContent } from '@/components/ui/glass-sheet'
import { Sheet } from '@/components/ui/sheet'
import { useShareImages } from '@/app/(player)/rival/stadium/use-share-images'

const SOLO = { path: '/api/player/rival/carta/solo', fileName: 'mi-carta-rival.png' }
const WITH_PHOTO = { path: '/api/player/rival/carta/foto', fileName: 'mi-carta-rival-foto.png' }

/**
 * Sheet en vidrio Nocturna para ver y compartir Tu Carta (IA-RIVAL §3.4).
 * Reutiliza los endpoints PNG existentes (`/api/player/rival/carta/*`) sin Dark Stadium.
 */
export function GlassShareCardSheet({
  open,
  onOpenChange,
  hasPhoto,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  hasPhoto: boolean
}) {
  const [withPhoto, setWithPhoto] = useState(hasPhoto)
  const { images, share, shareError, retry } = useShareImages(
    open ? (hasPhoto ? [WITH_PHOTO, SOLO] : [SOLO]) : [],
  )
  const target = withPhoto && hasPhoto ? WITH_PHOTO : SOLO
  const image = images[target.path]
  const photoMissing = withPhoto && image?.ok && image.headers.get('X-Rival-Photo') === 'missing'

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <GlassSheetContent title="Tu Carta RIVAL">
        <div className="grid gap-4 text-portal-ink">
          <div className="pf-preview">
            {image?.ok ? (
              // eslint-disable-next-line @next/next/no-img-element -- blob local generado por el endpoint de carta
              <img
                src={image.url}
                alt={
                  withPhoto && !photoMissing
                    ? 'Imagen de tu Carta con tu foto'
                    : 'Imagen de tu Carta con tu inicial'
                }
              />
            ) : (
              <p className="px-4 text-center text-sm text-portal-soft" role="status">
                {image ? image.message : 'Armando tu Carta…'}
              </p>
            )}
          </div>

          {hasPhoto ? (
            <label className="pa-checkrow">
              <input
                type="checkbox"
                checked={withPhoto}
                onChange={(e) => setWithPhoto(e.target.checked)}
              />
              <span>Incluir mi foto en la imagen</span>
            </label>
          ) : null}

          {photoMissing ? (
            <p className="rv-small">
              No pudimos cargar tu foto en esta imagen, así que sale tu inicial.
            </p>
          ) : null}

          {shareError ? (
            <p role="alert" className="rv-err">
              {shareError}
            </p>
          ) : null}

          {image?.ok ? (
            <div className="grid gap-2.5">
              {image.canShare ? (
                <Button
                  type="button"
                  variant="pill"
                  size="pill"
                  className="w-full"
                  onClick={() => void share(image)}
                >
                  <ShareNetworkIcon className="size-5" aria-hidden />
                  Compartir mi Carta
                </Button>
              ) : null}
              <Button
                type="button"
                variant={image.canShare ? 'pill-glass' : 'pill'}
                size="pill"
                className={image.canShare ? 'w-full backdrop-filter-none' : 'w-full'}
                onClick={() => downloadImage(image.url, target.fileName)}
              >
                <DownloadSimpleIcon className="size-5" aria-hidden />
                Descargar imagen
              </Button>
            </div>
          ) : image && !image.ok ? (
            <Button
              type="button"
              variant="pill-glass"
              size="pill"
              className="w-full backdrop-filter-none"
              onClick={() => retry()}
            >
              Reintentar
            </Button>
          ) : null}
        </div>
      </GlassSheetContent>
    </Sheet>
  )
}
