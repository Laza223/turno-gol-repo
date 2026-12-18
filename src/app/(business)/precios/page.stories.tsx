import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import { catalogPricing, COURT_COUNT_PRICE_SLUG } from '@/modules/billing/pricing'
import BusinessLayout from '../layout'
import { PreciosView } from './PreciosView'
import { UNIFORM_PRICING } from './plans-data'

/**
 * La vista recibe el catálogo resuelto por la página. Monta el layout real
 * sin abrir una conexión a Postgres en el navegador de Storybook.
 */
const meta = {
  title: 'Public/Precios',
  component: PreciosView,
  args: {
    pricing: catalogPricing({
      slug: COURT_COUNT_PRICE_SLUG,
      priceFirstCourtCents: null,
      priceExtraCourtCents: null,
      annualDiscountBps: null,
    }),
  },
  parameters: { layout: 'fullscreen', backgrounds: { disable: true } },
  decorators: [
    (Story) => (
      <BusinessLayout>
        <Story />
      </BusinessLayout>
    ),
  ],
} satisfies Meta<typeof PreciosView>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      /más reservas, mismo abono/i,
    )
    const courts = canvas.getByRole('group', { name: /cuántas canchas/i })
    courts.scrollIntoView()
    await userEvent.click(within(courts).getByRole('button', { name: /^5$/ }))
    await expect(canvas.getByText(/110\.000/)).toHaveTextContent(/110\.000 ARS por mes/)
    await userEvent.click(canvas.getByRole('radio', { name: /anual/i }))
    await expect(canvas.getByText(/1\.056\.000/)).toHaveTextContent(/1\.056\.000 ARS por año/)
    await userEvent.click(within(courts).getByRole('button', { name: /^8\+$/ }))
    await expect(canvas.getByRole('link', { name: 'Pedir cotización' })).toBeInTheDocument()
  },
}

export const AntesDeActivarElCatalogo: Story = {
  args: { pricing: UNIFORM_PRICING },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { name: 'Completo' })).toBeInTheDocument()
    await expect(canvas.getByRole('heading', { name: 'Completo + WhatsApp' })).toBeInTheDocument()
  },
}

/** El accordion de FAQ usa `<details>/<summary>` nativo: abrir uno no cierra los demás. */
export const FaqAbierta: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const question = canvas.getByText('¿Puedo tomar reservas por WhatsApp?')
    const details = question.closest('details')
    await expect(details).not.toHaveAttribute('open')
    await userEvent.click(question)
    await expect(details).toHaveAttribute('open')
    await expect(canvas.getByText(/anotás esos turnos/i)).toBeVisible()
  },
}
