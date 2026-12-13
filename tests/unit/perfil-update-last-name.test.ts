import { beforeEach, describe, expect, it, vi } from 'vitest'

// El guard de términos se prueba en `player-terms-gate.test.ts`: acá el jugador ya los aceptó.
vi.mock('@/modules/players/terms-gate', () => ({
  needsTermsAcceptance: vi.fn(async () => false),
  requireAcceptedTerms: vi.fn(),
  termsGateHref: vi.fn(),
  pathWithQuery: vi.fn(),
}))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }))
vi.mock('@/modules/auth/auth.middleware', () => ({
  extractAuthUser: vi.fn(async () => ({ type: 'player', playerId: 'player-1' })),
}))
vi.mock('@/shared/db/client', () => ({ withPlayerContext: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('redirect llamado')
  }),
}))

import { withPlayerContext } from '@/shared/db/client'
import { updateProfileAction } from '@/app/(player)/configuracion/actions'

/** Un `tx` que se acuerda de lo que se le pasó a `.set()`. */
function captureSet() {
  const set = vi.fn()
  const tx = {
    update: () => ({
      set: (values: unknown) => {
        set(values)
        return { where: () => ({ returning: async () => [{ id: 'player-1' }] }) }
      },
    }),
  }
  vi.mocked(withPlayerContext).mockImplementationOnce((async (
    _playerId: string,
    fn: (t: typeof tx) => unknown,
  ) => fn(tx)) as never)
  return set
}

function form(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('updateProfileAction — nombre y apellido obligatorios', () => {
  it('guarda nombre y apellido recortados', async () => {
    const set = captureSet()
    const res = await updateProfileAction(
      { success: true },
      form({ first_name: ' Lucía ', last_name: ' Pérez ' }),
    )
    expect(res).toEqual({ success: true })
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ firstName: 'Lucía', lastName: 'Pérez' }),
    )
  })

  it('sin apellido no guarda, y el error va junto al apellido', async () => {
    const res = await updateProfileAction(
      { success: true },
      form({ first_name: 'Lucía', last_name: '' }),
    )
    expect(res).toEqual({ success: false, error: 'Completá tu apellido.', field: 'last_name' })
    expect(withPlayerContext).not.toHaveBeenCalled()
  })

  it('un apellido de solo espacios cuenta como vacío', async () => {
    const res = await updateProfileAction(
      { success: true },
      form({ first_name: 'Lucía', last_name: '     ' }),
    )
    expect(res).toMatchObject({ success: false, field: 'last_name' })
  })

  it('un formulario sin el campo apellido tampoco guarda', async () => {
    const res = await updateProfileAction({ success: true }, form({ first_name: 'Lucía' }))
    expect(res).toMatchObject({ success: false, field: 'last_name' })
    expect(withPlayerContext).not.toHaveBeenCalled()
  })

  it('el nombre vacío falla, y el error dice de qué campo es', async () => {
    const res = await updateProfileAction(
      { success: true },
      form({ first_name: '   ', last_name: 'Pérez' }),
    )
    expect(res).toEqual({ success: false, error: 'Completá tu nombre.', field: 'first_name' })
    expect(withPlayerContext).not.toHaveBeenCalled()
  })

  it('el teléfono corto falla junto al campo del teléfono', async () => {
    const res = await updateProfileAction(
      { success: true },
      form({ first_name: 'Lucía', last_name: 'Pérez', phone: '123' }),
    )
    expect(res).toEqual({ success: false, error: 'Teléfono muy corto', field: 'phone' })
  })

  it('un apellido de más de 100 caracteres es error', async () => {
    const res = await updateProfileAction(
      { success: true },
      form({ first_name: 'Lucía', last_name: 'x'.repeat(101) }),
    )
    expect(res).toMatchObject({ success: false, field: 'last_name' })
  })

  it('no traba a quien ya tiene un nombre con números: solo cambia el teléfono', async () => {
    const set = captureSet()
    const res = await updateProfileAction(
      { success: true },
      form({ first_name: 'Nico 10', last_name: 'Pérez', phone: '+54 11 2345-6789' }),
    )
    expect(res).toEqual({ success: true })
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Nico 10' }))
  })
})
