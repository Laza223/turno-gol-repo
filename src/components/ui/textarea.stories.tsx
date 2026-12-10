import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import { Textarea } from './textarea'

/**
 * Campo de varias líneas del panel: la misma caja que `Input` (borde, esquina, foco, error con
 * `aria-invalid`) y 16 px en el teléfono para que iOS no haga zoom al enfocar.
 */
const meta = {
  title: 'Design System/Textarea',
  component: Textarea,
  parameters: { layout: 'centered' },
  args: { placeholder: 'Contanos qué pasó', rows: 3, 'aria-label': 'Motivo' },
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Textarea>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const ConValor: Story = { args: { defaultValue: 'El jugador avisó por WhatsApp.' } }

export const ConError: Story = { args: { 'aria-invalid': true, defaultValue: 'x' } }

export const Disabled: Story = { args: { disabled: true, defaultValue: 'No editable' } }

/** Se escribe, y la fuente base es la de 16 px (en escritorio baja a 14). */
export const Escribir: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const area = canvas.getByLabelText('Motivo')
    await userEvent.type(area, 'Se mojó la cancha')
    await expect(area).toHaveValue('Se mojó la cancha')
    await expect(area.className).toMatch(/\btext-base\b/)
  },
}
