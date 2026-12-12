// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ isRivalEnabled: vi.fn(async () => true) }))

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
}))
vi.mock('@/modules/rival/rival.flags', () => ({ isRivalEnabled: mocks.isRivalEnabled }))

import RivalReglasPage, { generateMetadata } from '@/app/(player)/rival/reglas/page'
import { NicknameSheet } from '@/app/(player)/rival/stadium/NicknameSheet'
import { RIVAL_CARD_TERMS_VERSION, RIVAL_RULES_PATH } from '@/modules/rival/rival-terms'

afterEach(cleanup)

beforeEach(() => {
  mocks.isRivalEnabled.mockReset()
  mocks.isRivalEnabled.mockResolvedValue(true)
})

describe('/rival/reglas', () => {
  it('con el flag `rival` apagado es 404', async () => {
    mocks.isRivalEnabled.mockResolvedValue(false)
    await expect(RivalReglasPage()).rejects.toThrow('NOT_FOUND')
  })

  it('con el flag prendido se ve aunque la lista de emails esté vacía, con la versión visible', async () => {
    vi.stubEnv('RIVAL_V2_ALLOWLIST', '')
    try {
      render(await RivalReglasPage())
    } finally {
      vi.unstubAllEnvs()
    }
    expect(screen.getByRole('heading', { level: 1, name: 'Reglas de RIVAL' })).toBeTruthy()
    expect(screen.getByText(`Versión ${RIVAL_CARD_TERMS_VERSION}`)).toBeTruthy()
    // La regla del invitado, con el texto que decidió el dueño.
    expect(
      screen.getByText(
        /Si anotás a un invitado, confirmás que es mayor de 18 y que sabe que lo anotás\./,
      ),
    ).toBeTruthy()
    const datos = screen.getByRole('region', { name: 'Qué datos guardamos y quién los ve' })
    expect(within(datos).getByText('El nombre de un invitado que anotaste')).toBeTruthy()
    expect(within(datos).getByText('Se borra 30 días después del partido.')).toBeTruthy()
  })

  it('no se indexa', () => {
    const meta = generateMetadata()
    expect(meta.robots).toMatchObject({ index: false })
  })
})

describe('hoja de apodo', () => {
  it('"reglas de RIVAL" lleva a /rival/reglas en otra pestaña', () => {
    render(
      <NicknameSheet
        open
        onOpenChange={() => {}}
        defaultNickname="Nico"
        submitLabel="Listo, voy"
        onSubmit={async () => null}
      />,
    )
    const link = screen.getByRole('link', { name: 'reglas de RIVAL' })
    expect(RIVAL_RULES_PATH).toBe('/rival/reglas')
    expect(link.getAttribute('href')).toBe('/rival/reglas')
    expect(link.getAttribute('target')).toBe('_blank')
  })
})
