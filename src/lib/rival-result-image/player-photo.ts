import { fetchImageAsPngUri } from '@/lib/story-image/r2-image'
import { keyFromPublicUrl } from '@/shared/storage/r2-config'

/** El único lugar donde vive la foto de un jugador (`RIVAL_AVATAR_PREFIX`, player-photo.service). */
const AVATAR_KEY = /^rival\/avatars\/[\w-]+\.webp$/

/** Lado de la foto en la imagen: se dibuja a unos 370 px. */
const PHOTO_PX = 480

/** La URL si es una foto subida a TurnoGol; si no (otro host, otra carpeta, vacía), `null`. */
export function ownPhotoUrl(url: string | null): string | null {
  if (!url || !AVATAR_KEY.test(keyFromPublicUrl(url) ?? '')) return null
  // `keyFromPublicUrl` compara el host; acá se exige también el protocolo configurado.
  const base = process.env.R2_PUBLIC_BASE_URL
  return base && new URL(url).origin === new URL(base).origin ? url : null
}

/**
 * La foto propia para la imagen de Tu Carta, como data URI. `null` si no se puede (sale la inicial).
 * A diferencia del logo de un complejo, NO se guarda en memoria: si la persona la borra, se fue.
 */
export async function loadPlayerPhoto(url: string | null): Promise<string | null> {
  const own = ownPhotoUrl(url)
  return own ? fetchImageAsPngUri(own, PHOTO_PX) : null
}
