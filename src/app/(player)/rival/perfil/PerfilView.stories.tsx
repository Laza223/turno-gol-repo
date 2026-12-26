import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import type { PlayerCard } from '@/modules/rival/card.types'
import type {
  AcceptCardAction,
  CardSeenAction,
  EditCardAction,
  SetCardFaceAction,
  SetProfileAction,
} from '../matchday-actions'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { PerfilView } from './PerfilView'

// Personas y clubes inventados. La foto es un dibujo.
const PHOTO =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#2c7f6c"/><circle cx="50" cy="42" r="20" fill="#cf9470"/><ellipse cx="50" cy="100" rx="40" ry="28" fill="#fff"/></svg>',
  )

const card: PlayerCard = {
  nickname: 'Nico',
  termsVersion: 'x',
  position: 'forward',
  photoUrl: PHOTO,
  questionnaireDone: true,
  played: 14,
  wins: 9,
  goals: 11,
  figuras: 3,
  weeks: 6,
  club: {
    name: 'Deportivo Potrero',
    number: 10,
    look: { initials: 'DP', shield: 'swiss', pattern: 'sash', colorA: 'blue', colorB: 'yellow' },
  },
  album: {
    face: null,
    pinned: ['hat_trick', 'figura', 'month'],
    badges: ['last_slot', 'scorer', 'debut', 'month', 'hat_trick', 'figura'],
    frame: 'leader',
    newFrame: null,
    progress: { played: 28, goals: 11, organized: 7, venues: 2, winRun: 2, clubGames: 3 },
  },
}
const sinPartidos: PlayerCard = {
  ...card,
  photoUrl: null,
  club: null,
  played: 0,
  wins: 0,
  goals: 0,
  figuras: 0,
  weeks: 0,
  album: {
    face: null,
    pinned: [],
    badges: [],
    frame: null,
    newFrame: null,
    progress: { played: 0, goals: 0, organized: 0, venues: 0, winRun: 0, clubGames: 0 },
  },
}

const meta = {
  title: 'Player/Rival/Fase1/PerfilView',
  component: PerfilView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    card,
    nicknameDefault: 'Nico',
    outdatedTerms: false,
    canArm: true,
    acceptCardAction: fn<AcceptCardAction>(async () => ({ success: true as const })),
    editCardAction: fn<EditCardAction>(async () => ({ success: true as const })),
    setProfileAction: fn<SetProfileAction>(async () => ({ success: true as const })),
    setFaceAction: fn<SetCardFaceAction>(async () => ({ success: true as const })),
    seenAction: fn<CardSeenAction>(async () => ({ success: true as const })),
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof PerfilView>

export default meta
type Story = StoryObj<typeof meta>

/** Las hojas se dibujan en un portal, fuera del canvas. */
const page = () => within(document.body)

export const ConTuCarta: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    const face = within(c.getByRole('region', { name: 'Tu Carta' }))
    await expect(face.getByText('Referente')).toBeVisible()
    await expect(face.getByText('Deportivo Potrero')).toBeVisible()
    await expect(face.getAllByRole('listitem')).toHaveLength(3)
    await expect(c.getByText('Llevás 28 de 50 partidos para Ídolo')).toBeVisible()
    await expect(c.getByRole('link', { name: /Tu álbum 6 de 12/ })).toHaveAttribute(
      'href',
      '/rival/perfil/album',
    )
    await expect(c.getByRole('link', { name: 'Cuenta' })).toHaveAttribute('href', '/configuracion')
    // El dorso no se ve hasta tocarla (en Safari se encimaba, espejado).
    await expect(face.getByText('Semanas seguidas')).not.toBeVisible()
    // La división no se muestra, y sin nadie bloqueado no hay fila.
    await expect(canvasElement.textContent).not.toMatch(/divisi|Metro|bloquead/i)
  },
}

/** Tocarla la da vuelta: los números de los últimos 12 meses y "Qué cuenta". */
export const Dorso: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', { name: 'Ver tus números' }))
    const face = within(c.getByRole('region', { name: 'Tu Carta' }))
    for (const label of ['Partidos', 'Ganados', 'Goles', 'Figura', 'Semanas seguidas']) {
      await waitFor(() => expect(face.getByText(label)).toBeVisible())
    }
    await expect(c.getByRole('button', { name: 'Qué cuenta' })).toBeVisible()
    await expect(c.getByRole('button', { name: 'Ver el frente de tu Carta' })).toBeVisible()
  },
}

export const TuMarco: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Llevás 28 de 50/ }))
    await expect(await page().findByText('El tuyo')).toBeVisible()
    await expect(page().getAllByText('Ganado')).toHaveLength(2)
    await expect(page().getByText('Faltan 72')).toBeVisible()
  },
}

export const ElegirCara: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Cambiar tu cara' }))
    await expect(await page().findByRole('button', { name: 'Usar esta cara' })).toBeDisabled()
    await userEvent.click(page().getByRole('button', { name: 'Con vincha' }))
    await userEvent.click(page().getByRole('button', { name: 'Usar esta cara' }))
    await waitFor(() => expect(args.setFaceAction).toHaveBeenCalledWith('headband'))
  },
}

/** Con cara dibujada y foto cargada: se puede volver a la foto. */
export const ConCara: Story = {
  args: { card: { ...card, album: { ...card.album, face: 'headband' } } },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Cambiar tu cara' }))
    await userEvent.click(await page().findByRole('button', { name: 'Usar mi foto' }))
    await waitFor(() => expect(args.setFaceAction).toHaveBeenCalledWith(null))
  },
}

/** El festejo sale una vez y se anota al cerrarlo. */
export const SubisteDeMarco: Story = {
  args: {
    card: {
      ...card,
      album: { ...card.album, face: 'headband', frame: 'idol', newFrame: 'idol' },
    },
  },
  play: async ({ args }) => {
    const moment = within(await page().findByRole('dialog', { name: '¡Sos Ídolo!' }))
    await expect(
      moment.getByText('Llegaste a 50 partidos. Ganaste el marco de oro.'),
    ).toBeInTheDocument()
    await userEvent.click(moment.getByRole('button', { name: 'Ahora no' }))
    await waitFor(() => expect(args.seenAction).toHaveBeenCalledOnce())
    await expect(page().queryByRole('dialog')).not.toBeInTheDocument()
    await expect(page().getByRole('button', { name: 'Ver tus números' })).toHaveFocus()
  },
}

export const RecienEmpezando: Story = {
  args: {
    card: {
      ...sinPartidos,
      played: 2,
      wins: 1,
      weeks: 1,
      album: {
        ...sinPartidos.album,
        frame: 'debut',
        badges: ['debut'],
        progress: { ...sinPartidos.album.progress, played: 2, winRun: 1, venues: 1 },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Agente libre')).toBeVisible()
    await expect(c.queryByText('Figura')).not.toBeInTheDocument()
    await expect(c.queryByText(/Semanas/)).not.toBeInTheDocument()
    await expect(c.getByText('Llevás 2 de 10 partidos para Titular')).toBeVisible()
  },
}

export const SinPartidos: Story = {
  args: { card: sinPartidos },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Jugá 1 partido con turno reservado y sos Debutante')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Ver tus números' }))
    await expect(
      c.getByText('Se llena con los partidos que juegues con turno reservado.'),
    ).toBeInTheDocument()
    await expect(c.getByRole('link', { name: 'Armar partido' })).toHaveAttribute(
      'href',
      '/rival/armar',
    )
    await expect(c.queryByRole('button', { name: /Compartir/ })).not.toBeInTheDocument()
  },
}

/** Suspendido: no se ofrece armar, que no puede. */
export const SinPartidosSuspendido: Story = {
  args: { card: sinPartidos, suspended: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('link', { name: 'Reservar cancha' })).toBeVisible()
    await expect(c.queryByRole('link', { name: 'Armar partido' })).not.toBeInTheDocument()
  },
}

export const SinPartidosFueraDeLaLista: Story = {
  args: { card: sinPartidos, canArm: false },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', { name: 'Reservar cancha' }),
    ).toHaveAttribute('href', '/explorar')
  },
}

export const TextosLargos: Story = {
  args: {
    card: {
      ...card,
      nickname: 'MWMWMWMWMWMWMWMWMW',
      photoUrl: null,
      position: null,
      club: { ...card.club!, name: 'Asociación de Fomento', number: 99 },
    },
  },
  play: async ({ canvasElement }) => {
    const face = within(canvasElement).getByRole('region', { name: 'Tu Carta' })
    const name = face.querySelector('.rk-name')!
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth)
    await expect(within(face).getByText('· 99')).toBeVisible()
  },
}

export const QueCuenta: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Ver tus números' }))
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Qué cuenta' }))
    await expect(
      await page().findByText('Entre clubes, cuenta solo el resultado oficial.'),
    ).toBeInTheDocument()
  },
}

export const Editar: Story = {
  args: { card: { ...card, questionnaireDone: false } },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Editar apodo y puesto' }),
    )
    const input = await page().findByLabelText('Apodo')
    await userEvent.clear(input)
    await userEvent.type(input, 'Tano')
    await userEvent.click(page().getByRole('button', { name: 'Arquero' }))
    await expect(page().getByRole('button', { name: /Contestar las preguntas/ })).toBeVisible()
    await userEvent.click(page().getByRole('button', { name: 'Guardar' }))
    await waitFor(() =>
      expect(args.editCardAction).toHaveBeenCalledWith({
        nickname: 'Tano',
        position: 'goalkeeper',
      }),
    )
  },
}

export const ApodoRechazado: Story = {
  args: {
    editCardAction: fn<EditCardAction>(async () => ({
      success: false as const,
      error: 'Ese apodo no se puede usar. Probá con otro.',
    })),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Editar apodo y puesto' }),
    )
    await userEvent.click(await page().findByRole('button', { name: 'Guardar' }))
    await expect(await page().findByRole('alert')).toHaveTextContent('Ese apodo no se puede usar')
  },
}

/** Con las reglas viejas se mira, pero compartir y editar piden aceptar primero. */
export const ReglasViejas: Story = {
  args: { outdatedTerms: true },
  play: async ({ canvasElement }) => {
    await expect(
      await page().findByRole('heading', { name: 'Cambiaron las reglas de RIVAL' }),
    ).toBeInTheDocument()
    await userEvent.click(page().getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(page().queryByRole('dialog')).not.toBeInTheDocument())
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Compartir mi Carta' }))
    await expect(
      await page().findByRole('heading', { name: 'Cambiaron las reglas de RIVAL' }),
    ).toBeInTheDocument()
  },
}

export const SinApodoTodavia: Story = {
  args: { card: null },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Editar apodo y puesto' }),
    )
    await userEvent.click(await page().findByRole('button', { name: 'Seguir' }))
    await waitFor(() => expect(args.acceptCardAction).toHaveBeenCalledWith('Nico'))
  },
}
