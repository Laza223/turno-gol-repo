import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ImageResponse } from 'next/og'
import { CARD_HEIGHT, CARD_WIDTH, type ResultCardModel } from './model'
import { ClubResultCardPlate, type ClubCardModel } from './club-plate'
import { ResultCardPlate } from './plate'
import type { PlayerCardArt, PlayerCardModel } from './player-card-model'
import { PlayerCardPlate } from './player-card-plate'

type LoadedFont = {
  name: string
  data: Buffer
  weight: 600 | 900
  style: 'normal' | 'italic'
}

let fontsPromise: Promise<LoadedFont[]> | null = null
let logoPromise: Promise<string> | null = null

// El logo (SVG con el texto en curvas) entra como imagen `data:`, igual que en `opengraph-image`.
function loadLogo(): Promise<string> {
  logoPromise ??= readFile(path.join(process.cwd(), 'public/brand-assets/rival/rival-logo.svg'))
    .then((svg) => `data:image/svg+xml;base64,${svg.toString('base64')}`)
    .catch((err: unknown) => {
      logoPromise = null
      throw err
    })
  return logoPromise
}

const artCache = new Map<string, Promise<string>>()

/** Un dibujo de Tu Carta (SVG propio de `public/`), por su ruta pública. */
function loadArt(url: string): Promise<string> {
  const cached = artCache.get(url)
  if (cached) return cached
  const loading = readFile(
    path.join(process.cwd(), 'public/brand-assets/rival/carta', path.basename(url)),
  )
    .then((svg) => `data:image/svg+xml;base64,${svg.toString('base64')}`)
    .catch((err: unknown) => {
      artCache.delete(url)
      throw err
    })
  artCache.set(url, loading)
  return loading
}

async function loadCardArt(art: PlayerCardArt): Promise<PlayerCardArt> {
  const [front, frame, face, badges] = await Promise.all([
    loadArt(art.front),
    loadArt(art.frame),
    art.face ? loadArt(art.face) : null,
    Promise.all(art.badges.map(loadArt)),
  ])
  return { front, frame, face, badges }
}

// Literales a propósito: el tracing de Next sólo incluye en el deploy lo que ve como
// `path.join(process.cwd(), 'literal')`. Las fuentes van embebidas (nada de next/font ni de red):
// así Safari/iOS recibe un PNG ya dibujado, sin CORS ni fuentes que cargar.
function loadFonts(): Promise<LoadedFont[]> {
  fontsPromise ??= Promise.all([
    readFile(path.join(process.cwd(), 'src/lib/story-image/fonts/archivo-latin-900-italic.woff')),
    readFile(path.join(process.cwd(), 'src/lib/story-image/fonts/inter-latin-600-normal.woff')),
  ])
    .then(([archivo, inter]): LoadedFont[] => [
      { name: 'Archivo', data: archivo, weight: 900, style: 'italic' },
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
  const [fonts, logoSrc] = await Promise.all([loadFonts(), loadLogo()])
  return new ImageResponse(<ResultCardPlate model={model} logoSrc={logoSrc} />, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts,
  }).arrayBuffer()
}

/** La tarjeta de un resultado oficial de club. Mismas fuentes, logo y forma de devolver los bytes. */
export async function renderClubResultCardPng(model: ClubCardModel): Promise<ArrayBuffer> {
  const [fonts, logoSrc] = await Promise.all([loadFonts(), loadLogo()])
  return new ImageResponse(<ClubResultCardPlate model={model} logoSrc={logoSrc} />, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts,
  }).arrayBuffer()
}

/** La imagen de Tu Carta: la única que puede llevar foto, la propia. */
export async function renderPlayerCardPng(model: PlayerCardModel): Promise<ArrayBuffer> {
  const [fonts, logoSrc, art] = await Promise.all([loadFonts(), loadLogo(), loadCardArt(model.art)])
  return new ImageResponse(<PlayerCardPlate model={model} art={art} logoSrc={logoSrc} />, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts,
  }).arrayBuffer()
}
