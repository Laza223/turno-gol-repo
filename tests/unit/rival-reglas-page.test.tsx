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
    // La regla del invitado, con el texto de la revisión legal del 2026-12-12.
    const reglas = screen.getByRole('region', { name: 'Cómo se juega' })
    expect(reglas.textContent).toContain(
      'Podés anotar hasta 3 invitados sin cuenta, solo con su nombre de pila. Antes de anotarlo, avisale. Tiene que ser mayor de 18. Si no quiere figurar, escribinos a privacidad@turnogol.app y lo sacamos.',
    )
    expect(reglas.textContent).toContain('si tu grupo comparte la tarjeta con destacados')
    expect(reglas.textContent).toContain('cualquiera puede pedir que lo saquen de ahí')
    expect(reglas.textContent).toContain('lo podemos sacar. Si sacamos tu apodo, te pedimos otro')
    expect(reglas.textContent).toContain('Una denuncia sola no tiene ningún efecto automático.')
    expect(reglas.textContent).toContain('No le avisamos.')
    const datos = screen.getByRole('region', { name: 'Qué datos guardamos y quién los ve' })
    expect(
      within(datos).getByText('El nombre de un invitado que anotaste o sumaste con la lista'),
    ).toBeTruthy()
    // La lista de WhatsApp (migr. 148): qué se guarda y qué no.
    expect(reglas.textContent).toContain('El mensaje no se guarda ni sale de tu teléfono.')
    expect(reglas.textContent).toContain('Si te bajás, los de la lista siguen en el partido.')
    expect(within(datos).getByText(/Se borra 30 días después del partido\./).textContent).toContain(
      'no la podemos borrar de afuera',
    )
    expect(
      within(datos).getAllByText(
        'Lo ve cualquiera que tenga el link del partido y una cuenta de TurnoGol.',
      ),
    ).toHaveLength(5)
    expect(within(datos).getByText('Tu foto de perfil, si subiste una')).toBeTruthy()
    expect(within(datos).getByText('Hasta que la saques o borres tu cuenta.')).toBeTruthy()
    expect(within(datos).getByText('Marcador, goles y Figura')).toBeTruthy()
    expect(within(datos).getByText('El nombre con que buscamos tu turno')).toBeTruthy()
    expect(
      within(datos).getByText('Hasta 12 meses después del último partido del Fijo.'),
    ).toBeTruthy()
    expect(datos.textContent).toContain('La tarjeta nunca muestra quién hizo un gol en contra.')
    const derechos = screen.getByRole('region', { name: 'Tus derechos' })
    expect(derechos.textContent).toContain('Los datos de RIVAL los cuida TurnoGol.')
    expect(
      within(derechos).getByRole('link', { name: 'argentina.gob.ar/aaip' }).getAttribute('href'),
    ).toBe('https://www.argentina.gob.ar/aaip')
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
    // La hoja se monta en un portal (`document.body`), así que se mira el diálogo entero.
    expect(screen.getByRole('dialog').textContent).toContain(
      'Al seguir aceptás las reglas de RIVAL. Los del partido ven tu apodo y, si tu grupo comparte la tarjeta, puede salir ahí.',
    )
  })
})
