import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { openingHours, openingHoursClosesNextDay } from '@/test/fixtures/tenant'
import { DAY_KEYS } from '@/shared/time/week-days'
import { HorariosForm } from './HorariosForm'

/**
 * Abre "Días con otro horario" solo si está colapsado: el panel arranca
 * abierto cuando la vista ya trae config avanzada (días custom/cerrados o
 * closesNextDay derivado), y un click incondicional lo cerraría. El nombre
 * accesible incluye el resumen dinámico ("Sábado 15:00–02:00 · ..."), por eso
 * el match es parcial.
 */
async function ensureAdvancedOpen(canvas: ReturnType<typeof within>) {
  const trigger = canvas.getByRole('button', { name: /Días con otro horario/i })
  if (trigger.getAttribute('aria-expanded') !== 'true') {
    await userEvent.click(trigger)
  }
}

/** Contenedor real: horarios/page.tsx pone el form suelto; sus bloques ya son tarjetas (formularios, 2026-12-04). */
const meta = {
  title: 'Admin/Settings/HorariosForm',
  component: HorariosForm,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="max-w-3xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof HorariosForm>

export default meta
type Story = StoryObj<typeof meta>

/** Todos los días con el mismo par (view derivado: "general"). */
export const HorarioUniforme: Story = {
  args: {
    hours: openingHours(),
    action: fn(async () => ({ success: true as const })),
  },
}

/** viernes/sábado cierran 02:00 (día operativo) — closesNextDay se DERIVA solo
 *  (Cambio 1, rediseño horarios): sin checkbox, con el aviso "Cerrás pasada la
 *  medianoche" visible y esos 2 días en "custom" dentro de las excepciones. */
export const CierraDespuesDeMedianoche: Story = {
  args: {
    hours: openingHoursClosesNextDay(),
    action: fn(async () => ({ success: true as const })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText(/Cerrás pasada la medianoche/i)).toBeInTheDocument()
  },
}

/** Domingo cerrado (`closed: true`) — view derivado: "closed" para ese día. */
export const ConDiaCerrado: Story = {
  args: {
    hours: openingHours({ sun: { open: '09:00', close: '22:00', closed: true } }),
    action: fn(async () => ({ success: true as const })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await ensureAdvancedOpen(canvas)
    const domingo = await canvas.findByRole('checkbox', { name: /domingo abierto/i })
    await expect(domingo).not.toBeChecked()
  },
}

/** El domingo recién abierto no tiene precio: el horario NO se guarda y el form
 *  pide el precio de cada cancha ahí mismo, con la tarifa de siempre sugerida.
 *  Al volver a guardar, el precio viaja con el horario. */
export const PideElPrecioDelDiaSinTarifa: Story = {
  args: {
    hours: openingHours(),
    action: fn(async (_prev: unknown, formData: FormData) =>
      formData.get('price_cancha-1')
        ? { success: true as const }
        : {
            success: false as const,
            error: 'Falta el precio de los días que abrís.',
            needsPrices: {
              days: ['sun' as const],
              courts: [{ id: 'cancha-1', name: 'Cancha 1', suggestedCents: 8_400_000 }],
            },
          },
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Guardar horarios' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Falta el precio del domingo.')
    await expect(canvas.getByLabelText('Cancha 1')).toHaveValue('84.000')
    await userEvent.click(canvas.getByRole('button', { name: 'Guardar horarios y precios' }))
    // Sin precios completados solos, el éxito se avisa con un toast (fuera del canvas).
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Horarios guardados.')).toBeInTheDocument()
  },
}

/** Complejo que le armaron al dueño sin saber cuánto cobra: el precio se pide de entrada, con lo que
 *  ya dijo puesto y vacío lo que no. */
export const NacioSinPrecio: Story = {
  globals: { viewport: { value: 'mobile-primary', isRotated: false } },
  args: {
    hours: openingHours(),
    pending: {
      missingHours: false,
      courts: [
        { id: 'cancha-1', name: 'Cancha 1', suggestedCents: 4_000_000 },
        { id: 'cancha-2', name: 'Cancha 2', suggestedCents: null },
      ],
    },
    action: fn(async () => ({ success: true as const })),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Poné cuánto cobrás el turno.')).toBeVisible()
    await expect(canvas.getByLabelText('Cancha 1')).toHaveValue('40.000')
    await expect(canvas.getByLabelText('Cancha 2')).toHaveValue('')
    await userEvent.type(canvas.getByLabelText('Cancha 2'), '52000')
    await userEvent.click(canvas.getByRole('button', { name: 'Guardar horarios y precios' }))
    await expect(args.action).toHaveBeenCalled()
  },
}

/** Tampoco se sabe el horario: los campos van vacíos. No se propone uno que el dueño no eligió. */
export const NacioSinHorario: Story = {
  args: {
    hours: Object.fromEntries(DAY_KEYS.map((day) => [day, { open: '', close: '' }])),
    pending: {
      missingHours: true,
      courts: [{ id: 'cancha-1', name: 'Cancha 1', suggestedCents: null }],
    },
    action: fn(async () => ({ success: true as const })),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Poné a qué hora abrís y cuánto cobrás el turno.')).toBeVisible()
    await expect(canvas.getByLabelText('Abre')).toHaveValue('')
    await userEvent.type(canvas.getByLabelText('Cancha 1'), '40000')
    await userEvent.click(canvas.getByRole('button', { name: 'Guardar horarios y precios' }))
    await expect(args.action).not.toHaveBeenCalled()
  },
}

export const ErrorDelServidor: Story = {
  globals: { viewport: { value: 'mobile-primary', isRotated: false } },
  args: {
    hours: openingHours(),
    action: fn(async () => ({ success: false as const, error: 'Formato de horario inválido.' })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Guardar horarios' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Formato de horario inválido.')
    // En el celular nada se sale de la pantalla (el resumen se corta con "…") y el horario de
    // cada día va en una sola línea.
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
    for (const chip of canvas.getAllByText(/^\d\d:\d\d a \d\d:\d\d$/)) {
      await expect(chip.getBoundingClientRect().height).toBeLessThan(30)
    }
  },
}
