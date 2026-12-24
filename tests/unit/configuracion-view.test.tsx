// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { ConfiguracionView } from '@/app/(player)/configuracion/ConfiguracionView'
import { playerBookingVisual } from '@/app/(player)/mis-reservas/status-visual'

afterEach(cleanup)

function renderView(overrides: Partial<Parameters<typeof ConfiguracionView>[0]> = {}) {
  return render(
    <ConfiguracionView
      profile={{ firstName: 'Tomás', lastName: 'Ibáñez', phone: '', preferredArea: '' }}
      email="tomas@example.com"
      favorites={[{ id: 't1', slug: 'el-potrero', name: 'El Potrero', city: 'Rosario' }]}
      activity={{ played: 3, venues: 1, streakWeeks: 1 }}
      updateProfileAction={vi.fn(async () => ({ success: true as const }))}
      signOutAction={vi.fn(async () => {})}
      {...overrides}
    />,
  )
}

describe('ConfiguracionView — Mi cuenta en una sola página', () => {
  it('abre el resumen con la próxima reserva y permite navegar', () => {
    renderView({
      nextBooking: {
        id: 'abc',
        startsOn: '2026-12-19',
        time: '21:00',
        status: 'confirmed',
        venue: 'La Estación',
        court: 'Cancha 2',
        format: 5,
      },
    })
    expect(screen.getByText('Confirmada').closest('a')?.getAttribute('href')).toBe(
      '/mis-reservas#reserva-abc-cuando',
    )
    expect(screen.getByText('La Estación')).toBeTruthy()
    expect(screen.getByText('19')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Favoritos' }))
    expect(screen.getByRole('heading', { name: 'Favoritos' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Editar perfil' }))
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeTruthy()
  })
  it('distingue un turno sin seña pagada, con las mismas palabras que Mis reservas', () => {
    renderView({
      nextBooking: {
        id: 'abc',
        startsOn: '2026-12-19',
        time: '00:00',
        status: 'pending_payment',
        venue: 'La Estación',
        court: 'Cancha 2',
        format: 5,
      },
    })
    const label = playerBookingVisual('pending_payment', 'pending').label
    expect(screen.getByText(label)).toBeTruthy()
    expect(screen.getByText('Todavía no está confirmada')).toBeTruthy()
    expect(screen.queryByText('Confirmada')).toBeNull()
  })
  it('los ids a los que redirige /perfil existen (datos, favoritos, actividad)', () => {
    const { container } = renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Editar perfil' }))
    expect(document.getElementById('tus-datos')).toBeTruthy()
    for (const id of ['favoritos', 'actividad']) {
      expect(container.querySelector(`section#${id}`), id).not.toBeNull()
    }
  })

  it('no hay interruptores de avisos, y una línea dice qué mails llegan siempre', () => {
    const { container } = renderView()
    expect(screen.queryAllByRole('switch')).toHaveLength(0)
    expect(container.textContent).not.toMatch(/push|novedades por email/i)
    fireEvent.click(screen.getByRole('button', { name: 'Editar perfil' }))
    const linea = screen.getByText(/Te mandamos siempre un mail/)
    expect(linea.textContent).toContain('confirma')
    expect(linea.textContent).toContain('cancela')
    expect(linea.textContent).toContain('cambia el horario')
    expect(linea.textContent).toContain('se vence la seña')
    // Va dentro de "Tus datos".
    expect(linea.closest('section')?.id).toBe('tus-datos')
  })

  it('el email se muestra y no se edita', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Editar perfil' }))
    expect(screen.getByText('tomas@example.com')).toBeTruthy()
    expect(screen.queryByDisplayValue('tomas@example.com')).toBeNull()
  })

  it('tema y salir están en la página; Salir es un submit del form de signOut', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }))
    const salir = screen.getByRole('button', { name: 'Salir' })
    expect(salir.getAttribute('type')).toBe('submit')
    expect(salir.closest('form')).not.toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Apariencia' })[0]!)
    expect(screen.getByRole('radio', { name: 'Claro' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Oscuro' })).toBeTruthy()
  })

  it('descargar tus datos va en palabras de jugador, y la ley en una línea chica al final', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Privacidad y cuenta' }))
    const seccion = screen
      .getByRole('heading', { name: 'Tus datos personales' })
      .closest('section')!
    expect(within(seccion).getByRole('button', { name: 'Descargar mis datos' })).toBeTruthy()
    expect(seccion.textContent).not.toMatch(/ARCO/)
    const ley = within(seccion).getByText(/Ley 25\.326/)
    expect(ley.className).toContain('rv-small')
    expect(seccion.lastElementChild).toBe(ley)
  })

  it('eliminar la cuenta es un link sobrio (no un botón sólido rojo) en Privacidad', () => {
    const { container } = renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Privacidad y cuenta' }))
    const link = screen.getByRole('link', { name: 'Eliminar la cuenta' })
    expect(link.getAttribute('href')).toBe('/eliminar-cuenta')
    expect(link.className).not.toMatch(/pill-danger|bg-red-|from-\(--portal-bad/)
    expect(container.innerHTML).not.toMatch(/bg-red-|border-red-/)
    const seccion = link.closest('section')!
    expect(within(seccion).getByText(/podés borrar tu cuenta/)).toBeTruthy()
    expect(seccion.contains(link)).toBe(true)
  })

  it('sin favoritos ni partidos hay salida a Explorar y a reservar', () => {
    renderView({ favorites: [], activity: { played: 0, venues: 0, streakWeeks: 0 } })
    fireEvent.click(screen.getByRole('button', { name: 'Favoritos' }))
    expect(screen.getByRole('link', { name: 'Explorar complejos' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Resumen' }))
    // Una sola salida a reservar, no una por bloque.
    const salidas = screen
      .getAllByRole('link')
      .filter((a) => a.getAttribute('href') === '/explorar')
    expect(salidas.map((a) => a.textContent?.trim())).toEqual(['Buscar cancha'])
  })

  it('sin el prop rivalPhoto no hay tarjeta de RIVAL', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }))
    expect(screen.queryByRole('button', { name: 'Foto de Rival' })).toBeNull()
  })

  it('con rivalPhoto aparece la tarjeta con el campo de foto y la leyenda de quién la ve', () => {
    renderView({
      rivalPhoto: {
        url: null,
        uploadAction: vi.fn(async () => ({ success: true as const, url: null })),
        removeAction: vi.fn(async () => ({ success: true as const, url: null })),
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Foto de Rival' }))
    const seccion = screen.getByRole('dialog')
    expect(within(seccion).getByRole('button', { name: 'Subir foto' })).toBeTruthy()
    expect(seccion.textContent).toMatch(/link de un partido tuyo/)
    expect(seccion.textContent).toMatch(/quitarla cuando quieras/)
  })

  it('usa iniciales si no hay foto', () => {
    renderView()
    expect(screen.getByText('TI')).toBeTruthy()
  })
  it('sin el prop rivalAlerts no hay "Avisos de partidos"', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }))
    expect(screen.queryByRole('button', { name: 'Avisos de partidos' })).toBeNull()
  })

  it('con rivalAlerts, "Avisos de partidos" está en Ajustes', () => {
    renderView({
      rivalAlerts: {
        alerts: [{ tenantId: 't1', tenantName: 'El Potrero', onlyGoalkeeper: false }],
        unsubscribeAction: vi.fn(async () => ({ success: true as const })),
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Avisos de partidos' }))
    expect(within(screen.getByRole('dialog')).getByText('El Potrero')).toBeTruthy()
  })
})
