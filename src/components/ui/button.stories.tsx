import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import {
  CaretLeftIcon,
  MapPinIcon,
  PencilSimpleIcon,
  PlusIcon,
  ProhibitIcon,
  XIcon,
} from '@phosphor-icons/react/ssr'
import { withPortalGlass } from '../../../.storybook/decorators/with-portal-glass'
import { Button, classicButtonClass } from './button'

/**
 * El caso más común en la app es un CTA dentro de un form/card (`.card-premium`,
 * fondo `bg-card`) — se reproduce ese contenedor acá. Importa en particular
 * para `variant="link"`: `emerald-700` está calibrado (MASTER §2.4, comentario
 * en globals.css) para 5.5:1 contra blanco, no contra el canvas `bg-background`
 * (slate más oscuro), donde cae a 4.41:1 y no pasa AA — mostrarlo sobre su
 * superficie real evita un falso positivo de axe.
 */
const meta = {
  title: 'Design System/Button',
  component: Button,
  parameters: { layout: 'centered' },
  args: { children: 'Guardar cambios' },
  decorators: [
    (Story) => (
      <div className="rounded-lg bg-card p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Destructive: Story = { args: { variant: 'destructive', children: 'Eliminar cuenta' } }

export const Outline: Story = { args: { variant: 'outline', children: 'Cancelar' } }

export const Secondary: Story = { args: { variant: 'secondary', children: 'Ver detalle' } }

export const Ghost: Story = { args: { variant: 'ghost', children: 'Editar' } }

export const Link: Story = { args: { variant: 'link', children: 'Ver todos los turnos' } }

/** Tamaños disponibles, uno al lado del otro (el default es `default`). */
export const Tamanos: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm">Chico</Button>
      <Button size="default">Default</Button>
      <Button size="lg">Grande</Button>
      <Button size="icon" variant="secondary" aria-label="Cerrar">
        <XIcon aria-hidden />
      </Button>
    </div>
  ),
}

/**
 * Los tipos del panel (rediseño de botones 2026-12-03): el verde lleva el ícono en un círculo
 * pegado al borde; el contorno, el rojo y WhatsApp llevan ícono y palabra; el de solo ícono es un
 * círculo gris. Todos miden 48 px en el teléfono y 40 px desde `md`.
 */
export const TiposDelPanel: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-3">
      <Button>
        <PlusIcon aria-hidden />
        Nueva cancha
      </Button>
      <Button variant="outline">
        <PencilSimpleIcon aria-hidden />
        Editar
      </Button>
      <Button variant="destructive">
        <ProhibitIcon aria-hidden />
        Cancelar reserva
      </Button>
      <Button variant="whatsapp">
        <WhatsappIcon aria-hidden />
        Avisarle por WhatsApp
      </Button>
      <div className="flex items-center gap-3">
        <Button variant="secondary" size="icon" aria-label="Día anterior">
          <CaretLeftIcon aria-hidden />
        </Button>
        <Button variant="link">Ajustar hora por hora</Button>
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const verde = canvas.getByRole('button', { name: 'Nueva cancha' })
    // El ícono va adelante: el botón se lo marca para pegar el círculo al borde.
    await expect(verde).toHaveAttribute('data-icon-start')
    for (const name of ['Nueva cancha', 'Editar', 'Cancelar reserva', 'Día anterior']) {
      const height = canvas.getByRole('button', { name }).getBoundingClientRect().height
      // 48 px en el teléfono, 40 px desde `md`: el viewport de la story decide cuál.
      await expect([40, 48]).toContain(Math.round(height))
    }
  },
}

/** El botón de antes, solo para lo que el dueño eligió dejar como estaba (Productos, Reposición). */
export const Clasico: Story = {
  render: () => (
    <button type="button" className={classicButtonClass('default')}>
      Registrar reposición
    </button>
  ),
}

/** `isLoading` deshabilita el botón y muestra el spinner branded (`TgBallSpinner`). */
export const Cargando: Story = {
  args: { isLoading: true, children: 'Guardando…' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const button = canvas.getByRole('button', { name: 'Guardando…' })
    await expect(button).toBeDisabled()
    await expect(button).toHaveAttribute('aria-disabled', 'true')
  },
}

export const Deshabilitado: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button')).toBeDisabled()
  },
}

/** Confirma que el click dispara el handler cuando el botón está habilitado. */
export const Interactivo: Story = {
  args: { children: 'Confirmar', onClick: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const button = canvas.getByRole('button', { name: 'Confirmar' })
    await userEvent.click(button)
    await expect(args.onClick).toHaveBeenCalledOnce()
  },
}

/**
 * Portal de vidrio (decisión 2026-11-13): las píldoras del portal sobre su luz y una foto. 52 px el
 * principal y 44 px el resto; el foco es un contorno verde de 2 px, sin la banda del `ring-offset`.
 * El panel no las usa.
 */
export const PortalPildoras: Story = {
  decorators: [withPortalGlass()],
  render: () => (
    <div className="flex max-w-md flex-wrap items-center gap-3">
      <Button variant="pill" size="pill">
        Reservar
      </Button>
      <Button variant="pill-glass" size="pill">
        Ver horarios
      </Button>
      <Button variant="pill-danger" size="pill-sm">
        Cancelar turno
      </Button>
      <Button variant="pill-link" size="pill-sm">
        <MapPinIcon aria-hidden />
        Cómo llegar
      </Button>
      <Button variant="pill-chip" size="pill-sm" aria-pressed>
        Fútbol 5
      </Button>
      <Button variant="pill-chip" size="pill-sm" aria-pressed={false}>
        Fútbol 7
      </Button>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const principal = canvas.getByRole('button', { name: 'Reservar' })
    await expect(Math.round(principal.getBoundingClientRect().height)).toBe(52)
    for (const name of ['Cancelar turno', 'Cómo llegar', 'Fútbol 5', 'Fútbol 7']) {
      const button = canvas.getByRole('button', { name })
      await expect(Math.round(button.getBoundingClientRect().height)).toBe(44)
    }
    // El chip elegido pasa al verde; el otro sigue en vidrio interior.
    const elegido = getComputedStyle(canvas.getByRole('button', { name: 'Fútbol 5' }))
    const otro = getComputedStyle(canvas.getByRole('button', { name: 'Fútbol 7' }))
    await expect(elegido.backgroundImage).toContain('gradient')
    await expect(otro.backgroundImage).toBe('none')
    await userEvent.tab()
    await expect(principal).toHaveFocus()
    await expect(getComputedStyle(principal).outlineStyle).toBe('solid')
    await expect(getComputedStyle(principal).outlineWidth).toBe('2px')
  },
}
