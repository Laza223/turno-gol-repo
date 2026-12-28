import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import BusinessLayout from '../layout'
import ParaComplejosPage from './page'

/**
 * Landing B2B `/para-complejos` con diseño limpio alineado a `/precios`, demo interactiva de 10 s,
 * audios reales de un dueño, precio interactivo y modal de pre-alta a WhatsApp.
 */
const meta = {
  title: 'Public/ParaComplejos',
  component: ParaComplejosPage,
  parameters: { layout: 'fullscreen', backgrounds: { disable: true } },
  decorators: [
    (Story) => (
      <BusinessLayout>
        <Story />
      </BusinessLayout>
    ),
  ],
} satisfies Meta<typeof ParaComplejosPage>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      /juegan en la cancha\s*que contesta primero\./i,
    )

    // La demo interactiva deja tocar una hora libre y reservar en 3 toques.
    await userEvent.click(canvas.getByRole('button', { name: /20:00\s*libre/i }))
    await userEvent.click(canvas.getByRole('button', { name: /^reservar$/i }))
    await expect(canvas.getByText(/¡reserva confirmada!/i)).toBeInTheDocument()

    // Los precios salen de la lista real (3 canchas = $ 80.000).
    await expect(canvas.getByText(/\$\s*80\.000/)).toBeInTheDocument()

    // El link "Mandáselo al dueño" va sin número y con el mensaje escrito.
    await expect(canvas.getByRole('link', { name: /mandáselo al dueño/i })).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/wa\.me\/\?text=.*para-complejos/),
    )
    await expect(canvas.getByRole('link', { name: /ver precios/i })).toHaveAttribute(
      'href',
      '/precios',
    )
  },
}
