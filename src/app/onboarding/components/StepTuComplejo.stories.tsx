import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { StepTuComplejo } from './StepTuComplejo'

const meta = {
  title: 'Onboarding/StepTuComplejo',
  component: StepTuComplejo,
  parameters: { layout: 'fullscreen' },
  args: {
    action: fn(async () => ({ success: true as const, next: '/onboarding/resumen' })),
  },
} satisfies Meta<typeof StepTuComplejo>

export default meta
type Story = StoryObj<typeof meta>

/** Las preguntas de Sí o No son un `radiogroup` con nombre: "Sí" se repite en las dos. */
const yesNo = (canvasElement: HTMLElement, name: RegExp) =>
  within(within(canvasElement).getByRole('radiogroup', { name }))

/** Las tres preguntas en una pantalla: elegir no avanza, guarda "Siguiente". */
export const UnaPantalla: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { name: '¿Cómo trabajás?' })).toBeVisible()
    await expect(
      canvas.getByRole('radiogroup', { name: '¿Cómo tomás los turnos hoy?' }),
    ).toBeVisible()
    await userEvent.click(canvas.getByRole('radio', { name: 'En un cuaderno o planilla' }))
    await userEvent.click(yesNo(canvasElement, /equipos fijos/).getByRole('radio', { name: 'Sí' }))
    await userEvent.click(
      yesNo(canvasElement, /buffet o kiosco/).getByRole('radio', { name: 'No' }),
    )
    await expect(canvas.getByText('Juegan todas las semanas.')).toBeVisible()
    await expect(
      canvas.getByRole('radiogroup', { name: /buffet o kiosco/ }),
    ).toHaveAccessibleDescription('Si no, el panel no te muestra la cantina.')

    // Elegir no guarda solo: un toque de más ya no manda las respuestas.
    await expect(args.action).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: 'Siguiente' }))
    await waitFor(() =>
      expect(args.action).toHaveBeenCalledWith({
        bookingIntake: 'notebook',
        hasFixedTeams: true,
        canteenEnabled: false,
      }),
    )
  },
}

/** Sin contestar las tres no guarda, y dice cuál falta. */
export const SinElegir: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Siguiente' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Elegí cómo tomás los turnos hoy.',
    )
    await userEvent.click(canvas.getByRole('radio', { name: 'Por WhatsApp' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Siguiente' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Contanos si tenés equipos fijos.',
    )
    await expect(args.action).not.toHaveBeenCalled()
  },
}

/** Revisita: viene con lo ya elegido y "Siguiente" guarda sin volver a tocar. */
export const Revisita: Story = {
  args: {
    initial: { bookingIntake: 'whatsapp', hasFixedTeams: false, canteenEnabled: true },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('radio', { name: 'Por WhatsApp' })).toBeChecked()
    await expect(
      yesNo(canvasElement, /buffet o kiosco/).getByRole('radio', { name: 'Sí' }),
    ).toBeChecked()
    await userEvent.click(canvas.getByRole('button', { name: 'Siguiente' }))
    await waitFor(() =>
      expect(args.action).toHaveBeenCalledWith({
        bookingIntake: 'whatsapp',
        hasFixedTeams: false,
        canteenEnabled: true,
      }),
    )
  },
}
