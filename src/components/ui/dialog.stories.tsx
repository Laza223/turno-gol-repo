import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ReceiptIcon } from '@phosphor-icons/react/ssr'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { DecisionButtons } from '@/components/actions/decision-buttons'
import { Button } from './button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './dialog'

/**
 * El molde de los modales del panel (`docs/decisions/2026-12-04-molde-modales.md`): en el teléfono
 * sale desde abajo como hoja; desde `md`, centrado. Cabecera, cuerpo con scroll y pie fijo con los
 * botones. El Portal saca el contenido fuera del canvas: el a11y y el test-runner miran
 * `document.body`.
 */
const meta = {
  title: 'Design System/Dialog',
  component: Dialog,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof Dialog>

export default meta
type Story = StoryObj<typeof meta>

/** Confirmar, cargar un dato o cobrar: cabecera combinada (título y texto centrados). */
function Combinada({ defaultOpen }: { defaultOpen?: boolean }) {
  return (
    <Dialog defaultOpen={defaultOpen}>
      <DialogTrigger asChild>
        <Button>Abrir diálogo</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Marcar ausente</DialogTitle>
          <DialogDescription>Podés deshacerlo hasta 24 h después.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <p className="text-sm text-foreground">
            Al jugador se le suma una falta. Con dos faltas en 90 días no puede reservar online por
            14 días.
          </p>
        </DialogBody>
        <DialogFooter>
          <DecisionButtons
            no={{ label: 'Volver', onClick: () => undefined }}
            yes={{ label: 'Marcar ausente', onClick: () => undefined }}
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export const Cerrado: Story = { render: () => <Combinada /> }

/** `defaultOpen` (Radix, sin estado controlado) para mostrar el contenido directamente. */
export const Abierto: Story = {
  render: () => <Combinada defaultOpen />,
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    const dialog = await body.findByRole('dialog')
    // El diálogo entra con un fundido: recién montado puede estar en opacidad 0.
    await waitFor(() =>
      expect(within(dialog).getByRole('heading', { name: 'Marcar ausente' })).toBeVisible(),
    )
  },
}

/** El molde en el teléfono: la hoja de abajo con su manija y la X de 48 px. */
export const AbiertoEnElTelefono: Story = {
  ...Abierto,
  globals: { viewport: { value: 'mobile-primary', isRotated: false } },
}

/** Una lista o un detalle: cabecera con ícono, filas de borde a borde y sin pie. */
export const ConIcono: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogContent>
        <DialogHeader icon={<ReceiptIcon />} tone="danger">
          <DialogTitle>Turnos no cobrados</DialogTitle>
          <DialogDescription>Tocá uno para cobrarlo.</DialogDescription>
        </DialogHeader>
        <DialogBody className="gap-0 p-0 md:px-0">
          <ol className="divide-y divide-border">
            {['Los Pibes', 'Martín Díaz', 'Fútbol del jueves'].map((name) => (
              <li key={name} className="flex min-h-14 items-center px-5 py-3 text-sm md:px-6">
                <span className="flex-1 font-semibold text-foreground">{name}</span>
                <span className="font-semibold tabular-nums text-red-700 dark:text-red-300">
                  $ 84.000
                </span>
              </li>
            ))}
          </ol>
        </DialogBody>
      </DialogContent>
    </Dialog>
  ),
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    const dialog = await body.findByRole('dialog')
    await waitFor(() =>
      expect(within(dialog).getByRole('heading', { name: 'Turnos no cobrados' })).toBeVisible(),
    )
  },
}

/** Click en el trigger abre el modal; la X lo cierra. */
export const AbrirYCerrar: Story = {
  render: () => <Combinada />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Abrir diálogo' }))

    const body = within(canvasElement.ownerDocument.body)
    const dialog = await body.findByRole('dialog')
    // waitFor: recién montado, el fade-in-0 de Radix puede dejar opacity:0 en
    // el primer tick y toBeVisible() lo agarra en falso negativo.
    await waitFor(() =>
      expect(within(dialog).getByRole('heading', { name: 'Marcar ausente' })).toBeVisible(),
    )

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }))
    // El nodo sigue en el DOM durante la animación de salida (data-state=closed
    // con duration-200): esperar a que Radix lo desmonte de verdad.
    await waitFor(() => expect(body.queryByRole('dialog')).not.toBeInTheDocument())
  },
}
