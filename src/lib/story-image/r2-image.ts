import { toPng } from '@/shared/images/compress-image'

const FETCH_TIMEOUT_MS = 3000
const MAX_BYTES = 2 * 1024 * 1024

/** Lee el cuerpo y corta apenas se pasa del tope: `content-length` puede faltar o mentir. */
async function readCapped(res: Response): Promise<Uint8Array | null> {
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return null
  const reader = res.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_BYTES) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  return total === 0 ? null : new Uint8Array(Buffer.concat(chunks))
}

/**
 * Baja una imagen de NUESTRO bucket de R2 y la deja como data URI PNG de `px` de lado, para dibujarla
 * con `next/og`. `null` si falla, tarda más de 3 s o pesa más de 2 MB. Nunca lanza.
 *
 * Quien llama ya comprobó que la URL es propia: acá no se siguen redirects para que ese chequeo valga.
 */
export async function fetchImageAsPngUri(url: string, px: number): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'error',
    })
    if (!res.ok) return null
    const bytes = await readCapped(res)
    if (!bytes) return null
    const png = await toPng(bytes, px)
    return `data:image/png;base64,${png.toString('base64')}`
  } catch {
    return null
  }
}
