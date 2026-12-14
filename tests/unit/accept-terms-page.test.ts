import { beforeEach, describe, expect, it, vi } from 'vitest'

// /aceptar-terminos a quien ya aceptó (Atrás, link viejo) lo deja seguir: no se le pide dos veces.
const { accepted } = vi.hoisted(() => ({ accepted: { current: true } }))

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
}))
vi.mock('@/modules/auth/auth.middleware', () => ({
  extractAuthUser: vi.fn(async () => ({
    type: 'player',
    id: 'auth-1',
    playerId: 'player-1',
    email: 'jugador@example.com',
  })),
}))
vi.mock('@/modules/players/terms-gate', () => ({
  needsTermsAcceptance: vi.fn(async () => !accepted.current),
}))
vi.mock('@/modules/auth/sign-out.action', () => ({ signOutAction: vi.fn() }))
vi.mock('@/app/(auth)/aceptar-terminos/actions', () => ({ acceptTermsAction: vi.fn() }))

import AceptarTerminosPage from '@/app/(auth)/aceptar-terminos/page'

const open = (next: string) => AceptarTerminosPage({ searchParams: Promise.resolve({ next }) })

beforeEach(() => {
  accepted.current = true
})

describe('/aceptar-terminos', () => {
  it('ya aceptó: redirige a next', async () => {
    await expect(open('/configuracion')).rejects.toThrow('REDIRECT:/configuracion')
  })

  it('ya aceptó y el next es hostil: no saca del sitio', async () => {
    await expect(open('//evil.com')).rejects.toThrow('REDIRECT:/mis-reservas')
  })

  it('sin aceptar: muestra la pantalla', async () => {
    accepted.current = false
    await expect(open('/configuracion')).resolves.toBeTruthy()
  })
})
