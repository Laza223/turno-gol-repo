import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import { Checkbox } from './checkbox'

/**
 * Casilla del panel: un `<input type="checkbox">` de verdad (entra en el `FormData`, se tilda con
 * la barra espaciadora y con el rótulo), dibujada por el sistema. Va dentro de un `<label>` de
 * 44 px de alto, que es lo que se toca en el teléfono.
 */
const meta = {
  title: 'Design System/Checkbox',
  component: Checkbox,
  parameters: { layout: 'centered' },
  decorators: [
    (Story) => (
      <label className="flex min-h-11 items-center gap-2.5 text-sm text-foreground">
        <Story />
        Avisarme cuando entre una reserva
      </label>
    ),
  ],
} satisfies Meta<typeof Checkbox>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Tildada: Story = { args: { defaultChecked: true } }

export const ConError: Story = { args: { 'aria-invalid': true } }

export const Disabled: Story = { args: { disabled: true } }

/** Tocar el rótulo tilda la casilla, y la barra espaciadora también. */
export const Tildar: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const box = canvas.getByRole('checkbox')
    await userEvent.click(canvas.getByText('Avisarme cuando entre una reserva'))
    await expect(box).toBeChecked()
    box.focus()
    await userEvent.keyboard(' ')
    await expect(box).not.toBeChecked()
  },
}
