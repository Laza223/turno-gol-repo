import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'
import { player } from '@/test/fixtures/player'
import { ConfiguracionView } from './ConfiguracionView'
import Loading from './loading'

const meta = {
  title: 'Player/Configuracion/LoadingSkeleton',
  component: Loading,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient min-h-dvh text-portal-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Loading>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

const base = player()

export const AlturaDelEsqueleto: Story = {
  render: () => (
    <>
      <div data-t="esqueleto">
        <Loading />
      </div>
      <div data-t="real">
        <ConfiguracionView
          profile={{
            firstName: base.firstName,
            lastName: base.lastName,
            phone: base.phone ?? '',
            preferredArea: 'Luján, Buenos Aires',
          }}
          email={base.email}
          favorites={[
            { id: 't1', slug: 'a', name: 'Complejo Fénix', city: 'Rosario' },
            { id: 't2', slug: 'b', name: 'Canchas del Sur', city: 'Funes' },
          ]}
          activity={{ played: 12, venues: 3, streakWeeks: 4 }}
          updateProfileAction={async () => ({ success: true as const })}
          signOutAction={async () => {}}
        />
      </div>
    </>
  ),
  play: async ({ canvasElement }) => {
    // Los cortes de línea dependen de la fuente web: medir antes de que cargue da 17-20 px de desvío.
    await canvasElement.ownerDocument.fonts.ready
    const esqueleto = canvasElement.querySelector('[data-t="esqueleto"]')!
    const real = canvasElement.querySelector('[data-t="real"]')!
    const tops = (root: Element) =>
      [...root.querySelectorAll(':scope .acct > *')].map(
        (b) => b.getBoundingClientRect().top - root.getBoundingClientRect().top,
      )
    const a = tops(esqueleto)
    const b = tops(real)
    // Portada, navegación y cuerpo del resumen.
    await expect(a).toHaveLength(3)
    await expect(b).toHaveLength(3)
    for (let i = 0; i < a.length; i++) {
      await expect(Math.abs(a[i]! - b[i]!), `bloque ${i + 1}`).toBeLessThanOrEqual(8)
    }
    await expect(
      Math.abs(esqueleto.getBoundingClientRect().height - real.getBoundingClientRect().height),
    ).toBeLessThanOrEqual(8)
  },
}
