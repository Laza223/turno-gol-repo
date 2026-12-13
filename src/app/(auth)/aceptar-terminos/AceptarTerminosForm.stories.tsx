import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { PortalAuthFrame } from '@/components/world/PortalAuthFrame'
import { AceptarTerminosForm } from './AceptarTerminosForm'

/**
 * La Server Action entra por prop. El decorator pone el mismo marco que /aceptar-terminos
 * (page.tsx): el portal de vidrio (foto del hero, logo arriba y tarjeta de vidrio).
 */
const meta = {
  title: 'Auth/AceptarTerminosForm',
  component: AceptarTerminosForm,
  args: { next: '/mis-reservas' },
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <PortalAuthFrame signOutAction={async () => {}}>
        <Story />
      </PortalAuthFrame>
    ),
  ],
} satisfies Meta<typeof AceptarTerminosForm>

export default meta
type Story = StoryObj<typeof meta>

export const SinError: Story = {
  args: { action: fn(async () => ({ status: 'idle' as const })) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('checkbox')).toBeNull()
    const terms = canvas.getByRole('link', { name: 'términos y condiciones' })
    await expect(terms).toHaveAttribute('href', '/terminos')
    await expect(terms).not.toHaveAttribute('target')
    await canvasElement.ownerDocument.fonts.ready
    await expect(terms.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    // Los dos derechos siguen a mano, al pie.
    await expect(canvas.getByRole('button', { name: 'Descargar mis datos' })).toBeEnabled()
    await expect(canvas.getByRole('link', { name: 'Eliminar mi cuenta' })).toHaveAttribute(
      'href',
      '/eliminar-cuenta',
    )
    // Tocar "Acepto" manda la aceptación: el servidor la sigue exigiendo.
    await userEvent.click(canvas.getByRole('button', { name: 'Acepto' }))
    await waitFor(() => expect(args.action).toHaveBeenCalled())
    const sent = (args.action as ReturnType<typeof fn>).mock.calls[0]![1] as FormData
    await expect(sent.get('terms')).toBe('on')
    await expect(sent.get('next')).toBe('/mis-reservas')
  },
}

export const ConError: Story = {
  args: {
    action: fn(async () => ({
      status: 'error' as const,
      message: 'Tenés que aceptar los términos.',
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Acepto' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Tenés que aceptar los términos.',
    )
  },
}
