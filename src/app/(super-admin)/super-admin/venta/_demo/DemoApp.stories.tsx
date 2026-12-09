import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import type { DemoConfig } from '@/modules/sales-demo/demo.types'
import { DemoApp } from './DemoApp'

/**
 * La demo de venta en memoria, como la ve el que vende en su celular (390 px).
 * Para verla en la compu sin abrir el super admin. El reloj de Storybook está
 * congelado el sábado 14-mar-2026 15:30 ART: la noche de ejemplo se arma
 * alrededor de esa hora.
 */
const hours = { open: '08:00', close: '00:00' }
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const pricing = {
  rules: [
    { days: DAYS, from: '08:00', to: '18:00', price: 4_000_000 },
    { days: DAYS, from: '18:00', to: '00:00', price: 5_000_000 },
  ],
}

const config: DemoConfig = {
  name: 'Complejo La Fénix',
  slug: 'borrador-demo',
  address: 'Av. Siempre Viva 742',
  city: 'Rosario',
  province: 'Santa Fe',
  openingHours: {
    mon: hours,
    tue: hours,
    wed: hours,
    thu: hours,
    fri: hours,
    sat: hours,
    sun: hours,
  },
  closesNextDay: false,
  courts: [
    { id: 'c0000000-0000-4000-8000-000000000001', name: 'Cancha 1', format: 5, pricing },
    { id: 'c0000000-0000-4000-8000-000000000002', name: 'Cancha 2', format: 5, pricing },
    { id: 'c0000000-0000-4000-8000-000000000003', name: 'Cancha 3', format: 7, pricing },
  ],
  canteenEnabled: true,
}

const meta = {
  title: 'SuperAdmin/Venta/Demo',
  component: DemoApp,
  parameters: {
    layout: 'fullscreen',
    viewport: { defaultViewport: 'mobile1' },
    nextjs: { appDirectory: true, navigation: { pathname: '/super-admin/venta/x/demo' } },
  },
  args: { config, exitHref: '/super-admin/venta/x' },
} satisfies Meta<typeof DemoApp>

export default meta
type Story = StoryObj<typeof meta>

/** Arranca del lado del jugador: la ficha del complejo con sus horas libres. */
export const Jugador: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole('button', { name: 'Jugador' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(await canvas.findByRole('heading', { name: 'Complejo La Fénix' })).toBeVisible()
  },
}

/** El lado del dueño: Hoy con la noche de ejemplo (un turno en rojo, uno en juego). */
export const Dueño: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole('button', { name: 'Dueño' }))
    await expect((await canvas.findAllByText(/Los del martes/)).length).toBeGreaterThan(0)
  },
}

/** La caja de la noche: lo cobrado de turnos y de buffet. */
export const Caja: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole('button', { name: 'Dueño' }))
    await userEvent.click((await canvas.findAllByRole('button', { name: 'Caja' }))[0]!)
    await expect(await canvas.findByText('Turnos y señas')).toBeVisible()
  },
}
