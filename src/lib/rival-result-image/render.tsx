import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ImageResponse } from 'next/og'
import { CARD_HEIGHT, CARD_WIDTH, type ResultCardModel } from './model'
import { ResultCardPlate } from './plate'

type LoadedFont = { name: string; data: Buffer; weight: 600 | 800; style: 'normal' }

let fontsPromise: Promise<LoadedFont[]> | null = null

// Literales a propósito: el tracing de Next sólo incluye en el deploy lo que ve como
// `path.join(process.cwd(), 'literal')`. Las fuentes van embebidas (nada de next/font ni de red):
// así Safari/iOS recibe un PNG ya dibujado, sin CORS ni fuentes que cargar.
function loadFonts(): Promise<LoadedFont[]> {
  fontsPromise ??= Promise.all([
    readFile(
      path.join(process.cwd(), 'src/lib/story-image/fonts/barlow-condensed-latin-800-normal.woff'),
    ),
    readFile(path.join(process.cwd(), 'src/lib/story-image/fonts/inter-latin-600-normal.woff')),
  ])
    .then(([barlow, inter]): LoadedFont[] => [
      { name: 'Barlow Condensed', data: barlow, weight: 800, style: 'normal' },
      { name: 'Inter', data: inter, weight: 600, style: 'normal' },
    ])
    .catch((err: unknown) => {
      fontsPromise = null
      throw err
    })
  return fontsPromise
}

/**
 * Dibuja la tarjeta 9:16 y devuelve los bytes del PNG. Se espera el buffer entero (y no se
 * devuelve el stream del `ImageResponse`): si satori falla a mitad del dibujo, el error salta en
 * el try/catch de la ruta en vez de salir con un 200 cortado (mismo motivo que `renderStoryPng`).
 */
export async function renderResultCardPng(model: ResultCardModel): Promise<ArrayBuffer> {
  const fonts = await loadFonts()
  return new ImageResponse(<ResultCardPlate model={model} />, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts,
  }).arrayBuffer()
}
