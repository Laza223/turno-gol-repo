import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import { IntegerInput } from './integer-input'

/**
 * Número entero chico (turnos, días, canchas). Se puede borrar para escribir otro: un
 * `onChange={(e) => set(Number(e.target.value))}` a mano convierte el campo vacío en 0 y el "8"
 * que se quería escribir termina siendo "18". Para plata se usa `MoneyInput`.
 */
const meta = {
  title: 'Design System/IntegerInput',
  component: IntegerInput,
  parameters: { layout: 'centered' },
  args: { value: 4, onValueChange: () => {}, min: 1, max: 52, 'aria-label': 'Turnos' },
  decorators: [
    (Story) => (
      <div className="w-40">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof IntegerInput>

export default meta
type Story = StoryObj<typeof meta>

function Controlled({ start, max }: { start: number; max?: number }) {
  const [n, setN] = useState<number | null>(start)
  return (
    <div className="space-y-2">
      <IntegerInput
        aria-label="Turnos"
        value={n}
        min={1}
        max={max}
        onValueChange={(v) => {
          if (v != null) setN(v)
        }}
      />
      <p className="text-sm text-muted-foreground" data-testid="valor">
        Valor: {n}
      </p>
    </div>
  )
}

export const Default: Story = {}

/** Cambiar el 4 por un 8: se borra, se escribe y queda 8 (no 18). */
export const BorrarYEscribir: Story = {
  render: () => <Controlled start={4} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const input = canvas.getByLabelText('Turnos')
    await userEvent.clear(input)
    await userEvent.type(input, '8')
    await expect(input).toHaveValue(8)
    await expect(canvas.getByTestId('valor')).toHaveTextContent('Valor: 8')
  },
}

/** Un número más alto que el tope no se puede escribir. */
export const ConTope: Story = {
  render: () => <Controlled start={4} max={12} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const input = canvas.getByLabelText('Turnos')
    await userEvent.clear(input)
    await userEvent.type(input, '99')
    await expect(input).toHaveValue(12)
  },
}

/** Las teclas que `type="number"` deja escribir y que no existen en un entero (e, +, -, coma). */
export const TeclasBloqueadas: Story = {
  render: () => <Controlled start={4} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const input = canvas.getByLabelText('Turnos')
    await userEvent.clear(input)
    await userEvent.type(input, '1e-,5')
    await expect(input).toHaveValue(15)
  },
}
