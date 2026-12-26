import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ImageResponse } from 'next/og'
import sharp from 'sharp'
import { DEFAULT_STORY_DESIGN, type StoryDesign } from './designs'
import type { StoryModel } from './model'
import { MatchCallPreview, MatchCallStory, type MatchCallPlateModel } from './match-call-plate'
import { HEIGHT, StoryPlate, WIDTH } from './plate'

type LoadedFont = {
  name: string
  data: Buffer
  weight: 600 | 900
  style: 'normal' | 'italic'
}

type Assets = {
  fonts: LoadedFont[]
  logoUri: string
  backgrounds: Record<StoryDesign, string>
}

let assetsPromise: Promise<Assets> | null = null

// Literales a propósito: el tracing de Next sólo incluye en el deploy lo que ve
// como `path.join(process.cwd(), 'literal')`.
function loadAssets(): Promise<Assets> {
  assetsPromise ??= Promise.all([
    readFile(path.join(process.cwd(), 'src/lib/story-image/fonts/archivo-latin-900-italic.woff')),
    readFile(path.join(process.cwd(), 'src/lib/story-image/fonts/inter-latin-600-normal.woff')),
    readFile(path.join(process.cwd(), 'public/brand-assets/logo_principal.png')),
    readFile(path.join(process.cwd(), 'public/story-art/noche.jpg')),
    readFile(path.join(process.cwd(), 'public/story-art/fulbito.jpg')),
    readFile(path.join(process.cwd(), 'public/story-art/entrada.jpg')),
  ])
    .then(([archivo, inter, logo, noche, fulbito, entrada]): Assets => ({
      backgrounds: {
        noche: 'data:image/jpeg;base64,' + noche.toString('base64'),
        fulbito: 'data:image/jpeg;base64,' + fulbito.toString('base64'),
        entrada: 'data:image/jpeg;base64,' + entrada.toString('base64'),
      },
      fonts: [
        { name: 'Archivo', data: archivo, weight: 900, style: 'italic' },
        { name: 'Inter', data: inter, weight: 600, style: 'normal' },
      ],
      logoUri: 'data:image/png;base64,' + logo.toString('base64'),
    }))
    .catch((err: unknown) => {
      assetsPromise = null
      throw err
    })
  return assetsPromise
}

/**
 * Dibuja la placa y devuelve los bytes del PNG.
 *
 * Se materializa acá adentro (y no se devuelve el `ImageResponse`) a propósito:
 * el `ImageResponse` de Next es un stream, y si satori falla a mitad del render
 * el error llega cuando la respuesta ya salió con 200. Esperando el buffer, el
 * fallo salta dentro del try/catch de la ruta.
 */
export async function renderStoryPng(
  model: StoryModel,
  /** Logo del complejo como data URI PNG (`loadTenantLogo`); `null` en gratis o si no cargó. */
  tenantLogoUri: string | null = null,
  design: StoryDesign = DEFAULT_STORY_DESIGN,
): Promise<ArrayBuffer> {
  const { fonts, logoUri, backgrounds } = await loadAssets()
  const raw = await new ImageResponse(
    <StoryPlate
      model={model}
      logoUri={logoUri}
      tenantLogoUri={tenantLogoUri}
      design={design}
      background={backgrounds[design]}
    />,
    { width: WIDTH, height: HEIGHT, fonts },
  ).arrayBuffer()
  return compressPng(raw)
}

/** La imagen de "Se busca" (migr. 150): la de la historia o la vista previa del link. */
export async function renderMatchCallPng(
  model: MatchCallPlateModel,
  shape: 'story' | 'preview',
): Promise<ArrayBuffer> {
  const { fonts, backgrounds } = await loadAssets()
  const story = shape === 'story'
  const Plate = story ? MatchCallStory : MatchCallPreview
  const raw = await new ImageResponse(<Plate model={model} background={backgrounds.noche} />, {
    ...(story ? { width: WIDTH, height: HEIGHT } : { width: 1200, height: 630 }),
    fonts,
  }).arrayBuffer()
  return compressPng(raw)
}

// La foto y las texturas no necesitan un PNG de varios MB para verse bien en el celular.
async function compressPng(raw: ArrayBuffer): Promise<ArrayBuffer> {
  const png = await sharp(raw).png({ palette: true, colours: 128, dither: 0 }).toBuffer()
  return Uint8Array.from(png).buffer
}
