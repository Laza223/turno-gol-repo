// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'

afterEach(() => cleanup())

describe('Textarea', () => {
  it('lleva la fuente de 16 px en el teléfono y 14 px desde md, como Input', () => {
    render(<Textarea aria-label="Motivo" />)
    const cls = screen.getByLabelText('Motivo').className
    expect(cls).toMatch(/\btext-base\b/)
    expect(cls).toMatch(/\bmd:text-sm\b/)
    expect(cls).not.toMatch(/(^|\s)text-sm(\s|$)/)
  })

  it('marca el error con aria-invalid y entra en el FormData', () => {
    const { container } = render(
      <form>
        <Textarea name="motivo" defaultValue="Cerramos por temporada" aria-invalid />
      </form>,
    )
    const field = screen.getByDisplayValue('Cerramos por temporada')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field.className).toMatch(/aria-invalid:border-destructive/)
    expect(new FormData(container.querySelector('form')!).get('motivo')).toBe(
      'Cerramos por temporada',
    )
  })

  it('el que lo usa puede pisar el alto sin perder el resto de la caja', () => {
    render(<Textarea aria-label="Pegá acá" className="min-h-44" />)
    expect(screen.getByLabelText('Pegá acá').className).toMatch(/min-h-44/)
  })
})

describe('Checkbox', () => {
  it('es un checkbox de verdad: se tilda con el rótulo y entra en el FormData', () => {
    const onChange = vi.fn()
    const { container } = render(
      <form>
        <label>
          <Checkbox name="tags" value="puntual" onChange={onChange} />
          Puntual
        </label>
      </form>,
    )
    const box = screen.getByRole('checkbox', { name: 'Puntual' }) as HTMLInputElement
    expect(box.checked).toBe(false)
    fireEvent.click(screen.getByText('Puntual'))
    expect(box.checked).toBe(true)
    expect(onChange).toHaveBeenCalled()
    expect(new FormData(container.querySelector('form')!).getAll('tags')).toEqual(['puntual'])
  })

  it('deshabilitado no se puede tildar', () => {
    render(<Checkbox aria-label="Bloqueado" disabled />)
    const box = screen.getByRole('checkbox', { name: 'Bloqueado' }) as HTMLInputElement
    fireEvent.click(box)
    expect(box.checked).toBe(false)
  })

  it('dibuja el borde con un color que contrasta (no el borde claro de la tarjeta)', () => {
    render(<Checkbox aria-label="Casilla" />)
    const cls = screen.getByRole('checkbox').className
    expect(cls).toMatch(/border-muted-foreground/)
    expect(cls).not.toMatch(/border-border\b/)
    expect(cls).not.toMatch(/border-input\b/)
  })
})
