// @vitest-environment happy-dom
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { IntegerInput } from '@/components/ui/integer-input'

/**
 * Bug de origen: la cantidad de turnos de un pack era un `<input type="number">` con
 * `onChange={(e) => set(Number(e.target.value))}` y un piso de 1. Al borrar el "4" para escribir
 * "8", `Number('')` es 0, el piso lo subía a 1, el campo mostraba "1" y el "8" se escribía al
 * lado: el pack quedaba en 18 turnos (y el total a cobrar, en 18 veces el precio) sin que nada
 * avisara.
 */

afterEach(() => cleanup())

/** Un padre como los del pack: ignora el "todavía no hay número" y guarda solo los válidos. */
function Pack({ onChange }: { onChange?: (n: number) => void }) {
  const [count, setCount] = useState(4)
  return (
    <IntegerInput
      aria-label="Cantidad"
      min={1}
      max={52}
      value={count}
      onValueChange={(n) => {
        if (n == null) return
        setCount(n)
        onChange?.(n)
      }}
    />
  )
}

const field = () => screen.getByLabelText('Cantidad') as HTMLInputElement
const type = (value: string) => fireEvent.change(field(), { target: { value } })

describe('IntegerInput', () => {
  it('se puede borrar para escribir otro número: 4 → vacío → 8 es 8, no 18', () => {
    const onChange = vi.fn()
    render(<Pack onChange={onChange} />)
    expect(field().value).toBe('4')

    type('')
    expect(field().value).toBe('')
    type('8')

    expect(field().value).toBe('8')
    expect(onChange).toHaveBeenLastCalledWith(8)
    expect(onChange).not.toHaveBeenCalledWith(1)
    expect(onChange).not.toHaveBeenCalledWith(18)
  })

  it('escribe de a un dígito: 1 y después 2 es 12', () => {
    render(<Pack />)
    type('')
    type('1')
    type('12')
    expect(field().value).toBe('12')
  })

  it('al salir con el campo vacío vuelve al último número válido, no a 0 ni al mínimo', () => {
    render(<Pack />)
    type('')
    fireEvent.blur(field())
    expect(field().value).toBe('4')
  })

  it('un número por encima del máximo se corta en el máximo', () => {
    const onChange = vi.fn()
    render(<Pack onChange={onChange} />)
    type('')
    type('99')
    expect(field().value).toBe('52')
    expect(onChange).toHaveBeenLastCalledWith(52)
  })

  it('un número por debajo del mínimo se avisa como "todavía no" y al salir sube al mínimo', () => {
    const onValueChange = vi.fn()
    render(
      <IntegerInput aria-label="Cantidad" min={5} value={null} onValueChange={onValueChange} />,
    )
    type('1')
    expect(onValueChange).toHaveBeenLastCalledWith(null)
    fireEvent.blur(field())
    expect(onValueChange).toHaveBeenLastCalledWith(5)
  })

  it('con allowEmpty el campo puede quedar vacío al salir', () => {
    const onValueChange = vi.fn()
    render(
      <IntegerInput aria-label="Cantidad" value={null} allowEmpty onValueChange={onValueChange} />,
    )
    type('')
    fireEvent.blur(field())
    expect(onValueChange).not.toHaveBeenCalledWith(0)
    expect(field().value).toBe('')
  })

  it('no deja escribir signo, coma, punto ni exponente', () => {
    render(<Pack />)
    for (const key of ['e', '-', '+', '.', ',']) {
      const notPrevented = fireEvent.keyDown(field(), { key })
      expect(notPrevented, `la tecla "${key}" tendría que bloquearse`).toBe(false)
    }
    expect(fireEvent.keyDown(field(), { key: '7' })).toBe(true)
  })

  it('sigue un cambio que viene de afuera (un botón de atajo) aunque haya algo escrito', () => {
    function WithPresets() {
      const [count, setCount] = useState(4)
      return (
        <>
          <button onClick={() => setCount(8)}>ocho</button>
          <IntegerInput
            aria-label="Cantidad"
            min={1}
            value={count}
            onValueChange={(n) => n != null && setCount(n)}
          />
        </>
      )
    }
    render(<WithPresets />)
    type('1')
    fireEvent.click(screen.getByText('ocho'))
    expect(field().value).toBe('8')
  })
})
