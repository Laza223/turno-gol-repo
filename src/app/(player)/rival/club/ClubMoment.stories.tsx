import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { fn } from 'storybook/test'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { LOOK, NOW } from './club-fixtures'
import { ClubMoment } from './ClubMoment'

const meta = {
  title: 'Player/Rival/Fase1/ClubMoment',
  component: ClubMoment,
  parameters: { layout: 'fullscreen' },
  args: {
    name: 'Deportivo Potrero',
    look: LOOK,
    now: NOW,
    onClose: fn(),
    moment: {
      kind: 'founded',
      number: 10,
      createdAt: NOW,
      shareHref: 'http://localhost:3000/compartir',
    },
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof ClubMoment>

export default meta
type Story = StoryObj<typeof meta>

/** m1 */
export const Fundado: Story = {}
/** m2 */
export const Fichaje: Story = {
  args: { moment: { kind: 'signed', number: 7, nickname: 'Nico', members: 4 } },
}
/** m3 */
export const Oficial: Story = { args: { moment: { kind: 'official', members: 5 } } }
