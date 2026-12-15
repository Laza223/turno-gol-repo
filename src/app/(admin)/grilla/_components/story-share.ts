/**
 * Lo que comparten las dos entradas a la placa de turnos libres: el diálogo
 * (`StoryShareDialog`) y la tarjeta de Hoy (`FreeTurnsShareCard`).
 */

import { DEFAULT_STORY_DESIGN, type StoryDesign } from '@/lib/story-image/designs'

export const SHARE_SHEET_FAILED_MESSAGE =
  'No se pudo abrir el menú de compartir. Descargá la imagen y subila desde tu galería.'

/** Ruta de la placa de un día. `hours` ('20:00,21:00') elige qué horarios dibuja. */
export function storyImagePath(
  slug: string,
  date: string,
  hours = '',
  design: StoryDesign = DEFAULT_STORY_DESIGN,
): string {
  const hoursQuery = hours ? `&hours=${encodeURIComponent(hours)}` : ''
  const designQuery = design === DEFAULT_STORY_DESIGN ? '' : '&design=' + design
  return `/api/public/story?slug=${encodeURIComponent(slug)}&date=${date}${hoursQuery}${designQuery}`
}

export function availabilityPath(slug: string, date: string): string {
  return `/api/public/availability?slug=${encodeURIComponent(slug)}&date=${date}`
}

export function storyFile(blob: Blob, slug: string, date: string): File {
  return new File([blob], `turnos-${slug}-${date}.png`, { type: 'image/png' })
}

// Compartir el archivo solo es lo natural en el celular (menú del sistema →
// Instagram / WhatsApp). En escritorio el share sheet estorba: ahí se descarga.
// Se evalúa cuando llega la imagen (dentro de un efecto), nunca durante el render.
export function canShareFile(file: File): boolean {
  return (
    typeof navigator.canShare === 'function' &&
    typeof navigator.share === 'function' &&
    (window.matchMedia?.('(pointer: coarse)').matches ?? false) &&
    navigator.canShare({ files: [file] })
  )
}

export function downloadImage(url: string, fileName: string): void {
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
}
