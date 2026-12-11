// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { BanPlayerDialog } from '@/components/admin/BanPlayerDialog'

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('BanPlayerDialog — defaults (decisión del dueño 2026-08-01, 🔴 §4.11)', () => {
  it('arranca con 7 días seleccionado, nunca "Permanente" ni un motivo precargado', async () => {
    const banPlayerAction = vi.fn(async () => ({ success: true as const }))
    render(
      <BanPlayerDialog
        open={true}
        onOpenChange={vi.fn()}
        playerId="p1"
        banPlayerAction={banPlayerAction}
      />,
    )
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('radio', { name: '7 días' })).toBeChecked()
    const motivos = within(within(dialog).getByRole('radiogroup', { name: 'Motivo' }))
    for (const radio of motivos.getAllByRole('radio')) expect(radio).not.toBeChecked()
  })

  it('el motivo es una lista cerrada: seis opciones y ningún campo para escribir', async () => {
    render(
      <BanPlayerDialog
        open={true}
        onOpenChange={vi.fn()}
        playerId="p1"
        banPlayerAction={vi.fn()}
      />,
    )
    const dialog = await screen.findByRole('dialog')
    const motivos = within(within(dialog).getByRole('radiogroup', { name: 'Motivo' }))
    expect(motivos.getAllByRole('radio').map((r) => r.textContent)).toEqual([
      'Faltó sin avisar',
      'Canceló a último momento',
      'Quedó sin pagar',
      'Problemas de conducta',
      'Rompió algo del complejo',
      'Otro motivo',
    ])
    expect(within(dialog).queryByRole('textbox')).toBeNull()
  })

  it('"Permanente" sigue disponible como opción manual', async () => {
    const banPlayerAction = vi.fn(async () => ({ success: true as const }))
    render(
      <BanPlayerDialog
        open={true}
        onOpenChange={vi.fn()}
        playerId="p1"
        banPlayerAction={banPlayerAction}
      />,
    )
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('radio', { name: 'Permanente' })).toBeTruthy()
  })

  it('sin motivo, no llama la action', async () => {
    const banPlayerAction = vi.fn(async () => ({ success: true as const }))
    render(
      <BanPlayerDialog
        open={true}
        onOpenChange={vi.fn()}
        playerId="p1"
        banPlayerAction={banPlayerAction}
      />,
    )
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bloquear jugador' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Elegí un motivo.')
    expect(banPlayerAction).not.toHaveBeenCalled()
  })

  it('con motivo, llama la action con el playerId/motivo/duración elegidos', async () => {
    const banPlayerAction = vi.fn(async () => ({ success: true as const }))
    const onBanned = vi.fn()
    render(
      <BanPlayerDialog
        open={true}
        onOpenChange={vi.fn()}
        playerId="p1"
        banPlayerAction={banPlayerAction}
        onBanned={onBanned}
      />,
    )
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('radio', { name: '30 días' }))
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Problemas de conducta' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bloquear jugador' }))

    await waitFor(() => expect(banPlayerAction).toHaveBeenCalledWith('p1', 'misconduct', '30d'))
    await waitFor(() => expect(onBanned).toHaveBeenCalled())
  })

  it('el nombre del jugador aparece en la confirmación cuando se provee', async () => {
    render(
      <BanPlayerDialog
        open={true}
        onOpenChange={vi.fn()}
        playerId="p1"
        playerName="Juan Pérez"
        banPlayerAction={vi.fn()}
      />,
    )
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Juan Pérez/)).toBeTruthy()
  })
})
