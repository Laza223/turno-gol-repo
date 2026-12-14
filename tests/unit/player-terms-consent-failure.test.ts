import { describe, expect, it, vi } from 'vitest'

// Si grabar el consentimiento falla durante el ingreso, la persona entra igual (su link ya está
// gastado) y queda SIN aceptar, así la pantalla de términos se lo pide.
const { error } = vi.hoisted(() => ({ error: vi.fn() }))

vi.mock('@/shared/db/client', () => ({
  getWorkerSql: () => async (strings: TemplateStringsArray) =>
    strings[0]!.includes('SELECT') ? [{ id: 'player-1', agreed_to_terms_at: null }] : [],
  getWorkerDb: () => ({
    transaction: async () => {
      throw new Error('audit_logs caído')
    },
  }),
}))
vi.mock('@/shared/lib/logger', () => ({ logger: { error } }))

import { getOrCreatePlayer } from '@/modules/players/player.service'

describe('getOrCreatePlayer con el consentimiento que no se puede grabar', () => {
  it('no corta el ingreso y devuelve hasAgreedTerms=false', async () => {
    const player = await getOrCreatePlayer('a@example.com', 'A', 'B', { agreedToTerms: true })

    expect(player).toEqual({ id: 'player-1', wasCreated: false, hasAgreedTerms: false })
    expect(error).toHaveBeenCalledOnce()
  })
})
