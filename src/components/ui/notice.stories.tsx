import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { EnvelopeIcon } from '@phosphor-icons/react/ssr'
import { expect, within } from 'storybook/test'
import { Button } from './button'
import { FieldError } from './field-error'
import { Input } from './input'
import { Label } from './label'
import { Notice } from './notice'

/**
 * El aviso del panel (decisión del dueño, 2026-12-04): blanco, con el color en la franja de la
 * izquierda y en el ícono. Cuatro tonos, el modo banda de arriba del panel y el error de un campo.
 */
const meta = {
  title: 'Design System/Notice',
  component: Notice,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Notice>

export default meta
type Story = StoryObj<typeof meta>

export const TonoError: Story = {
  args: {
    tone: 'error',
    title: 'No pudimos traer las métricas.',
    children: 'Estás viendo datos anteriores.',
  },
  play: async ({ canvasElement }) => {
    // Un error se anuncia solo.
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      'No pudimos traer las métricas.',
    )
  },
}

export const TonoAtencion: Story = {
  args: {
    tone: 'warning',
    title: '2 fechas están ocupadas por otra reserva.',
    children: 'Esas fechas se saltean al crear el turno fijo.',
  },
  play: async ({ canvasElement }) => {
    // Los demás tonos no interrumpen al lector de pantalla.
    await expect(within(canvasElement).queryByRole('alert')).toBeNull()
  },
}

export const TonoDato: Story = {
  args: {
    tone: 'info',
    children:
      'Primero cargá los horarios del complejo: el precio se pone para las horas en que abrís.',
    action: (
      <Button variant="link" size="sm" className="h-auto px-0 md:h-auto">
        Ir a Horarios
      </Button>
    ),
  },
}

export const TonoListo: Story = {
  args: {
    tone: 'success',
    children: 'Listo: volvemos a cobrarte al email de tu cuenta de TurnoGol.',
  },
}

/** La banda de arriba del panel: título y texto en una línea, el botón a la derecha desde `sm`. */
export const Banda: Story = {
  args: {
    tone: 'error',
    band: true,
    title: 'No pudimos cobrar tu último pago.',
    children: 'Actualizá el medio de pago antes del 16 de marzo para no perder acceso.',
    action: (
      <Button variant="outline" size="sm">
        Actualizar pago
      </Button>
    ),
  },
  play: async ({ canvasElement }) => {
    // La banda está en cada pantalla: aunque sea roja, no se anuncia sola.
    await expect(within(canvasElement).queryByRole('alert')).toBeNull()
  },
}

/** Un ícono propio cuando dice más que el del tono. */
export const BandaConIcono: Story = {
  args: {
    tone: 'warning',
    band: true,
    icon: EnvelopeIcon,
    title: 'Confirmá tu mail.',
    children: 'Tocá el link que te mandamos a marcelo@complejo.com. Tu complejo funciona normal.',
    action: (
      <>
        <Button variant="outline" size="sm">
          Reenviar mail
        </Button>
        <Button variant="ghost" size="sm">
          ¿Está mal? Cambialo
        </Button>
      </>
    ),
  },
}

/** El error de un campo (texto rojo debajo) y el error al guardar (aviso arriba del botón). */
export const ErroresDeUnForm: Story = {
  args: { tone: 'error' },
  render: () => (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div className="space-y-1.5">
        <Label htmlFor="monto">Monto</Label>
        <Input id="monto" defaultValue="$ 0" aria-invalid="true" aria-describedby="monto-error" />
        <FieldError id="monto-error">Ingresá un monto mayor a $ 0.</FieldError>
      </div>
      <Notice tone="error">La caja de ese día ya fue cerrada.</Notice>
      <Button className="w-full">Registrar</Button>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getAllByRole('alert')).toHaveLength(2)
    await expect(canvas.getByLabelText('Monto')).toHaveAccessibleDescription(
      'Ingresá un monto mayor a $ 0.',
    )
  },
}
