// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import RivalAlertsList, {
  type RivalAlertRow,
  type UnsubscribeAlertAction,
} from '@/app/(player)/configuracion/RivalAlertsList'

afterEach(cleanup)

const ALERTS: RivalAlertRow[] = [
  { tenantId: 't1', tenantName: 'El Potrero', onlyGoalkeeper: false },
  { tenantId: 't2', tenantName: 'La Canchita', onlyGoalkeeper: true },
]

function renderList(
  alerts: RivalAlertRow[] = ALERTS,
  action: UnsubscribeAlertAction = vi.fn(async () => ({ success: true as const })),
) {
  render(<RivalAlertsList alerts={alerts} unsubscribeAction={action} />)
  return action
}

describe('RivalAlertsList: avisos de partidos en Cuenta', () => {
  it('lista un aviso por complejo con su alcance', () => {
    renderList()
    expect(screen.getByRole('heading', { name: 'Avisos de partidos' })).toBeTruthy()
    expect(screen.getByText('El Potrero')).toBeTruthy()
    expect(screen.getByText('Cuando falten jugadores')).toBeTruthy()
    expect(screen.getByText('Solo si buscan arquero')).toBeTruthy()
  })

  it('"Dejar de avisarme" manda el complejo, saca la fila y lo dice', async () => {
    const action = renderList()
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de avisarme de El Potrero' }))
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1))
    const fd = vi.mocked(action).mock.calls[0]![1]
    expect(fd.get('tenantId')).toBe('t1')
    expect(await screen.findByText('Listo, no te avisamos más de El Potrero.')).toBeTruthy()
    expect(screen.queryByText('El Potrero')).toBeNull()
    expect(screen.getByText('La Canchita')).toBeTruthy()
    // El foco vuelve al título: la fila donde estaba ya no existe.
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Avisos de partidos' }))
  })

  it('si falla, muestra el error, la fila sigue y el botón vuelve a andar', async () => {
    renderList(
      ALERTS,
      vi.fn(async () => ({ success: false as const, error: 'No pudimos guardar el cambio.' })),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de avisarme de El Potrero' }))
    expect((await screen.findByRole('alert')).textContent).toBe('No pudimos guardar el cambio.')
    expect(screen.getByText('El Potrero')).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: 'Dejar de avisarme de El Potrero' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false)
  })

  it('sin avisos explica dónde se activan y lleva a partidos abiertos', () => {
    renderList([])
    expect(screen.getByText(/No tenés avisos/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver partidos abiertos' }).getAttribute('href')).toBe(
      '/rival',
    )
  })
})
