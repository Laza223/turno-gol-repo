'use client'

import { useEffect, useState } from 'react'
import {
  canShareFile,
  SHARE_SHEET_FAILED_MESSAGE,
} from '@/app/(admin)/grilla/_components/story-share'

export type ShareImageSource = { path: string; fileName: string }

export type ShareImage =
  | { ok: true; url: string; file: File; canShare: boolean; headers: Headers }
  | { ok: false; message: string }

const LOAD_FAILED = 'No se pudo armar la imagen. Probá de nuevo en un rato.'

/**
 * Las imágenes 9:16 para compartir. Se piden TODAS al abrir la hoja: así el toque en "Compartir"
 * llama a `navigator.share` sin ningún `await` antes (Safari lo exige dentro del gesto), y lo que se
 * ve es el mismo archivo que se comparte.
 */
export function useShareImages(sources: ShareImageSource[]) {
  const [images, setImages] = useState<Record<string, ShareImage>>({})
  const [shareError, setShareError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const key = sources.map((s) => `${s.path}|${s.fileName}`).join('\n')

  useEffect(() => {
    const controller = new AbortController()
    const urls: string[] = []
    for (const line of key.split('\n')) {
      const [path = '', fileName = ''] = line.split('|')
      void fetch(path, { signal: controller.signal, cache: 'no-store' })
        .then(async (res) => {
          if (!res.ok) throw new Error(String(res.status))
          const blob = await res.blob()
          if (controller.signal.aborted) return
          const url = URL.createObjectURL(blob)
          urls.push(url)
          const file = new File([blob], fileName, { type: 'image/png' })
          setImages((prev) => ({
            ...prev,
            [path]: { ok: true, url, file, canShare: canShareFile(file), headers: res.headers },
          }))
        })
        .catch(() => {
          if (controller.signal.aborted) return
          setImages((prev) => ({ ...prev, [path]: { ok: false, message: LOAD_FAILED } }))
        })
    }
    return () => {
      controller.abort()
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [key, attempt])

  async function share(image: ShareImage | undefined) {
    if (!image?.ok) return
    setShareError(null)
    try {
      await navigator.share({ files: [image.file] })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setShareError(SHARE_SHEET_FAILED_MESSAGE)
    }
  }

  /** Vuelve a pedir las imágenes. */
  function retry() {
    setImages({})
    setShareError(null)
    setAttempt((n) => n + 1)
  }

  return { images, share, shareError, retry }
}
