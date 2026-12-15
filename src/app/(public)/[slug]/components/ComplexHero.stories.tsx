import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import { PortalSessionProvider } from '@/components/site/PortalSessionProvider'
import { publicTenant } from '@/test/fixtures/public'
import ComplexHero from './ComplexHero'

/** Cabecera de la ficha, a 390 px. El reloj congelado es sábado 15:30 ART: el complejo está abierto. */
const meta = {
  title: 'Player/TenantProfile/ComplexHero',
  component: ComplexHero,
  parameters: { layout: 'fullscreen' },
  args: {
    tenant: publicTenant({ coverUrl: '/bg-hero-desktop.png' }),
    courtCount: 5,
    formats: [5, 7],
    avgRating: 4.6,
    reviewCount: 18,
  },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient text-portal-ink">
        <div className="relative mx-auto max-w-[414px] px-4 pt-20 pb-4">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof ComplexHero>

export default meta
type Story = StoryObj<typeof meta>

export const ConPortada: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 1, name: 'Complejo Fénix' })).toBeVisible()
    // La portada es decorativa (el nombre ya está en el h1): fondo con alt vacío.
    await expect(canvasElement.querySelector('.fr-bg img')).not.toBeNull()
    await expect(await canvas.findByText('Abierto · hasta las 00:00')).toBeVisible()
    // Los datos son una línea apagada, no chips que parezcan botones; y no hay chip de horario.
    await expect(canvas.getByText('5 canchas · Fútbol 5 y 7')).toBeVisible()
    await expect(canvas.queryByText(/^Hasta /)).not.toBeInTheDocument()
    // Todo el renglón de la dirección es el "Cómo llegar".
    await expect(canvas.getByRole('link', { name: /Cómo llegar/ })).toHaveAttribute(
      'href',
      expect.stringContaining('google.com/maps'),
    )
    // WhatsApp y guardar: solo ícono, de 44×44, con nombre accesible y en el mismo renglón.
    const whatsapp = canvas.getByRole('link', { name: 'WhatsApp' }).getBoundingClientRect()
    const favorite = canvas
      .getByRole('button', { name: 'Guardar en favoritos' })
      .getBoundingClientRect()
    for (const box of [whatsapp, favorite]) {
      await expect(box.width).toBeGreaterThanOrEqual(44)
      await expect(box.height).toBeGreaterThanOrEqual(44)
    }
    await expect(Math.abs(whatsapp.top - favorite.top)).toBeLessThanOrEqual(1)
    await expect(canvas.queryByRole('button', { name: 'Compartir' })).not.toBeInTheDocument()
  },
}

export const SinPortada: Story = {
  args: { tenant: publicTenant({ coverUrl: null }) },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.fr-bg')).toBeNull()
  },
}

/** Pasados ~28 caracteres el nombre baja a 24 px; lo que no entra en dos líneas se corta, sin desbordar. */
export const NombreLargo: Story = {
  args: {
    tenant: publicTenant({
      name: 'Complejo Deportivo Club Atlético y Social Los Amigos del Barrio Norte de Villa Ballester',
      coverUrl: '/bg-hero-desktop.png',
    }),
  },
  play: async ({ canvasElement }) => {
    // Nombre largo: baja a 24 px y se corta en la segunda línea.
    const h1 = within(canvasElement).getByRole('heading', { level: 1 })
    const style = getComputedStyle(h1)
    await expect(style.fontSize).toBe('24px')
    await expect(style.webkitLineClamp).toBe('2')
    await expect(h1.getBoundingClientRect().height).toBeLessThanOrEqual(2 * 32 + 1)
  },
}

/** Complejo guardado: el corazón conserva su rojo (claro y oscuro); WhatsApp sigue neutro. */
export const Guardado: Story = {
  decorators: [
    (Story, { args }) => (
      <PortalSessionProvider
        initialValue={{
          session: null,
          favoriteTenantIds: new Set([args.tenant.id]),
          staffPanelPath: null,
        }}
      >
        <Story />
      </PortalSessionProvider>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const saved = canvas.getByRole('button', { name: 'Quitar de favoritos' })
    await expect(saved).toHaveAttribute('aria-pressed', 'true')
    await expect(getComputedStyle(saved).color).not.toBe(
      getComputedStyle(canvas.getByRole('link', { name: 'WhatsApp' })).color,
    )
  },
}

/** Sin un número que sirva para WhatsApp queda "Llamar". */
export const SinWhatsapp: Story = {
  args: { tenant: publicTenant({ whatsapp: null, phone: '4567-8900' }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('link', { name: 'WhatsApp' })).not.toBeInTheDocument()
    await expect(canvas.getByRole('link', { name: 'Llamar' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^tel:/),
    )
  },
}

/** Una dirección y una localidad largas se leen enteras en un celular de 360 px, sin salirse. */
export const DireccionLarga: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-[328px]">
        <Story />
      </div>
    ),
  ],
  args: {
    tenant: publicTenant({
      address: 'Avenida Presidente Juan Domingo Perón 4820 esquina Ingeniero Huergo',
      city: 'San Fernando del Valle de Catamarca',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const link = canvas.getByRole('link', { name: /Cómo llegar/ })
    const street = canvas.getByText(/^Avenida Presidente/)
    // Nada se sale de la tarjeta: ni el renglón de la dirección ni los íconos.
    const cardRight = canvasElement.querySelector('header')!.getBoundingClientRect().right
    for (const item of [link, canvas.getByRole('button', { name: 'Guardar en favoritos' })]) {
      await expect(item.getBoundingClientRect().right).toBeLessThanOrEqual(cardRight)
    }
    // Las dos, completas: bajan de renglón sin cortarse.
    for (const line of [street, canvas.getByText(/^San Fernando/)]) {
      await expect(line.scrollHeight).toBeLessThanOrEqual(line.clientHeight)
      await expect(line.getBoundingClientRect().height).toBeGreaterThan(21)
    }
    await expect(canvas.getByText('Cómo llegar')).toBeVisible()
  },
}

/** Sin dirección escrita ni punto marcado queda la ciudad, sin "Cómo llegar". */
export const SinDireccion: Story = {
  args: { tenant: publicTenant({ address: '', latitude: null, longitude: null }) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByRole('link', { name: /Cómo llegar/ }),
    ).not.toBeInTheDocument()
  },
}

/** Sin reseñas no hay calificación; con una sola cancha y un formato, la línea lo dice en singular. */
export const SinResenasUnaCancha: Story = {
  args: { avgRating: 0, reviewCount: 0, courtCount: 1, formats: [5] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('img', { name: /de 5 estrellas/ })).not.toBeInTheDocument()
    await expect(canvas.getByText('1 cancha · Fútbol 5')).toBeVisible()
  },
}
