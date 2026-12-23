import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import { InMemoryPersistenceProvider } from '@/hooks/use-persisted-flag'
import { encodePuzzle } from '@/modules/daily-player/daily-player.codec'
import { DailyPlayerGame } from './DailyPlayerGame'
import './jugador-del-dia.css'

const RECOBA = encodePuzzle({
  date: '2027-01-01',
  player: { word: 'RECOBA', name: 'Álvaro Recoba', country: 'Uruguay', worldCups: [2002] },
})

/**
 * El juego del día. El avance vive en memoria (`InMemoryPersistenceProvider`): cada story arranca
 * de cero y no deja nada en el navegador.
 */
const meta = {
  title: 'Public/JugadorDelDia',
  component: DailyPlayerGame,
  parameters: {
    layout: 'fullscreen',
    fetchMock: [{ match: '/api/public/jugador-del-dia', json: RECOBA }],
  },
  globals: { viewport: { value: 'mobile-primary', isRotated: false } },
  decorators: [
    (Story) => (
      <InMemoryPersistenceProvider>
        <div data-portal-glass className="jd portal-ambient text-portal-ink">
          <main>
            <Story />
          </main>
        </div>
      </InMemoryPersistenceProvider>
    ),
  ],
} satisfies Meta<typeof DailyPlayerGame>

export default meta
type Story = StoryObj<typeof meta>

async function tryWord(canvasElement: HTMLElement, word: string) {
  const canvas = within(canvasElement)
  for (const letter of word) {
    await userEvent.click(canvas.getByRole('button', { name: new RegExp(`^${letter}(,|$)`) }))
  }
  await userEvent.click(canvas.getByRole('button', { name: 'Probar' }))
}

/** Dos intentos: aparece la selección, y todavía no los Mundiales. */
export const Jugando: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText(/Intento 1, de 6 letras/)).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: 'Probar' }))
    await expect(canvas.getByText('Te faltan 6 letras.')).toBeVisible()
    await tryWord(canvasElement, 'OKOCHA')
    await expect(canvas.queryByText(/^Pista/)).toBeNull()
    await tryWord(canvasElement, 'CAMPOS')
    await expect(canvas.getByText('Pista · Uruguay')).toBeVisible()
    // La región que anuncia el intento está montada desde antes y cambia de texto.
    await expect(canvas.getAllByRole('status')[0]).toHaveTextContent(/^Intento 2\. C /)
    await expect(canvas.getByRole('button', { name: 'O, está en otro lugar' })).toBeVisible()
  },
}

export const LoSaco: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByText(/Intento 1, de 6 letras/)
    await tryWord(canvasElement, 'REBROV')
    await tryWord(canvasElement, 'RECOBA')
    const title = await canvas.findByRole('heading', { name: '¡Lo sacaste en 2!' })
    await expect(title).toHaveFocus()
    await expect(canvas.getByText('Álvaro Recoba')).toBeInTheDocument()
    await expect(canvas.getByRole('link', { name: 'Buscar canchas' })).toHaveAttribute(
      'href',
      '/explorar',
    )
    await expect(canvas.queryByRole('group', { name: 'Teclado' })).toBeNull()
  },
}

export const NoSalio: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByText(/Intento 1, de 6 letras/)
    for (let i = 0; i < 6; i++) await tryWord(canvasElement, 'OKOCHA')
    await expect(await canvas.findByRole('heading', { name: 'Esta vez no salió' })).toBeVisible()
    await expect(canvas.getByText('Uruguay · Mundial 2002')).toBeInTheDocument()
  },
}

/** Sin conexión: se dice qué pasó y se puede probar de nuevo. */
export const SinConexion: Story = {
  parameters: {
    fetchMock: [{ match: '/api/public/jugador-del-dia', json: { error: 'boom' }, status: 500 }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole('alert')).toHaveTextContent('No pudimos cargar')
    await expect(canvas.getByRole('button', { name: 'Probar de nuevo' })).toBeVisible()
  },
}
