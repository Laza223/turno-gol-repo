import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { artDateString } from '@/test/fixtures/clock'
import { FormSection } from '@/components/ui/form-field'
import { AddClosedDateForm } from './AddClosedDateForm'

const MIN_DATE = artDateString()

/** Contenedor real: horarios/page.tsx lo renderiza al pie del bloque "Días cerrados". */
const meta = {
  title: 'Admin/Settings/AddClosedDateForm',
  component: AddClosedDateForm,
  parameters: { layout: 'padded' },
  args: {
    minDate: MIN_DATE,
  },
  decorators: [
    (Story) => (
      <FormSection
        title="Días cerrados"
        description="Un feriado o un arreglo: ese día nadie reserva por internet. Los turnos ya cargados no se cancelan."
        className="max-w-lg"
      >
        <p className="text-sm text-muted-foreground">
          No hay días cerrados. Agregá una fecha abajo para cerrar el complejo un día completo.
        </p>
        <Story />
      </FormSection>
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
