import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { withGeolocation } from '@/test/storybook/with-geolocation'
import type { GeoAddress, GeoLocality } from '@/modules/geo/geo.types'
import AddressFinder from './AddressFinder'

const LUJAN: GeoLocality = {
  city: 'Luján',
  province: 'Buenos Aires',
  department: 'Partido de Luján',
  lat: -34.5703,
  lng: -59.105,
  source: 'dataset',
}
const MITRE: GeoAddress = {
  label: 'Bartolomé Mitre 800, Luján, Buenos Aires',
  address: 'Bartolomé Mitre 800',
  city: 'Luján',
  province: 'Buenos Aires',
  lat: -34.5701,
  lng: -59.1049,
  source: 'georef',
}

/**
 * Alta del complejo: GPS ("Estoy en el complejo"), localidad + dirección escrita a mano (vale
 * sin buscar) y el mapa para marcar la entrada. Nunca traba.
 */
const meta = {
  title: 'Geo/AddressFinder',
  component: AddressFinder,
  parameters: { layout: 'padded' },
  args: { idPrefix: 'addr', onChange: fn() },
  decorators: [
    (Story) => (
      <form className="w-full max-w-md">
        <Story />
      </form>
    ),
  ],
} satisfies Meta<typeof AddressFinder>

export default meta
type Story = StoryObj<typeof meta>

async function elegirLocalidad(canvasElement: HTMLElement, texto: string) {
  const canvas = within(canvasElement)
  await userEvent.type(canvas.getByRole('combobox', { name: 'Localidad' }), texto)
  const body = within(canvasElement.ownerDocument.body)
  await userEvent.click(await body.findByRole('option', { name: /Luján/ }))
}

export const Vacio: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', { name: /Estoy en el complejo/ })).toBeVisible()
    await expect(canvas.getByLabelText('Dirección')).toHaveValue('')
    await expect(canvas.getByRole('button', { name: /Buscar/ })).toBeDisabled()
  },
}

/** Escrita a mano, sin buscar: vale, y "Cómo llegar" de prueba busca ese texto. */
export const EscritaAMano: Story = {
  args: { showMap: true },
  parameters: {
    fetchMock: [{ match: '/api/public/geo/localidades', json: { results: [LUJAN] } }],
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await elegirLocalidad(canvasElement, 'lujan')
    await userEvent.type(canvas.getByLabelText('Dirección'), 'Ruta 5 km 12')
    await expect(args.onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ address: 'Ruta 5 km 12', locationIsApproximate: true }),
    )
    await expect(canvas.getByText(/Tocá el mapa justo en la entrada/)).toBeVisible()
    const link = canvas.getByRole('link', { name: /Probá cómo llega un jugador/ })
    await expect(link.getAttribute('href')).toContain('Ruta%205%20km%2012')
  },
}

export const ConCandidatos: Story = {
  args: { names: true },
  parameters: {
    fetchMock: [
      { match: '/api/public/geo/localidades', json: { results: [LUJAN] } },
      { match: '/api/public/geo/direcciones', json: { results: [MITRE] } },
    ],
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await elegirLocalidad(canvasElement, 'lujan')
    await userEvent.type(canvas.getByLabelText('Dirección'), 'Bartolomé Mitre 800{Enter}')
    await userEvent.click(await canvas.findByRole('button', { name: MITRE.label }))
    await expect(args.onChange).toHaveBeenLastCalledWith({
      address: 'Bartolomé Mitre 800',
      city: 'Luján',
      province: 'Buenos Aires',
      latitude: -34.5701,
      longitude: -59.1049,
      locationIsApproximate: false,
    })
  },
}

export const SinResultados: Story = {
  parameters: {
    fetchMock: [
      { match: '/api/public/geo/localidades', json: { results: [LUJAN] } },
      { match: '/api/public/geo/direcciones', json: { results: [] } },
    ],
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await elegirLocalidad(canvasElement, 'lujan')
    await userEvent.type(canvas.getByLabelText('Dirección'), 'Calle Rara 12{Enter}')
    await expect(await canvas.findByText(/No la encontramos, pero igual sirve/)).toBeVisible()
    await expect(args.onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ address: 'Calle Rara 12', city: 'Luján' }),
    )
  },
}

export const Degradado: Story = {
  parameters: {
    fetchMock: [
      { match: '/api/public/geo/localidades', json: { results: [LUJAN] } },
      { match: '/api/public/geo/direcciones', json: { results: [], degraded: true } },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await elegirLocalidad(canvasElement, 'lujan')
    await userEvent.type(canvas.getByLabelText('Dirección'), 'Mitre 800{Enter}')
    await expect(
      await canvas.findByText('No pudimos buscar ahora. Igual sirve como la escribiste.'),
    ).toBeVisible()
  },
}

export const GpsDenegado: Story = {
  decorators: [withGeolocation('denied')],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: /Estoy en el complejo/ }))
    await expect(await canvas.findByText(/Tenés bloqueado el permiso de ubicación/)).toBeVisible()
  },
}

export const GpsEncontrado: Story = {
  args: { showMap: true },
  decorators: [withGeolocation('found')],
  parameters: {
    fetchMock: [
      {
        match: '/api/public/geo/reverse',
        json: {
          result: {
            city: 'Luján',
            province: 'Buenos Aires',
            address: 'Bartolomé Mitre 800',
            lat: -34.5701,
            lng: -59.1049,
          },
        },
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: /Estoy en el complejo/ }))
    await expect(await canvas.findByDisplayValue('Bartolomé Mitre 800')).toBeVisible()
    await expect(canvas.getByRole('link', { name: /Probá cómo llega un jugador/ })).toBeVisible()
  },
}
export const ConValorInicial: Story = {
  args: {
    value: {
      address: 'Bartolomé Mitre 800',
      city: 'Luján',
      province: 'Buenos Aires',
      latitude: -34.5701,
      longitude: -59.1049,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Luján, Buenos Aires')).toBeVisible()
  },
}
