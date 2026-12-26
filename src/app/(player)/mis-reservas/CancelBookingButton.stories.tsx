import '@/components/world/portal-app.css'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import { CancelBookingButton } from './CancelBookingButton'

/**
 * El toast destructivo persiste y anima: se espera a que no quede ninguna
 * animación corriendo antes de que axe escanee (mismo motivo y mismo selector que
 * en LeaveReviewButton.stories).
 */
async function settleToasts() {
  await waitFor(() => {
    const region = document.querySelector('[aria-label="Notifications (F8)"]')
    const running =
      region?.getAnimations({ subtree: true }).filter((a) => a.playState === 'running') ?? []
    if (running.length > 0) throw new Error('toast todavía animando')
  })
}

/**
 * Una story que termina con la hoja abierta espera a que termine de aparecer. Antes de axe,
 * Storybook congela las animaciones: un `play` rápido dejaba la hoja a medio fundido y el rojo
 * del deslizable salía casi transparente (contraste 1.5). Se miran solo las que corren: si una
 * story anterior dejó animaciones pausadas, no se espera para siempre.
 */
async function settleSheet() {
  await waitFor(() => {
    const running = document.getAnimations().filter((a) => a.playState === 'running')
    if (running.length > 0) throw new Error('la hoja todavía está apareciendo')
  })
}

/**
 * La Server Action entra por prop (ver el comentario en CancelBookingButton.tsx).
 * La hoja de vidrio (Radix) monta en un portal fuera de canvasElement: las
 * assertions post-apertura usan `screen`.
 *
 * El decorator reproduce la tarjeta de vidrio pintado de la fila de reserva en
 * MisReservasView.tsx (`data-portal-glass` prende los tokens del portal): el botón
 * nunca vive suelto, y su rojo se mide contra ese fondo.
 */
const meta = {
  title: 'Player/MisReservas/CancelBookingButton',
  component: CancelBookingButton,
  parameters: {
    layout: 'centered',
    nextjs: { appDirectory: true, navigation: { pathname: '/mis-reservas' } },
  },
  args: {
    bookingId: 'booking-1',
    courtName: 'Cancha 1',
    dateLabel: 'sáb 14 mar',
    timeLabel: '18:00 a 19:00',
    cancellationOutcome: 'refund',
    depositAmountCents: 150_000,
  },
  decorators: [
    // La hoja monta en <body>, fuera del decorador.
    (Story) => (
      <div data-portal-glass className="portal-ambient p-6 text-portal-ink">
        <div className="pa-links glass-painted rounded-[28px] p-4">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof CancelBookingButton>

export default meta
type Story = StoryObj<typeof meta>

export const Cerrado: Story = {
  args: { action: fn(async () => ({ success: true as const, booking: {} as never })) },
}

/**
 * El texto del preview de seña (`depositPreviewText`) no vive en un nodo
 * propio: es el último hijo-texto directo del `description` de la hoja,
 * después de `<strong>`s y dos `<br/>`. `getByText` con un string exacto
 * concatena TODO el texto directo del contenedor (`getNodeText`, ignora los
 * `<strong>`/`<br/>` pero no el resto de los textos hermanos), así que nunca
 * matchea el string aislado — de ahí el matcher por función (RTL normaliza
 * `content` con la misma regla `\s+` que colapsa el NBSP de `formatArs` a
 * espacio simple, así que tampoco hace falta lidiar con eso a mano).
 */
const hasText = (target: string) => (content: string) => content.includes(target)

export const Abierto: Story = {
  args: { action: fn(async () => ({ success: true as const, booking: {} as never })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cancelar' }))
    await expect(await screen.findByText('¿Cancelar este turno?')).toBeInTheDocument()
    await expect(screen.getByRole('radio', { name: 'Llueve' })).toBeInTheDocument()
    await expect(
      screen.queryByRole('radio', { name: 'Cancha no disponible' }),
    ).not.toBeInTheDocument()
    // ENS-2: la consecuencia concreta de cancelar AHORA (no más "en el plazo/fuera del plazo" en abstracto).
    await expect(
      screen.getByText(hasText('El complejo te tiene que devolver la seña de $ 1.500.')),
    ).toBeInTheDocument()
    await settleSheet()
  },
}

/** ENS-2: sin seña paga, el modal avisa que no hay nada que devolver. */
export const AbiertoSinSeña: Story = {
  args: {
    action: fn(async () => ({ success: true as const, booking: {} as never })),
    cancellationOutcome: 'no_deposit',
    depositAmountCents: 0,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cancelar' }))
    await expect(await screen.findByText(hasText('No hay seña que devolver.'))).toBeInTheDocument()
    await settleSheet()
  },
}

/** Sin seña y con la penalidad por cancelar tarde: la 2da lleva a 7 días sin reservar online. */
export const AbiertoCancelacionTardia: Story = {
  args: {
    action: fn(async () => ({ success: true as const, booking: {} as never })),
    cancellationOutcome: 'no_deposit',
    depositAmountCents: 0,
    tenantName: 'El Galpón',
    lateCancel: { kind: 'ban', days: 7, hours: 4 },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cancelar' }))
    await expect(
      await screen.findByText(hasText('no vas a poder reservar online en El Galpón por 7 días')),
    ).toBeInTheDocument()
    await settleSheet()
  },
}

/** Faltan menos de 24 h y no hay penalidad: el aviso de último momento, sin bloquear. */
export const AbiertoUltimoMomento: Story = {
  args: {
    action: fn(async () => ({ success: true as const, booking: {} as never })),
    cancellationOutcome: 'no_deposit',
    depositAmountCents: 0,
    lastMinuteText:
      'Faltan 5 horas. A esta altura es difícil que el complejo vuelva a alquilar la cancha.',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cancelar' }))
    await expect(
      await screen.findByText(hasText('difícil que el complejo vuelva a alquilar la cancha')),
    ).toBeInTheDocument()
    await settleSheet()
  },
}

/** ENS-2: fuera de la ventana de reembolso, el jugador pierde la seña. */
export const AbiertoFueraDePlazo: Story = {
  args: {
    action: fn(async () => ({ success: true as const, booking: {} as never })),
    cancellationOutcome: 'no_refund',
    depositAmountCents: 150_000,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cancelar' }))
    await expect(
      await screen.findByText(hasText('El complejo se queda con la seña de $ 1.500.')),
    ).toBeInTheDocument()
    await settleSheet()
  },
}

/** Error transitorio (rate limit, complejo no disponible): queda inline y el diálogo sigue abierto. */
export const ErrorAlCancelar: Story = {
  args: {
    action: fn(async () => ({
      success: false as const,
      error: 'Demasiadas solicitudes. Esperá un momento.',
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cancelar' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Llueve' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar turno' }))
    const alert = await screen.findByRole('alert')
    await expect(alert).toHaveTextContent('Demasiadas solicitudes. Esperá un momento.')
    await expect(parseFloat(getComputedStyle(alert).fontSize)).toBeGreaterThanOrEqual(13)
    await expect(screen.getByRole('dialog')).toBeInTheDocument()
    await settleSheet()
  },
}

/**
 * La action LANZA (se perdió la respuesta): la reserva pudo haberse cancelado
 * igual. Se refresca la lista y el aviso dice la verdad (en vez del "Revisá tu
 * conexión e intentá de nuevo" que mandaba a reintentar a ciegas), en el Toaster y
 * con el diálogo cerrado: con el `router.refresh()` en vuelo un mensaje inline no
 * se pinta, y el `refresh` de este mock es sincrónico, así que NO lo reproduce
 * (ese caso lo cubre `tests/unit/cancel-booking-button.test.tsx`, con un router
 * que suspende la transición como el real).
 */
export const ErrorDeRed: Story = {
  args: {
    action: fn(async () => {
      throw new Error('Failed to fetch')
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cancelar' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Llueve' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar turno' }))
    await expect(
      await screen.findByText(/No pudimos confirmar si se canceló.*si sigue, probá de nuevo/),
    ).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(getRouter().refresh).toHaveBeenCalled()
    await settleToasts()
  },
}

/**
 * Error de ESTADO (`stale`): la reserva ya no está viva. Reintentar no sirve, así
 * que el aviso va al Toaster global y el diálogo se cierra (la revalidación pudo
 * haber sacado la tarjeta, y el diálogo con ella).
 */
export const YaCanceladaPorElComplejo: Story = {
  args: {
    action: fn(async () => ({
      success: false as const,
      error: 'El complejo ya canceló esta reserva.',
      stale: true as const,
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cancelar' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Llueve' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar turno' }))
    await expect(
      await screen.findByText('El complejo ya canceló esta reserva.'),
    ).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await settleToasts()
  },
}

/**
 * Éxito: la action recibe el motivo y el diálogo se cierra solo.
 *
 * Ya NO se espera un `router.refresh()`: la Server Action termina con
 * `revalidatePath('/mis-reservas')`, así que el refresh del cliente era
 * redundante — y, peor, era lo que hacía desaparecer el aviso de la
 * devolución, porque al reordenarse la lista React desmontaba esta tarjeta con
 * todo lo que colgara de ella. El panel de contacto ahora lo muestra
 * `RefundDialogProvider`, que vive por encima de la lista.
 */
export const CanceladoOk: Story = {
  args: { action: fn(async () => ({ success: true as const, booking: {} as never })) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Cancelar' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Llueve' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar turno' }))
    await expect(args.action).toHaveBeenCalledWith('booking-1', 'rain')
    await waitFor(async () =>
      expect(screen.queryByText('¿Cancelar este turno?')).not.toBeInTheDocument(),
    )
  },
}
