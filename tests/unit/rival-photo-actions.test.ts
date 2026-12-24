import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isRivalEnabled: vi.fn(async () => true),
  extractAuthUser: vi.fn(async (): Promise<unknown> => ({ type: 'player', playerId: 'player-1' })),
  enforce: vi.fn(async () => ({ ok: true })),
  isR2Configured: vi.fn(() => true),
  validatePhotoUpload: vi.fn((): { ok: true } | { ok: false; error: string } => ({ ok: true })),
  setPlayerPhoto: vi.fn(async () => 'https://media.example.test/rival/avatars/new.webp'),
  removePlayerPhoto: vi.fn(async () => undefined),
  revalidatePath: vi.fn(),
  captureException: vi.fn(),
}))

// El guard de términos se prueba en `player-terms-gate.test.ts`: acá el jugador ya los aceptó.
vi.mock('@/modules/rival/suspension.service', () => ({ suspensionStop: async () => null }))
vi.mock('@/modules/players/terms-gate', () => ({
  needsTermsAcceptance: vi.fn(async () => false),
  requireAcceptedTerms: vi.fn(),
  termsGateHref: vi.fn(),
  pathWithQuery: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('@/lib/sentry', () => ({ captureException: mocks.captureException }))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: mocks.extractAuthUser }))
vi.mock('@/shared/rate-limit', () => ({ enforce: mocks.enforce }))
vi.mock('@/modules/rival/rival.flags', () => ({ isRivalEnabled: mocks.isRivalEnabled }))
vi.mock('@/shared/storage/r2-config', () => ({ isR2Configured: mocks.isR2Configured }))
// La recompresión real (sharp) se prueba en compress-image.test.ts; acá pasa los bytes tal cual.
vi.mock('@/shared/images/compress-image', () => ({
  compressUpload: vi.fn(async (bytes: Uint8Array) => bytes),
}))
vi.mock('@/modules/players/player-photo.service', () => ({
  validatePhotoUpload: mocks.validatePhotoUpload,
  setPlayerPhoto: mocks.setPlayerPhoto,
  removePlayerPhoto: mocks.removePlayerPhoto,
}))

import { removeRivalPhotoAction, uploadRivalPhotoAction } from '@/app/(player)/rival/photo-actions'
import { compressUpload } from '@/shared/images/compress-image'

function formWith(file?: Blob): FormData {
  const fd = new FormData()
  if (file) fd.set('file', file, 'foto.webp')
  return fd
}
const photo = () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.isRivalEnabled.mockResolvedValue(true)
  mocks.extractAuthUser.mockResolvedValue({ type: 'player', playerId: 'player-1' })
  mocks.enforce.mockResolvedValue({ ok: true })
  mocks.isR2Configured.mockReturnValue(true)
  mocks.validatePhotoUpload.mockReturnValue({ ok: true })
  mocks.setPlayerPhoto.mockResolvedValue('https://media.example.test/rival/avatars/new.webp')
  mocks.removePlayerPhoto.mockResolvedValue(undefined)
})

describe('uploadRivalPhotoAction', () => {
  it('con RIVAL apagado no hace nada', async () => {
    mocks.isRivalEnabled.mockResolvedValue(false)
    const res = await uploadRivalPhotoAction(formWith(photo()))
    expect(res.success).toBe(false)
    expect(mocks.setPlayerPhoto).not.toHaveBeenCalled()
  })

  it('sin sesión de jugador rechaza', async () => {
    mocks.extractAuthUser.mockResolvedValue(null)
    expect((await uploadRivalPhotoAction(formWith(photo()))).success).toBe(false)
    mocks.extractAuthUser.mockResolvedValue({ type: 'staff', tenantId: 't' })
    expect((await uploadRivalPhotoAction(formWith(photo()))).success).toBe(false)
    expect(mocks.setPlayerPhoto).not.toHaveBeenCalled()
  })

  it('rate limit: usa la política rivalPhoto por jugador y corta', async () => {
    mocks.enforce.mockResolvedValue({ ok: false })
    const res = await uploadRivalPhotoAction(formWith(photo()))
    expect(mocks.enforce).toHaveBeenCalledWith('rivalPhoto', 'player-1')
    expect(res).toEqual({
      success: false,
      error: 'Hiciste muchos cambios seguidos. Esperá unos segundos y probá de nuevo.',
    })
    expect(mocks.setPlayerPhoto).not.toHaveBeenCalled()
  })

  it('R2 sin configurar: mensaje claro y no sube', async () => {
    mocks.isR2Configured.mockReturnValue(false)
    const res = await uploadRivalPhotoAction(formWith(photo()))
    expect(res).toEqual({
      success: false,
      error: 'No pudimos subir la foto ahora. Probá de nuevo en unos segundos.',
    })
    expect(mocks.setPlayerPhoto).not.toHaveBeenCalled()
  })

  it('sin archivo o archivo vacío rechaza', async () => {
    expect((await uploadRivalPhotoAction(formWith())).success).toBe(false)
    expect((await uploadRivalPhotoAction(formWith(new Blob([])))).success).toBe(false)
    expect(mocks.setPlayerPhoto).not.toHaveBeenCalled()
  })

  it('si el servicio dice que el archivo no vale, devuelve su error y no sube', async () => {
    mocks.validatePhotoUpload.mockReturnValue({ ok: false, error: 'La foto pesa demasiado.' })
    const res = await uploadRivalPhotoAction(formWith(photo()))
    expect(res).toEqual({ success: false, error: 'La foto pesa demasiado.' })
    expect(mocks.setPlayerPhoto).not.toHaveBeenCalled()
  })

  it('el server la recomprime como el logo; si no es una imagen, no sube', async () => {
    vi.mocked(compressUpload).mockResolvedValueOnce(null)
    const res = await uploadRivalPhotoAction(formWith(photo()))
    expect(res).toEqual({ success: false, error: 'La foto tiene que ser una imagen válida' })
    expect(vi.mocked(compressUpload)).toHaveBeenCalledWith(expect.any(Uint8Array), 'logo')
    expect(mocks.setPlayerPhoto).not.toHaveBeenCalled()
  })

  it('caso feliz: al servicio le llega lo recomprimido, devuelve la URL y revalida', async () => {
    // Un JPEG de Safari entra y lo que se guarda es lo que salió de la recompresión.
    const compressed = new Uint8Array([9, 9])
    vi.mocked(compressUpload).mockResolvedValueOnce(compressed)
    const jpeg = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' })

    const res = await uploadRivalPhotoAction(formWith(jpeg))

    expect(res).toEqual({ success: true, url: 'https://media.example.test/rival/avatars/new.webp' })
    expect(vi.mocked(compressUpload)).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]), 'logo')
    expect(mocks.setPlayerPhoto).toHaveBeenCalledWith('player-1', compressed)
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/configuracion')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/rival', 'layout')
  })

  it('error de infraestructura: Sentry y mensaje genérico, sin filtrar el detalle', async () => {
    mocks.setPlayerPhoto.mockRejectedValue(new Error('R2 down: secret-detail'))
    const res = await uploadRivalPhotoAction(formWith(photo()))
    expect(res).toEqual({
      success: false,
      error: 'No pudimos subir la foto. Probá de nuevo en unos segundos.',
    })
    expect(mocks.captureException).toHaveBeenCalledTimes(1)
  })
})

describe('removeRivalPhotoAction', () => {
  it('con RIVAL apagado, sin sesión o con rate limit no borra nada', async () => {
    mocks.isRivalEnabled.mockResolvedValue(false)
    expect((await removeRivalPhotoAction()).success).toBe(false)
    mocks.isRivalEnabled.mockResolvedValue(true)
    mocks.extractAuthUser.mockResolvedValue(null)
    expect((await removeRivalPhotoAction()).success).toBe(false)
    mocks.extractAuthUser.mockResolvedValue({ type: 'player', playerId: 'player-1' })
    mocks.enforce.mockResolvedValue({ ok: false })
    expect((await removeRivalPhotoAction()).success).toBe(false)
    expect(mocks.removePlayerPhoto).not.toHaveBeenCalled()
  })

  it('caso feliz: borra la del jugador de la sesión, url null y revalida', async () => {
    const res = await removeRivalPhotoAction()
    expect(res).toEqual({ success: true, url: null })
    expect(mocks.removePlayerPhoto).toHaveBeenCalledWith('player-1')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/configuracion')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/rival', 'layout')
  })

  it('error de infraestructura: Sentry y mensaje genérico', async () => {
    mocks.removePlayerPhoto.mockRejectedValue(new Error('boom'))
    const res = await removeRivalPhotoAction()
    expect(res.success).toBe(false)
    expect(mocks.captureException).toHaveBeenCalledTimes(1)
  })
})
