import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import CalculadoraClavo from './CalculadoraClavo'

const meta = {
  title: 'Public/Precios/CalculadoraClavo',
  component: CalculadoraClavo,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof CalculadoraClavo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const result = canvas.getByRole('status')
    await expect(result).toHaveTextContent(/240\.000 en 4 semanas/)
    const price = canvas.getByLabelText(/precio del turno/i)
    await userEvent.clear(price)
    await expect(result).toHaveTextContent(/completá los dos campos/i)
    await userEvent.type(price, '18000')
    await expect(result).toHaveTextContent(/144\.000 en 4 semanas/)
    const missed = canvas.getByLabelText(/turnos perdidos por semana/i)
    await userEvent.clear(missed)
    await userEvent.type(missed, '0')
    await expect(result).toHaveTextContent(/\$\s0 en 4 semanas/)
  },
}
