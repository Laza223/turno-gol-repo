import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  permanentRedirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
}))

import ConfiguracionRedirectPage from '@/app/(player)/configuracion/page'
import RivalAlbumRedirectPage from '@/app/(player)/rival/perfil/album/page'
import RivalBlockedRedirectPage from '@/app/(player)/rival/perfil/bloqueados/page'
import RivalPerfilRedirectPage from '@/app/(player)/rival/perfil/page'

function destino(run: () => unknown): string {
  try {
    run()
  } catch (err) {
    return (err as Error).message.replace('REDIRECT:', '')
  }
  throw new Error('no redirigió')
}

describe('redirects 308 hacia /perfil unificado (IA-RIVAL Fase 4)', () => {
  it('/configuracion -> /perfil', () => {
    expect(destino(() => ConfiguracionRedirectPage())).toBe('/perfil')
  })

  it('/rival/perfil -> /perfil', () => {
    expect(destino(() => RivalPerfilRedirectPage())).toBe('/perfil')
  })

  it('/rival/perfil/album -> /perfil', () => {
    expect(destino(() => RivalAlbumRedirectPage())).toBe('/perfil')
  })

  it('/rival/perfil/bloqueados -> /perfil#privacidad', () => {
    expect(destino(() => RivalBlockedRedirectPage())).toBe('/perfil#privacidad')
  })
})
