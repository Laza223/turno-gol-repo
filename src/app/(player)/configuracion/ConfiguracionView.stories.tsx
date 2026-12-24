import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { player } from '@/test/fixtures/player'
import { paintedContrast } from '@/test/contrast'
import { ConfiguracionView } from './ConfiguracionView'
import type { UpdateProfileResult } from './actions'
import type { FavoriteRow } from './FavoritesList'

const base = player()

const fav = (n: number, name = `Complejo ${n}`, city = 'Rosario'): FavoriteRow => ({
  id: `tenant-${n}`,
  slug: `complejo-${n}`,
  name,
  city,
})

/**
 * Las dos Server Actions entran por prop: importarlas como valor arrastra drizzle/postgres y
 * rompe el bundle de browser. El decorator reproduce el fondo del portal (en producción lo
 * pone `(player)/layout.tsx`) sin el cascarón, que también arrastra `signOutAction`.
 */
const meta = {
  title: 'Player/Configuracion/ConfiguracionView',
  component: ConfiguracionView,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/configuracion' } },
  },
  args: {
    profile: {
      firstName: base.firstName,
      lastName: base.lastName,
      phone: base.phone ?? '',
      preferredArea: 'Palermo',
    },
    email: base.email,
    favorites: [fav(1, 'Complejo Fénix', 'Rosario'), fav(2, 'Canchas del Sur', 'Funes')],
    activity: { played: 12, venues: 3, streakWeeks: 4 },
    updateProfileAction: fn(async (): Promise<UpdateProfileResult> => ({ success: true })),
    signOutAction: fn(async () => {}),
  },
  decorators: [
    (Story) => (
      <div data-portal-glass className="portal-ambient min-h-dvh text-portal-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ConfiguracionView>

export default meta
type Story = StoryObj<typeof meta>

/**
 * La hoja entra con un fundido de 150 ms (con movimiento reducido, como corre el runner): sin
 * esperarlo, axe la mide a medio aparecer y marca un contraste que no existe en la app.
 */
async function openSheet(canvasElement: HTMLElement) {
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog')
  await Promise.all(dialog.getAnimations({ subtree: true }).map((a) => a.finished))
  return within(dialog)
}

const booking = {
  id: 'demo',
  startsOn: '2026-12-19',
  time: '21:00',
  venue: 'La Estación',
  court: 'Cancha 2',
  format: 5,
  status: 'confirmed' as const,
}

export const Completa: Story = {
  args: { nextBooking: booking },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { name: 'Mi cuenta' })).toBeInTheDocument()
    await expect(canvas.getByText('Confirmada')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Favoritos' }))
    await expect(canvas.getByText('Complejo Fénix')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Resumen' }))
    await expect(canvas.getByText('Partidos jugados')).toBeVisible()
  },
}
export const Pendiente: Story = {
  args: { nextBooking: { ...booking, status: 'pending_payment' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    for (const text of ['Esperando seña', 'Todavía no está confirmada', 'La Estación']) {
      const el = canvas.getByText(text)
      await expect(el).toBeVisible()
      await expect(await paintedContrast(el), text).toBeGreaterThanOrEqual(4.5)
    }
  },
}

export const ConPerfilRival: Story = {
  args: {
    rivalPhoto: {
      url: '/bg-owner.png',
      uploadAction: fn(async () => ({ success: true as const, url: '/bg-owner.png' })),
      removeAction: fn(async () => ({ success: true as const, url: null })),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Ajustes' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Foto de Rival' }))
    const dialog = await openSheet(canvasElement)
    await expect(dialog.getByRole('button', { name: 'Cambiar foto' })).toBeInTheDocument()
    await expect(dialog.getByText(/Podés quitarla cuando quieras/)).toBeInTheDocument()
    const ratio = await paintedContrast(dialog.getByText(/Podés quitarla cuando quieras/))
    await expect(ratio).toBeGreaterThanOrEqual(4.5)
  },
}

/** Sin interruptores de avisos: una línea dice qué mails llegan siempre. */
export const SinInterruptoresDeAvisos: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Editar perfil' }))
    const canvas = await openSheet(canvasElement)
    await expect(canvas.queryByRole('switch')).not.toBeInTheDocument()
    await expect(canvas.queryByText(/notificaciones push/i)).not.toBeInTheDocument()
    await expect(
      canvas.getByText(/Te mandamos siempre un mail cuando se confirma o se cancela una reserva/),
    ).toBeInTheDocument()
  },
}

/** Una cuenta recién creada: sin apellido, teléfono ni zona, sin favoritos y sin partidos. */
export const Vacia: Story = {
  args: {
    profile: { firstName: 'Lucía', lastName: '', phone: '', preferredArea: '' },
    email: 'lucia@example.com',
    favorites: [],
    activity: { played: 0, venues: 0, streakWeeks: 0 },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('link', { name: 'Buscar cancha' })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Favoritos' }))
    await expect(canvas.getByRole('link', { name: 'Explorar complejos' })).toBeVisible()
  },
}

/** Nombre y email largos: parten de renglón y no ensanchan la página. */
export const NombreLargo: Story = {
  args: {
    profile: {
      firstName: 'María de los Ángeles Guadalupe',
      lastName: 'Fernández de Kirchner Rodríguez Larreta',
      phone: '',
      preferredArea: '',
    },
    email:
      'maria.de.los.angeles.guadalupe.fernandez.de.kirchner.rodriguez@dominio-muy-largo.com.ar',
  },
  play: async ({ canvasElement }) => {
    const raiz = canvasElement.ownerDocument.documentElement
    await expect(raiz.scrollWidth).toBeLessThanOrEqual(raiz.clientWidth)
  },
}

export const SinFavoritos: Story = {
  args: { favorites: [] },
}

export const CincuentaFavoritos: Story = {
  args: { favorites: Array.from({ length: 50 }, (_, i) => fav(i + 1)) },
  play: async ({ canvasElement }) => {
    const filas = canvasElement.querySelectorAll('#favoritos li')
    await expect(filas).toHaveLength(50)
  },
}

/** El error de guardado va junto a su campo. */
export const ErrorDeGuardado: Story = {
  args: {
    updateProfileAction: fn(async () => ({
      success: false as const,
      error: 'Teléfono muy corto',
      field: 'phone' as const,
    })),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Editar perfil' }))
    const canvas = await openSheet(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Guardar cambios' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Teléfono muy corto')
  },
}

/** La descarga falla: el error se dice una vez, junto al botón. */
export const ErrorDeExport: Story = {
  parameters: {
    fetchMock: [{ match: '/api/player/data-export', json: { error: 'server_error' }, status: 500 }],
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Ajustes' }))
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Privacidad y cuenta' }),
    )
    const canvas = await openSheet(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Descargar mis datos' }))
    await waitFor(() => expect(canvas.getByRole('alert')).toBeInTheDocument())
    await expect(canvas.getByRole('alert')).toHaveTextContent(/No se pudo generar la exportación/)
  },
}

/**
 * Contraste MEDIDO (lo que se pinta) de los textos de la página. Corre en claro y en oscuro. Los
 * botones de degradé (`pill`, "Guardar cambios") no entran: `paintedContrast` no lee un degradado.
 */
export const ContrasteMedido: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    async function check(...items: HTMLElement[]) {
      for (const el of items)
        await expect(await paintedContrast(el), el.textContent ?? '').toBeGreaterThanOrEqual(4.5)
    }
    await check(
      canvas.getByText('Partidos jugados'),
      canvas.getByText('Ver todas'),
      canvas.getByRole('button', { name: 'Favoritos' }),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Favoritos' }))
    await check(
      canvas.getAllByText('Rosario')[0]!,
      canvas.getByRole('button', { name: 'Quitar Complejo Fénix de favoritos' }),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Ajustes' }))
    await check(canvas.getByRole('button', { name: 'Salir' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Privacidad y cuenta' }))
    const dialog = await openSheet(canvasElement)
    await check(
      dialog.getByRole('button', { name: 'Descargar mis datos' }),
      dialog.getByText(/Es tu derecho de acceso/),
      dialog.getByRole('link', { name: 'Eliminar la cuenta' }),
    )
  },
}
