import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, within } from 'storybook/test'
import type { Home, HomeFijo, HomeMatch } from '@/modules/rival/hoy.types'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { HoyView } from './HoyView'

const NOW = new Date('2026-12-15T15:00:00Z') // martes 15 dic, 12:00 ART
const art = (day: number, time: string) =>
  new Date(`2026-12-${String(day).padStart(2, '0')}T${time}:00-03:00`)

const match: HomeMatch = {
  code: 'K7M2PQRSTVWX',
  fijoId: '00000000-0000-4000-8000-000000000001',
  fijoName: 'Los del martes',
  nameIsCustom: true,
  tenantName: 'Complejo Norte',
  courtName: 'Cancha 2',
  format: 5,
  startsAt: art(15, '21:00'),
  maxStarters: 10,
  startersCount: 8,
  goalkeepersCount: 1,
  myStatus: null,
  myTeam: null,
  bookingState: 'verified',
  moved: false,
}

const fijo: HomeFijo = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Los del martes',
  nameIsCustom: true,
  weekday: 2,
  localTime: '21:00',
  tenantName: 'Complejo Norte',
  unarmedAt: null,
  rank: 2,
  points: 23,
  dates: 12,
}

const empty: Home = {
  matches: [],
  canceled: [],
  pendingResult: null,
  booking: null,
  fijos: [],
}
const ok = { success: true as const }

const meta = {
  title: 'Player/Rival/Fase1/HoyView',
  component: HoyView,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    home: { ...empty, matches: [match], fijos: [fijo] },
    board: [],
    now: NOW,
    myName: 'Nico',
    joinAction: fn(async () => ({
      ...ok,
      outcome: 'joined' as const,
      askProfile: false,
      status: 'starter' as const,
      completedQuota: false,
    })),
    acceptCardAndJoinAction: fn(async () => ({
      ...ok,
      outcome: 'joined' as const,
      askProfile: false,
      status: 'starter' as const,
      completedQuota: false,
    })),
    acceptCardAction: fn(async () => ok),
    setProfileAction: fn(async () => ok),
    skipProfileAction: fn(async () => ok),
    requestVenueAction: fn(async () => ok),
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof HoyView>

export default meta
type Story = StoryObj<typeof meta>

export const PartidoDeHoy: Story = {
  args: {
    home: {
      ...empty,
      matches: [match, { ...match, code: 'K7M2PQRSTVWY', startsAt: art(24, '20:00') }],
      pendingResult: {
        code: 'K7M2PQRSTVWZ',
        fijoName: 'Los del martes',
        tenantName: 'Complejo Norte',
        startsAt: art(8, '21:00'),
      },
      fijos: [fijo],
    },
  },
  play: async ({ args, canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Hoy 21:00' })).toBeVisible()
    await expect(c.getByText('Faltan 2')).toBeVisible()
    await expect(c.getByRole('link', { name: 'Cargar' })).toBeVisible()
    await expect(c.getByText('23 puntos en 12 fechas')).toBeVisible()
    await userEvent.click(c.getByRole('button', { name: 'Voy' }))
    await expect(args.joinAction).toHaveBeenCalledWith('K7M2PQRSTVWX', 'field')
  },
}

export const TurnoReservadoSinPartido: Story = {
  args: {
    home: {
      ...empty,
      booking: {
        bookingId: '00000000-0000-4000-8000-000000000009',
        startsAt: art(18, '22:00'),
        tenantName: 'Complejo Norte',
        courtName: 'Cancha 1',
        format: 5,
      },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('link', { name: 'Armar partido' })).toHaveAttribute(
      'href',
      '/rival/armar?reserva=00000000-0000-4000-8000-000000000009',
    )
  },
}

export const FijoSinArmar: Story = {
  args: { home: { ...empty, fijos: [{ ...fijo, unarmedAt: art(22, '21:00') }] } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('heading', { name: 'Falta armar el martes 22' }),
    ).toBeVisible()
  },
}

export const TurnoCancelado: Story = {
  args: { home: { ...empty, matches: [{ ...match, bookingState: 'lost' }] } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: /Turno cancelado/ })).toBeVisible()
    await expect(c.queryByText(/Faltan/)).not.toBeInTheDocument()
  },
}

/** Ya dije "Voy" y todavía falta gente: la tarjeta lo dice donde estaban los botones. */
export const YaVoy: Story = {
  args: {
    home: { ...empty, matches: [{ ...match, myStatus: 'starter', bookingState: 'unlinked' }] },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Vas de titular')).toBeVisible()
    await expect(c.getByText('Sin turno reservado')).toBeVisible()
    await expect(c.queryByRole('button', { name: 'Voy' })).not.toBeInTheDocument()
  },
}

/** Se está jugando: no se va de Hoy hasta que termina. Lo demás queda en "Después". */
export const SeEstaJugando: Story = {
  args: {
    now: art(15, '21:05'),
    home: {
      ...empty,
      matches: [{ ...match, myStatus: 'starter', myTeam: 'bib', playing: true }],
      booking: {
        bookingId: '00000000-0000-4000-8000-000000000009',
        startsAt: art(18, '22:00'),
        tenantName: 'Complejo Norte',
        courtName: 'Cancha 1',
        format: 5,
      },
      fijos: [{ ...fijo, unarmedAt: art(22, '21:00') }],
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Se está jugando')).toBeVisible()
    await expect(c.getByText('Turno reservado · Falta armar el partido')).toBeVisible()
    await expect(c.getByText('Falta armar la fecha')).toBeVisible()
  },
}

/** Lo canceló quien lo armó: se avisa hasta la hora. */
export const PartidoCancelado: Story = {
  args: {
    home: {
      ...empty,
      canceled: [
        {
          code: 'K7M2PQRSTVWX',
          startsAt: art(15, '21:00'),
          tenantName: 'Complejo Norte',
          fijoName: 'Los del martes',
          nameIsCustom: true,
        },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Se canceló el partido')).toBeVisible()
  },
}

export const SinNada: Story = {
  args: { home: empty },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Todavía no tenés partidos' })).toBeVisible()
  },
}

export const PediTuCancha: Story = {
  args: { home: empty },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Decinos cuál es' }))
    const sheet = within(await screen.findByRole('dialog'))
    await userEvent.type(sheet.getByLabelText('Complejo'), 'La Redonda')
    await userEvent.type(sheet.getByLabelText('Localidad'), 'Luján')
    await userEvent.click(sheet.getByRole('button', { name: 'Enviar pedido' }))
    await expect(args.requestVenueAction).toHaveBeenCalledWith({
      venueName: 'La Redonda',
      city: 'Luján',
      instagram: '',
      frequency: 'weekly',
    })
    await expect(await screen.findByRole('heading', { name: 'Pedido enviado' })).toBeVisible()
  },
}

const DP = {
  name: 'Deportivo Potrero',
  look: { initials: 'DP', shield: 'swiss', pattern: 'sash', colorA: 'blue', colorB: 'yellow' },
} as const
const LB = {
  name: 'Los Bravos',
  look: { initials: 'LB', shield: 'modern', pattern: 'stripes', colorA: 'red', colorB: 'white' },
} as const

/** Solo tengo un partido de club: es la tarjeta principal, no el vacío. */
export const SoloPartidoDeClub: Story = {
  args: {
    home: empty,
    club: [
      {
        kind: 'match',
        code: 'K7M2PQRSTVWY',
        startsAt: art(18, '22:00'),
        tenantName: 'Complejo Norte',
        home: DP,
        away: LB,
        bookingState: 'verified',
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText(/Deportivo Potrero vs Los Bravos/)).toBeVisible()
    await expect(c.queryByText('Todavía no tenés partidos')).not.toBeInTheDocument()
  },
}

/** Capitán: un resultado del club para confirmar y el próximo partido del club. */
export const PartidoDeClub: Story = {
  args: {
    home: { ...empty, matches: [match] },
    club: [
      {
        kind: 'confirm',
        code: 'K7M2PQRSTVWX',
        startsAt: art(14, '21:00'),
        tenantName: 'Complejo Norte',
        home: DP,
        away: LB,
        bookingState: 'verified',
      },
      {
        kind: 'match',
        code: 'K7M2PQRSTVWY',
        startsAt: art(18, '22:00'),
        tenantName: 'Complejo Norte',
        home: DP,
        away: null,
        bookingState: 'verified',
      },
      {
        kind: 'match',
        code: 'K7M2PQRSTVWZ',
        startsAt: art(19, '21:00'),
        tenantName: 'Complejo Norte',
        home: DP,
        away: LB,
        bookingState: 'lost',
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Confirmá el resultado del club')).toBeVisible()
    await expect(c.getByRole('heading', { name: 'Partidos de club' })).toBeVisible()
    // El complejo canceló la reserva: sigue en la lista, con el aviso (y uno solo).
    await expect(c.getByText('Turno cancelado')).toBeVisible()
  },
}
