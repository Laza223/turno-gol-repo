import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { uid } from '@/test/fixtures'
import { AbonadoDialogs } from './AbonadoDialogs'

/**
 * Los diálogos de acción de un abonado (reactivar/cancelar). Radix Dialog
 * porta el contenido a `document.body` con su propia superficie
 * (`bg-popover/95`), así que no depende del fondo de la página que lo abre —
 * no hace falta reproducir un contenedor especial acá (regla 2).
 */
const meta = {
  title: 'Admin/Abonados/AbonadoDialogs',
  component: AbonadoDialogs,
  parameters: { layout: 'padded' },
  args: {
    abonadoId: uid(501),
    abonadoLabel: 'Cachi, martes 21:00',
    dialog: null,
    cancelFromDate: '2026-03-21',
    onCancelFromDateChange: fn(),
    reactivatePreviewLoading: false,
    reactivatePreviewDates: [],
    reactivatePreviewConflicts: [],
    reactivatePreviewError: null,
    onClose: fn(),
    onConfirmReactivate: fn(async () => ({ success: true as const })),
    onConfirmCancel: fn(async () => ({ success: true as const })),
  },
} satisfies Meta<typeof AbonadoDialogs>

export default meta
type Story = StoryObj<typeof meta>

export const ReactivateLoading: Story = {
  args: { dialog: 'reactivate', reactivatePreviewLoading: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body)
    // Mismo motivo que "Pause": el diálogo arranca abierto sin click que dispare
    // el delay natural del userEvent, así que la animación de entrada de Radix
    // (fade-in, ~200ms) puede seguir en curso cuando arranca el play.
    await waitFor(() => expect(canvas.getByText('Cargando fechas disponibles…')).toBeVisible())
  },
}

export const ReactivateWithConflicts: Story = {
  args: {
    dialog: 'reactivate',
    reactivatePreviewDates: ['2026-03-17', '2026-03-24', '2026-03-31', '2026-04-07'],
    reactivatePreviewConflicts: ['2026-03-24'],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body)
    // toBeVisible() (no toHaveTextContent, que ignora opacidad) es lo que de
    // verdad consume la ventana de la animación de entrada.
    await waitFor(() => expect(canvas.getByText('Ocupado')).toBeVisible())
    await expect(canvas.getByText(/se cargan/i)).toHaveTextContent(
      'Se cargan 3 turnos desde hoy (1 fecha está ocupada y se saltea).',
    )
    await expect(canvas.getAllByText('Libre')).toHaveLength(3)
  },
}

export const ReactivateError: Story = {
  args: {
    dialog: 'reactivate',
    reactivatePreviewError: 'No se pudo conectar con el servidor.',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body)
    await expect(canvas.getByRole('alert')).toHaveTextContent(/no se pudo conectar/i)
  },
}

/** Sin fechas futuras a generar (ej. el abonado ya venció). */
export const ReactivateNoSlots: Story = {
  args: { dialog: 'reactivate', reactivatePreviewDates: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body)
    await waitFor(() =>
      expect(canvas.getByText(/no hay fechas futuras para cargar/i)).toBeVisible(),
    )
  },
}

/** Cancelar un fijo se confirma deslizando: no pide escribir ninguna frase (2026-12-03). */
export const CancelSinFrase: Story = {
  args: { dialog: 'cancel' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body)
    const confirmBtn = canvas.getByRole('button', { name: 'Cancelar turno fijo' })
    await expect(confirmBtn).toBeEnabled()
    await expect(canvas.queryByLabelText(/escribí/i)).toBeNull()
    // El diálogo entra con un fundido: recién mirado puede estar en opacidad 0.
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Volver' })).toBeVisible())
  },
}
