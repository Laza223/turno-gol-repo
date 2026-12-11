import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { TrashIcon } from '@phosphor-icons/react/ssr'
import { CopyField } from './copy-field'
import { DecisionButtons } from './decision-buttons'
import { SlideToConfirm } from './slide-to-confirm'

/**
 * Las piezas de acción del rediseño de botones (2026-12-03): deslizar para confirmar lo que mueve
 * plata o no tiene vuelta atrás, el sí o no en dos píldoras, y copiar un link.
 * En el test runner el puntero es "fine" (mouse), así que el deslizable se ve como botón de un clic.
 */
const meta = {
  title: 'Design System/Acciones',
  component: SlideToConfirm,
  parameters: { layout: 'padded' },
  args: { label: 'Cobrar $ 12.500', onConfirm: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-sm rounded-lg bg-card p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SlideToConfirm>

export default meta
type Story = StoryObj<typeof meta>

export const Deslizar: Story = {
  args: { detail: 'y dar por jugado' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const slide = canvas.getByRole('button', { name: 'Cobrar $ 12.500 y dar por jugado' })
    // Con el teclado confirma: quien llegó con Tab ya lo eligió.
    slide.focus()
    await userEvent.keyboard('{Enter}')
    await expect(args.onConfirm).toHaveBeenCalledOnce()
  },
}

export const DeslizarPeligroso: Story = {
  args: {
    label: 'Cancelar reserva',
    tone: 'danger',
    icon: <TrashIcon aria-hidden className="size-4.5" />,
  },
}

export const DeslizarConError: Story = {
  args: {
    label: 'Guardar $ 5.000',
    onConfirm: fn(async () => ({ success: false as const, error: 'No hay conexión' })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    canvas.getByRole('button', { name: 'Guardar $ 5.000' }).focus()
    await userEvent.keyboard('{Enter}')
    await expect(await canvas.findByRole('alert')).toHaveTextContent('No hay conexión')
  },
}

export const SiONo: Story = {
  render: () => (
    <DecisionButtons
      no={{ label: 'Volver', onClick: fn() }}
      yes={{ label: 'Mover turno', onClick: fn() }}
    />
  ),
}

export const SiONoRojo: Story = {
  render: () => (
    <DecisionButtons
      no={{ label: 'Volver', onClick: fn() }}
      yes={{ label: 'Pausar', tone: 'danger', onClick: fn() }}
    />
  ),
}

export const Copiar: Story = {
  render: () => <CopyField value="turnogol.app/r/EJEMPLO" />,
}
