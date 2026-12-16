import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import LanzamientosLayout from '../layout'
import CamPage from './page'

/** Página estática y siempre oscura: el tema de Storybook no la cambia. */
const meta = {
  title: 'Public/Cam',
  component: CamPage,
  parameters: { layout: 'fullscreen', backgrounds: { disable: true } },
  decorators: [
    (Story) => (
      <LanzamientosLayout>
        <Story />
      </LanzamientosLayout>
    ),
  ],
} satisfies Meta<typeof CamPage>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Que el gol no quede en la cancha.',
    )
    const ctas = canvas.getAllByRole('link', { name: 'Quiero TurnoGol Cam' })
    await expect(ctas).toHaveLength(2)
    for (const cta of ctas) {
      await expect(cta).toHaveAttribute(
        'href',
        expect.stringMatching(/^https:\/\/wa\.me\/\d+\?text=/),
      )
      await expect(cta).toHaveAttribute('target', '_blank')
    }
    // Decisiones del 2026-12-15: sin precios y sin decir si hace falta usar TurnoGol.
    await expect(canvasElement.textContent).not.toMatch(/\$\s?\d|tengo que usar TurnoGol/i)
  },
}

/** Tocar el botón rojo, volver a tocarlo y quedarse con la jugada. */
export const CortarUnaJugada: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cortar una jugada' }))
    await userEvent.click(await canvas.findByRole('button', { name: 'Terminar la jugada' }))
    const again = await canvas.findByRole('button', { name: 'Cortar otra' })
    await expect(again).toHaveFocus()
    // El lector de pantalla lee el resultado al caer en el botón.
    await expect(again).toHaveAccessibleDescription(/así se la lleva tu jugador/i)
    await userEvent.click(again)
    await expect(await canvas.findByRole('button', { name: 'Cortar una jugada' })).toBeVisible()
    await expect(canvas.queryByRole('button', { name: 'Cortar otra' })).toBeNull()
  },
}
