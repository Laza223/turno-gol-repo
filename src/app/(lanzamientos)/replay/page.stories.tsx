import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import LanzamientosLayout from '../layout'
import ReplayPage, { metadata } from './page'

const meta = {
  title: 'Public/Replay',
  component: ReplayPage,
  parameters: { layout: 'fullscreen', backgrounds: { disable: true } },
  decorators: [
    (Story) => (
      <LanzamientosLayout>
        <Story />
      </LanzamientosLayout>
    ),
  ],
} satisfies Meta<typeof ReplayPage>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Hay goles que merecen verse más de una vez.',
    )
    // Sin número: el jugador elige a qué complejo mandárselo.
    const ctas = canvas.getAllByRole('link', { name: 'Pedilo en tu complejo' })
    await expect(ctas).toHaveLength(2)
    for (const cta of ctas) {
      const href = cta.getAttribute('href') ?? ''
      await expect(href).toMatch(/^https:\/\/wa\.me\/\?text=/)
      await expect(decodeURIComponent(href)).toContain('/replay')
      await expect(decodeURIComponent(href)).not.toMatch(/\bcam\b/i)
    }
    // El jugador nunca lee el nombre que compra el complejo.
    const readable = [
      canvasElement.textContent,
      ...[...canvasElement.querySelectorAll('[alt], [aria-label], [title]')].flatMap((el) => [
        el.getAttribute('alt'),
        el.getAttribute('aria-label'),
        el.getAttribute('title'),
      ]),
      JSON.stringify(metadata.title),
      metadata.description,
    ].join(' ')
    await expect(readable).not.toMatch(/\bcam\b/i)
    await expect(metadata.robots).toMatchObject({ index: false })
  },
}
