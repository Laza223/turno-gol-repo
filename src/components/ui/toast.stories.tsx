import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastIcon,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from './toast'
import { withPortalGlass } from '../../../.storybook/decorators/with-portal-glass'

/**
 * @radix-ui/react-toast puro. Necesita `ToastProvider` + `ToastViewport`
 * alrededor (ver toaster.tsx, el mount-point real de la app) — sin eso no
 * hay contexto donde `Toast` pueda registrarse. `duration={Infinity}` para
 * que el auto-dismiss no se dispare a mitad del a11y scan.
 *
 * El preview global YA monta un `<Toaster/>` (con su propio `ToastViewport`,
 * `aria-label="Notifications (F8)"` por default de Radix) en cada story —
 * es lo que hace funcionar `toast()` desde un `play`. El `ToastViewport` de
 * este decorator es OTRO, necesario porque Toast exige un `ToastProvider`
 * ancestro (no alcanza con el que ya existe como hermano de `<Story/>`);
 * `label` distingue los dos landmarks `role="region"` para que axe
 * (`landmark-unique`) no los vea como duplicados.
 */
const meta = {
  title: 'Design System/Toast',
  component: Toast,
  parameters: { layout: 'centered' },
  decorators: [
    (Story) => (
      <ToastProvider swipeDirection="right">
        <Story />
        <ToastViewport
          className="static w-80 max-w-full p-0"
          label="Toast de ejemplo (Storybook)"
        />
      </ToastProvider>
    ),
  ],
} satisfies Meta<typeof Toast>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: { open: true, duration: Infinity },
  render: (args) => (
    <Toast {...args}>
      <ToastIcon variant={args.variant} />
      <div className="grid min-w-0 flex-1 gap-0.5 py-1">
        <ToastTitle>Cambios guardados</ToastTitle>
      </div>
      <ToastClose />
    </Toast>
  ),
}

export const Success: Story = {
  args: { open: true, duration: Infinity, variant: 'success' },
  render: (args) => (
    <Toast {...args}>
      <ToastIcon variant={args.variant} />
      <div className="grid min-w-0 flex-1 gap-0.5 py-1">
        <ToastTitle>Reserva confirmada</ToastTitle>
        <ToastDescription>Le avisamos al jugador por email.</ToastDescription>
      </div>
      <ToastClose />
    </Toast>
  ),
}

export const Destructive: Story = {
  args: { open: true, duration: Infinity, variant: 'destructive' },
  render: (args) => (
    <Toast {...args}>
      <ToastIcon variant={args.variant} />
      <div className="grid min-w-0 flex-1 gap-0.5 py-1">
        <ToastTitle>No se pudo guardar</ToastTitle>
        <ToastDescription>Revisá tu conexión e intentá de nuevo.</ToastDescription>
      </div>
      <ToastClose />
    </Toast>
  ),
}

export const SoloTitulo: Story = {
  args: { open: true, duration: Infinity },
  render: (args) => (
    <Toast {...args}>
      <ToastIcon variant={args.variant} />
      <div className="grid min-w-0 flex-1 gap-0.5 py-1">
        <ToastTitle>Movimiento registrado</ToastTitle>
      </div>
      <ToastClose />
    </Toast>
  ),
}

/** Con "Deshacer": el botón de contorno del rediseño, al lado de la X. */
export const ConDeshacer: Story = {
  args: { open: true, duration: Infinity, variant: 'success' },
  render: (args) => (
    <Toast {...args}>
      <ToastIcon variant={args.variant} />
      <div className="grid min-w-0 flex-1 gap-0.5 py-1">
        <ToastTitle>Turno marcado como ausente</ToastTitle>
        <ToastDescription>Cancha 2 · 21:00–22:00</ToastDescription>
      </div>
      <ToastAction altText="Deshacer">Deshacer</ToastAction>
      <ToastClose />
    </Toast>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', { name: 'Deshacer' })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Cerrar' })).toBeVisible()
  },
}

/**
 * El botón de cierre despacha el dismiss (Radix `onOpenChange(false)`) sobre
 * estado local controlado. El swipe-to-dismiss (`data-swipe`) depende de un
 * gesto de arrastre con puntero real — no se simula acá; el cierre por click
 * ya cubre el mismo camino de dismiss que usa `dismiss(id)` en toaster.tsx.
 */
export const Cerrable: Story = {
  render: () => {
    function Demo() {
      const [open, setOpen] = useState(true)
      if (!open) {
        return (
          <button
            type="button"
            className="text-sm text-muted-foreground underline"
            onClick={() => setOpen(true)}
          >
            Reabrir toast
          </button>
        )
      }
      return (
        <Toast open={open} onOpenChange={setOpen} duration={Infinity}>
          <ToastIcon />
          <div className="grid min-w-0 flex-1 gap-0.5 py-1">
            <ToastTitle>Cambios guardados</ToastTitle>
          </div>
          <ToastClose />
        </Toast>
      )
    }
    return <Demo />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cerrar' }))
    await expect(canvas.getByRole('button', { name: 'Reabrir toast' })).toBeVisible()
  },
}

/**
 * Portal de vidrio: dentro del portal (`data-portal-glass`) el aviso es de vidrio y baja desde
 * arriba con el resorte de la hoja. El panel sigue con el de siempre.
 */
export const PortalVidrio: Story = {
  args: { open: true, duration: Infinity, variant: 'success' },
  decorators: [withPortalGlass()],
  render: (args) => (
    <Toast {...args}>
      <ToastIcon variant={args.variant} />
      <div className="grid min-w-0 flex-1 gap-0.5 py-1">
        <ToastTitle>Turno reservado</ToastTitle>
        <ToastDescription>Sábado a las 20:00, cancha 2.</ToastDescription>
      </div>
      <ToastClose />
    </Toast>
  ),
  play: async ({ canvasElement }) => {
    const toast = canvasElement.ownerDocument.querySelector<HTMLElement>('[data-toast]')!
    await expect(toast).toHaveAttribute('data-variant', 'success')
    await expect(getComputedStyle(toast).borderRadius).toBe('24px')
    await expect(getComputedStyle(toast).backdropFilter).toContain('blur(30px)')
  },
}
