import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import SiteFooter from './SiteFooter'
import { PortalSessionProvider } from './PortalSessionProvider'
import {
  CONTACT_EMAIL,
  CONTACT_INSTAGRAM_HANDLE,
  CONTACT_WHATSAPP_DISPLAY,
  contactInstagramUrl,
  contactMailtoUrl,
  contactWhatsappUrl,
} from '@/lib/contact'

const meta = {
  title: 'Player/SiteFooter',
  component: SiteFooter,
  args: { business: false },
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient relative isolate flow-root">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SiteFooter>

export default meta
type Story = StoryObj<{ business?: boolean }>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    for (const title of ['Jugadores', 'Complejos', 'Contacto']) {
      await expect(canvas.getByRole('heading', { name: title })).toBeVisible()
    }
    for (const [name, href] of [
      ['Buscar canchas', '/explorar'],
      ['Mis reservas', '/mis-reservas'],
      ['Sumá tu complejo', '/para-complejos'],
      ['Precios', '/precios'],
      ['Blog', '/blog'],
      ['Términos', '/terminos'],
      ['Privacidad', '/privacidad'],
      ['Volver arriba', '#top'],
    ] as const) {
      await expect(canvas.getByRole('link', { name })).toHaveAttribute('href', href)
    }
    await expect(canvas.queryByRole('link', { name: 'Partidos abiertos' })).toBeNull()
    const links = canvas.getAllByRole('link')
    await expect(
      links.filter((link) => link.getAttribute('href') === contactWhatsappUrl()),
    ).toHaveLength(1)
    for (const link of links) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
      await expect(link.getBoundingClientRect().width).toBeGreaterThanOrEqual(44)
    }
    await expect(
      canvas.getByRole('link', { name: `WhatsApp ${CONTACT_WHATSAPP_DISPLAY}` }),
    ).toHaveAttribute('href', contactWhatsappUrl())
    await expect(
      canvas.getByRole('link', { name: `Instagram @${CONTACT_INSTAGRAM_HANDLE}` }),
    ).toHaveAttribute('href', contactInstagramUrl())
    await expect(canvas.getByRole('link', { name: `Mail ${CONTACT_EMAIL}` })).toHaveAttribute(
      'href',
      contactMailtoUrl(),
    )
  },
}

export const ConRival: Story = {
  decorators: [
    (Story) => (
      <PortalSessionProvider
        initialValue={{
          session: null,
          favoriteTenantIds: new Set(),
          staffPanelPath: null,
          rivalEnabled: true,
        }}
      >
        <Story />
      </PortalSessionProvider>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('link', { name: 'Partidos abiertos' })).toHaveAttribute(
      'href',
      '/rival',
    )
  },
}

export const ConSesionDeComplejo: Story = {
  decorators: [
    (Story) => (
      <PortalSessionProvider
        initialValue={{ session: null, favoriteTenantIds: new Set(), staffPanelPath: '/dashboard' }}
      >
        <Story />
      </PortalSessionProvider>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('link', { name: 'Mis reservas' })).toBeNull()
    await expect(canvas.getByRole('link', { name: 'Buscar canchas' })).toBeVisible()
  },
}

export const Celu: Story = {
  globals: { viewport: { value: 'mobile-primary', isRotated: false } },
  play: async ({ canvasElement }) => {
    const doc = canvasElement.ownerDocument.documentElement
    await expect(doc.scrollWidth).toBeLessThanOrEqual(window.innerWidth)
  },
}
