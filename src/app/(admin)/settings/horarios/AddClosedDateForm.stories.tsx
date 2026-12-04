import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { CalendarOff } from 'lucide-react'
import { expect, fn, userEvent, within } from 'storybook/test'
import { artDateString } from '@/test/fixtures/clock'
import { EmptyState } from '@/components/ui/empty-state'
import { AddClosedDateForm } from './AddClosedDateForm'

const MIN_DATE = artDateString()

/** Contenedor real: horarios/page.tsx lo renderiza al pie de la card "Días cerrados". */
const meta = {
  title: 'Admin/Settings/AddClosedDateForm',
  component: AddClosedDateForm,
  parameters: { layout: 'padded' },
  args: {
    minDate: MIN_DATE,
  },
  decorators: [
    (Story) => (
      <div className="card-premium max-w-lg rounded-lg p-6">
        <h2 className="mb-4 text-base font-semibold text-foreground">Días cerrados</h2>
        <EmptyState
          icon={CalendarOff}
          title="No hay días cerrados"
          description="Agregá una fecha abajo para bloquear un día completo (feriados, mantenimiento)."
          className="mb-4"
        />
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AddClosedDateForm>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: { action: fn(async () => ({ success: true as const })) },
}

async function pickToday(canvasElement: HTMLElement) {
  const canvas = within(canvasElement)
  await userEvent.click(canvas.getByLabelText('Agregar día cerrado'))
  // El panel (PopoverContent) va portaled a document.body, fuera de canvasElement.
  const body = within(canvasElement.ownerDocument.body)
  await userEvent.click(await body.findByRole('button', { name: 'Hoy' }))
}

export const Agregado: Story = {
  args: { action: fn(async () => ({ success: true as const })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await pickToday(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Agregar' }))
    // El éxito se avisa con un toast, que vive fuera del canvas.
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Día agregado.')).toBeInTheDocument()
  },
}

export const FechaInvalida: Story = {
  args: {
    action: fn(async () => ({ success: false as const, error: 'Fecha inválida.' })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await pickToday(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Agregar' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Fecha inválida.')
  },
}
