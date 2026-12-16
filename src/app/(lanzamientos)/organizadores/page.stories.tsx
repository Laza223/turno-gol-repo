import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import LanzamientosLayout from '../layout'
import OrganizadoresPage, { metadata } from './page'

const meta = {
  title: 'Public/Organizadores',
  component: OrganizadoresPage,
  parameters: { layout: 'fullscreen', backgrounds: { disable: true } },
  decorators: [
    (Story) => (
      <LanzamientosLayout>
        <Story />
      </LanzamientosLayout>
    ),
  ],
} satisfies Meta<typeof OrganizadoresPage>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      '¿Organizás torneos de fútbol?',
    )
    await expect(canvas.getByRole('link', { name: 'Contanos qué torneo armás' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/wa\.me\/\d+\?text=/),
    )
    // Solo el anuncio: no nombra funciones.
    await expect(canvasElement.textContent).not.toMatch(/fixture|goleador|inscrip|tabla/i)
    await expect(metadata.robots).toMatchObject({ index: false })
  },
}
