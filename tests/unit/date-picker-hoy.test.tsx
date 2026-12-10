// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import DatePicker from '@/components/ui/date-picker'

/**
 * El botón "Hoy" del selector de fecha tiene que ser el día de Argentina (UTC-3) y no el del
 * aparato, y no puede dejar una fecha que el propio calendario tiene apagada (antes de `min`,
 * después de `max` o en otro día de la semana). Entre las 21:00 y la medianoche argentina, el
 * reloj de un aparato en UTC ya está en el día siguiente.
 */

// Viernes 13 de marzo de 2026, 22:30 en Argentina = sábado 14, 01:30 UTC.
const NOW = new Date('2026-03-14T01:30:00Z')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function openAndPickToday(props: Partial<React.ComponentProps<typeof DatePicker>> = {}) {
  const onChange = vi.fn()
  render(<DatePicker id="f" value="" onChange={onChange} {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /seleccionar fecha/i }))
  const hoy = screen.getByRole('button', { name: 'Hoy' })
  return { onChange, hoy }
}

describe('DatePicker — botón "Hoy"', () => {
  it('pone el día de Argentina aunque el reloj del aparato ya esté en el día siguiente', () => {
    const { onChange, hoy } = openAndPickToday()
    fireEvent.click(hoy)
    expect(onChange).toHaveBeenCalledWith('2026-03-13')
  })

  it('respeta el mínimo: si hoy es anterior, pone el mínimo', () => {
    const { onChange, hoy } = openAndPickToday({ min: '2026-03-16' })
    fireEvent.click(hoy)
    expect(onChange).toHaveBeenCalledWith('2026-03-16')
  })

  it('con un día de la semana fijo, pone el primero que toca desde hoy', () => {
    // Hoy es viernes 13: el próximo lunes es el 16.
    const { onChange, hoy } = openAndPickToday({ allowedDayOfWeek: 1 })
    fireEvent.click(hoy)
    expect(onChange).toHaveBeenCalledWith('2026-03-16')
  })

  it('queda apagado si ningún día cercano está dentro del máximo', () => {
    const { onChange, hoy } = openAndPickToday({ min: '2026-03-20', max: '2026-03-10' })
    expect(hoy).toBeDisabled()
    fireEvent.click(hoy)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('el calendario sin valor abre en el mes de Argentina', () => {
    // 1:30 UTC del 1 de abril ya es el 31 de marzo en Argentina.
    vi.setSystemTime(new Date('2026-04-01T01:30:00Z'))
    openAndPickToday()
    expect(screen.getByText('Marzo de 2026')).toBeInTheDocument()
  })
})
