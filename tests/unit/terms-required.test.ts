// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { redirectIfTermsRequired } from '@/lib/terms-required'

// Lo usan el corazón de favoritos y "Dejar reseña": las dos viven en pantallas sin guard.
const response = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code } }), { status })

afterEach(() => {
  vi.restoreAllMocks()
})

describe('redirectIfTermsRequired', () => {
  it('403 TERMS_REQUIRED: manda a aceptar con vuelta a esta página', async () => {
    window.history.replaceState(null, '', '/mis-reservas?tab=historial')
    const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => {})

    expect(await redirectIfTermsRequired(response(403, 'TERMS_REQUIRED'))).toBe(true)
    expect(assign).toHaveBeenCalledWith('/aceptar-terminos?next=%2Fmis-reservas%3Ftab%3Dhistorial')
  })

  it.each([
    [403, 'PLAYER_REQUIRED'],
    [409, 'TERMS_REQUIRED'],
    [200, 'TERMS_REQUIRED'],
  ])('%i %s: no hace nada', async (status, code) => {
    const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => {})

    expect(await redirectIfTermsRequired(response(status, code))).toBe(false)
    expect(assign).not.toHaveBeenCalled()
  })
})
