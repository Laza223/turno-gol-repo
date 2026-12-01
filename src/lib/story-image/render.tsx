import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ImageResponse } from 'next/og'
import type { StoryModel } from './model'
import { HEIGHT, StoryPlate, WIDTH } from './plate'

type LoadedFont = {
  name: string
  data: Buffer
  weight: 600 | 900
  style: 'normal' | 'italic'
}

type Assets = { fonts: LoadedFont[]; logoUri: string }

let assetsPromise: Promise<Assets> | null = null

// Literales a propósito: el tracing de Next sólo incluye en el deploy lo que ve
// como `path.join(process.cwd(), 'literal')`.
function loadAssets(): Promise<Assets> {
  assetsPromise ??= Promise.all([
    readFile(path.join(process.cwd(), 'src/lib/story-image/fonts/archivo-latin-900-italic.woff')),
    readFile(path.join(process.cwd(), 'src/lib/story-image/fonts/inter-latin-600-normal.woff')),
    readFile(path.join(process.cwd(), 'public/brand-assets/logo_principal.png')),
  ])
    .then(([archivo, inter, logo]): Assets => ({
      fonts: [
        { name: 'Archivo', data: archivo, weight: 900, style: 'italic' },
        { name: 'Inter', data: inter, weight: 600, style: 'normal' },
      ],
      logoUri: `data:image/png;base64,${logo.toString('base64')}`,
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
): Promise<ArrayBuffer> {
  const { fonts, logoUri } = await loadAssets()
  return new ImageResponse(
    <StoryPlate model={model} logoUri={logoUri} tenantLogoUri={tenantLogoUri} />,
    { width: WIDTH, height: HEIGHT, fonts },
  ).arrayBuffer()
}
