import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import type { FijoListItem } from '@/modules/rival/fijo.types'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { FijoListView } from './FijoListView'

const fijo: FijoListItem = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Los del martes',
  nameIsCustom: true,
  weekday: 2,
  localTime: '21:00',
  tenantName: 'Complejo Norte',
  nextStartsAt: new Date('2026-12-23T00:00:00Z'),
  myStatus: 'starter',
}

const meta = {
  title: 'Player/Rival/Fase1/FijoListView',
  component: FijoListView,
  parameters: { layout: 'fullscreen' },
  args: {
    now: new Date('2026-12-16T15:00:00Z'),
    canArm: true,
    myName: 'Nico',
    fijos: [
      fijo,
      {
        ...fijo,
        id: '00000000-0000-4000-8000-000000000002',
        name: 'Jueves 20:00',
        nameIsCustom: false,
        weekday: 4,
        localTime: '20:00',
        nextStartsAt: null,
        myStatus: null,
      },
    ],
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof FijoListView>

export default meta
type Story = StoryObj<typeof meta>

export const DosGrupos: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByText('Vas el martes 22')).toBeVisible()
    await expect(c.getByText('Falta armar el jueves 17')).toBeVisible()
  },
}

export const SinFijos: Story = {
  args: { fijos: [], canArm: false },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await expect(c.getByRole('heading', { name: 'Todavía no estás en un Fijo' })).toBeVisible()
    await expect(c.queryByRole('link', { name: 'Armar partido' })).not.toBeInTheDocument()
  },
}

/** Recién salió de un grupo: queda confirmado. */
export const RecienSalio: Story = {
  args: { justLeft: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Listo, saliste del grupo.')).toBeVisible()
  },
}
