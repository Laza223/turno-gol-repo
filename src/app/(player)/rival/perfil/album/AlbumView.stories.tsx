import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import type { CardAlbum } from '@/modules/rival/card.types'
import type { PinBadgesAction } from '../../matchday-actions'
import { StadiumRoot } from '../../stadium/StadiumRoot'
import { AlbumView } from './AlbumView'

const album: CardAlbum = {
  face: null,
  pinned: ['hat_trick', 'figura', 'month'],
  badges: ['last_slot', 'scorer', 'debut', 'month', 'hat_trick', 'figura'],
  frame: 'leader',
  newFrame: null,
  progress: { played: 28, goals: 11, organized: 7, venues: 2, winRun: 2, clubGames: 3 },
}

const meta = {
  title: 'Player/Rival/Fase1/AlbumView',
  component: AlbumView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: { album, pinAction: fn<PinBadgesAction>(async () => ({ success: true as const })) },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof AlbumView>

export default meta
type Story = StoryObj<typeof meta>

/** Con 3 puestos, el cuarto no entra; sacando uno, sí. */
export const Album: Story = {
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement)
    await expect(c.getByText('6 de 12')).toBeVisible()
    await expect(c.getByText('Vas 2 de 3 complejos')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: /^Goleador/ }))
    await expect(c.getByRole('alert')).toHaveTextContent('Ya llevás 3')
    await expect(args.pinAction).not.toHaveBeenCalled()
    await userEvent.click(c.getByRole('button', { name: /^Triplete/ }))
    await waitFor(() => expect(args.pinAction).toHaveBeenCalledWith(['figura', 'month']))
    await expect(c.queryByRole('alert')).not.toBeInTheDocument()
  },
}

export const Vacio: Story = {
  args: {
    album: {
      ...album,
      pinned: [],
      badges: [],
      frame: null,
      progress: { played: 0, goals: 0, organized: 0, venues: 0, winRun: 0, clubGames: 0 },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('0 de 12')).toBeVisible()
    await expect(c.queryByRole('button')).not.toBeInTheDocument()
  },
}

/** Si no se guarda, vuelve a como estaba y lo dice. */
export const NoSeGuardo: Story = {
  args: {
    pinAction: fn<PinBadgesAction>(async () => ({
      success: false as const,
      error: 'No pudimos guardarlo. Probá de nuevo.',
    })),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: /^Figura/ }))
    await expect(await c.findByRole('alert')).toHaveTextContent('No pudimos guardarlo')
    await expect(c.getByRole('button', { name: /^Figura/ })).toHaveAttribute('aria-pressed', 'true')
  },
}
